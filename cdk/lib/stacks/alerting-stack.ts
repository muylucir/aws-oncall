import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as sqs from 'aws-cdk-lib/aws-sqs';

import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaNodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as sfn from 'aws-cdk-lib/aws-stepfunctions';
import * as tasks from 'aws-cdk-lib/aws-stepfunctions-tasks';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as pipes from 'aws-cdk-lib/aws-pipes';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as connect from 'aws-cdk-lib/aws-connect';
import * as cr from 'aws-cdk-lib/custom-resources';
import * as path from 'path';
import { Construct } from 'constructs';

interface AlertingStackProps extends cdk.StackProps {
  /** Connect Instance ID — CDK context 'connectInstanceId' 로도 설정 가능 */
  connectInstanceId?: string;
  /** 발신 전화번호 — CDK context 'sourcePhoneNumber' 로도 설정 가능 */
  sourcePhoneNumber?: string;
  datadogPartnerEventBusName?: string;
  enableCloudWatchSource?: boolean;
  enableWebhookIngestion?: boolean;
}

export class AlertingStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: AlertingStackProps) {
    super(scope, id, props);

    // Connect 값: props > CDK context > placeholder (나중에 설정)
    const connectInstanceId =
      props.connectInstanceId
      ?? this.node.tryGetContext('connectInstanceId')
      ?? 'PLACEHOLDER_INSTANCE_ID';
    const sourcePhoneNumber =
      props.sourcePhoneNumber
      ?? this.node.tryGetContext('sourcePhoneNumber')
      ?? 'PLACEHOLDER_PHONE_NUMBER';

    if (connectInstanceId.startsWith('PLACEHOLDER')) {
      console.warn(
        '\n⚠️  Connect 설정이 placeholder 입니다. 전화 발신이 동작하지 않습니다.\n'
        + '   배포 후 Connect 콘솔에서 설정을 완료하고 다시 배포하세요:\n'
        + '   npx cdk deploy OncallAlertingStack \\\n'
        + '     -c connectInstanceId=<ID> -c sourcePhoneNumber=<NUMBER>\n',
      );
    }

    const connectInstanceArn = `arn:aws:connect:${this.region}:${this.account}:instance/${connectInstanceId}`;

    // ─── DynamoDB Tables ───────────────────────────────────────────

    const scheduleTable = new dynamodb.Table(this, 'OncallScheduleTable', {
      tableName: 'oncall-schedule',
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      pointInTimeRecovery: true,
    });

    scheduleTable.addGlobalSecondaryIndex({
      indexName: 'GSI1',
      partitionKey: { name: 'GSI1PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'GSI1SK', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    const callLogsTable = new dynamodb.Table(this, 'OncallCallLogsTable', {
      tableName: 'oncall-call-logs',
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
    });

    callLogsTable.addGlobalSecondaryIndex({
      indexName: 'GSI1',
      partitionKey: { name: 'GSI1PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'GSI1SK', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    callLogsTable.addGlobalSecondaryIndex({
      indexName: 'GSI2',
      partitionKey: { name: 'GSI2PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'GSI2SK', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // ─── SQS ───────────────────────────────────────────────────────

    const dlq = new sqs.Queue(this, 'AlertDLQ', {
      queueName: 'oncall-alert-dlq',
      retentionPeriod: cdk.Duration.days(14),
    });

    const alertQueue = new sqs.Queue(this, 'AlertQueue', {
      queueName: 'oncall-alert-queue',
      visibilityTimeout: cdk.Duration.seconds(120),
      deadLetterQueue: {
        queue: dlq,
        maxReceiveCount: 3,
      },
    });

    // ─── EventBridge Rules ──────────────────────────────────────────

    // Datadog partner event bus (conditional)
    if (props.datadogPartnerEventBusName) {
      const partnerBus = events.EventBus.fromEventBusName(
        this, 'DatadogPartnerBus', props.datadogPartnerEventBusName,
      );
      new events.Rule(this, 'DatadogAlertRule', {
        eventBus: partnerBus,
        ruleName: 'oncall-datadog-alert-rule',
        eventPattern: {
          source: [{ prefix: 'aws.partner/datadog.com' }] as any[],
          detailType: ['Datadog Alert Notification'],
          detail: {
            alert_type: ['error'],
            meta: { transition: { trans_type: ['alert'] }, states: { dest_state: ['Alert'] } },
          },
        },
        targets: [new targets.SqsQueue(alertQueue)],
      });
    }

    // CloudWatch alarm rule (conditional)
    if (props.enableCloudWatchSource) {
      new events.Rule(this, 'CloudWatchAlertRule', {
        ruleName: 'oncall-cloudwatch-alert-rule',
        eventPattern: {
          source: ['aws.cloudwatch'],
          detailType: ['CloudWatch Alarm State Change'],
          detail: { state: { value: ['ALARM'] } },
        },
        targets: [new targets.SqsQueue(alertQueue)],
      });
    }

    // ─── Lambda bundling defaults ────────────────────────────────────

    const defaultBundling: lambdaNodejs.BundlingOptions = {
      externalModules: [],
      minify: true,
      sourceMap: true,
    };

    // Webhook ingestion (conditional)
    if (props.enableWebhookIngestion) {
      const alertBus = new events.EventBus(this, 'OncallAlertBus', {
        eventBusName: 'oncall-alert-bus',
      });
      new events.Rule(this, 'GrafanaAlertRule', {
        eventBus: alertBus,
        ruleName: 'oncall-grafana-alert-rule',
        eventPattern: { source: ['oncall.grafana'] },
        targets: [new targets.SqsQueue(alertQueue)],
      });
      new events.Rule(this, 'WebhookAlertRule', {
        eventBus: alertBus,
        ruleName: 'oncall-webhook-alert-rule',
        eventPattern: { source: ['oncall.webhook'] },
        targets: [new targets.SqsQueue(alertQueue)],
      });

      // Webhook ingestion Lambda
      const webhookFn = new lambdaNodejs.NodejsFunction(this, 'WebhookIngestionFunction', {
        functionName: 'oncall-webhook-ingestion',
        entry: path.join(__dirname, '../lambda/webhook-ingestion/index.ts'),
        handler: 'handler',
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(10),
        memorySize: 128,
        environment: {
          EVENT_BUS_NAME: alertBus.eventBusName,
        },
        bundling: defaultBundling,
      });
      alertBus.grantPutEventsTo(webhookFn);

      // API Gateway REST API with API Key authentication
      const webhookApi = new apigateway.RestApi(this, 'WebhookApi', {
        restApiName: 'oncall-webhook-api',
        description: 'Webhook ingestion endpoint for oncall alerts',
        deployOptions: {
          stageName: 'prod',
          throttlingBurstLimit: 10,
          throttlingRateLimit: 5,
        },
        defaultMethodOptions: {
          apiKeyRequired: true,
        },
      });

      const webhookResource = webhookApi.root.addResource('webhook');
      webhookResource.addMethod('POST', new apigateway.LambdaIntegration(webhookFn, {
        proxy: true,
      }));

      const apiKey = webhookApi.addApiKey('WebhookApiKey', {
        apiKeyName: 'oncall-webhook-api-key',
      });

      const usagePlan = webhookApi.addUsagePlan('WebhookUsagePlan', {
        name: 'oncall-webhook-usage-plan',
        throttle: {
          burstLimit: 10,
          rateLimit: 5,
        },
        quota: {
          limit: 10_000,
          period: apigateway.Period.DAY,
        },
      });
      usagePlan.addApiKey(apiKey);
      usagePlan.addApiStage({ stage: webhookApi.deploymentStage });

      new cdk.CfnOutput(this, 'WebhookIngestionUrl', {
        value: webhookApi.urlForPath('/webhook'),
        description: 'Webhook ingestion endpoint URL',
      });
      new cdk.CfnOutput(this, 'WebhookApiKeyId', {
        value: apiKey.keyId,
        description: 'API Key ID (retrieve value with: aws apigateway get-api-key --api-key <ID> --include-value)',
      });
    }

    // ─── CloudWatch Alarm (DLQ) ────────────────────────────────────

    new cloudwatch.Alarm(this, 'DlqAlarm', {
      alarmName: 'oncall-dlq-messages-alarm',
      metric: dlq.metricApproximateNumberOfMessagesVisible(),
      threshold: 1,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
    });

    // ─── Step Functions Lambda Functions ────────────────────────────

    const sfnLambdaDir = path.join(__dirname, '../lambda/step-functions');

    const parseEventFn = new lambdaNodejs.NodejsFunction(this, 'ParseEventFunction', {
      functionName: 'oncall-parse-event',
      entry: path.join(sfnLambdaDir, 'parse-event/index.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(30),
      memorySize: 256,
      environment: {
        MODEL_ID: 'global.anthropic.claude-haiku-4-5-20251001-v1:0',
      },
      bundling: defaultBundling,
    });
    parseEventFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:InvokeModel'],
        resources: ['*'],
      }),
    );

    const getSettingsFn = new lambdaNodejs.NodejsFunction(this, 'GetSettingsFunction', {
      functionName: 'oncall-get-settings',
      entry: path.join(sfnLambdaDir, 'get-settings/index.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(10),
      memorySize: 128,
      environment: {
        ONCALL_TABLE_NAME: scheduleTable.tableName,
      },
      bundling: defaultBundling,
    });
    scheduleTable.grantReadData(getSettingsFn);

    const checkDedupFn = new lambdaNodejs.NodejsFunction(this, 'CheckDedupFunction', {
      functionName: 'oncall-check-dedup',
      entry: path.join(sfnLambdaDir, 'check-dedup/index.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(10),
      memorySize: 128,
      environment: {
        CALL_LOGS_TABLE_NAME: callLogsTable.tableName,
      },
      bundling: defaultBundling,
    });
    callLogsTable.grantReadData(checkDedupFn);

    const createCallLogFn = new lambdaNodejs.NodejsFunction(this, 'CreateCallLogFunction', {
      functionName: 'oncall-create-call-log',
      entry: path.join(sfnLambdaDir, 'create-call-log/index.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(10),
      memorySize: 128,
      environment: {
        CALL_LOGS_TABLE_NAME: callLogsTable.tableName,
      },
      bundling: defaultBundling,
    });
    callLogsTable.grantReadWriteData(createCallLogFn);

    const getEngineerFn = new lambdaNodejs.NodejsFunction(this, 'GetEngineerFunction', {
      functionName: 'oncall-get-engineer',
      entry: path.join(sfnLambdaDir, 'get-engineer/index.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(10),
      memorySize: 128,
      environment: {
        ONCALL_TABLE_NAME: scheduleTable.tableName,
      },
      bundling: defaultBundling,
    });
    scheduleTable.grantReadData(getEngineerFn);

    const callEngineerFn = new lambdaNodejs.NodejsFunction(this, 'CallEngineerFunction', {
      functionName: 'oncall-call-engineer',
      entry: path.join(sfnLambdaDir, 'call-engineer/index.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(60),
      memorySize: 256,
      environment: {
        CONNECT_INSTANCE_ID: connectInstanceId,
        SOURCE_PHONE_NUMBER: sourcePhoneNumber,
        CALL_LOGS_TABLE_NAME: callLogsTable.tableName,
      },
      bundling: defaultBundling,
    });
    callLogsTable.grantReadWriteData(callEngineerFn);
    callEngineerFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['connect:StartOutboundVoiceContact'],
        resources: ['*'],
      }),
    );

    const updateCallStatusFn = new lambdaNodejs.NodejsFunction(this, 'UpdateCallStatusFunction', {
      functionName: 'oncall-update-call-status',
      entry: path.join(sfnLambdaDir, 'update-call-status/index.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(10),
      memorySize: 128,
      environment: {
        CALL_LOGS_TABLE_NAME: callLogsTable.tableName,
      },
      bundling: defaultBundling,
    });
    callLogsTable.grantReadWriteData(updateCallStatusFn);

    const callResponseFn = new lambdaNodejs.NodejsFunction(this, 'CallResponseFunction', {
      functionName: 'oncall-call-response',
      entry: path.join(sfnLambdaDir, 'call-response/index.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(10),
      memorySize: 128,
      bundling: defaultBundling,
    });

    // ─── Amazon Connect Contact Flow ──────────────────────────────

    const callResponseArn = callResponseFn.functionArn;

    const contactFlowContent = {
      Version: '2019-10-30',
      StartAction: 'set-voice',
      Metadata: {
        entryPointPosition: { x: 0, y: 0 },
        ActionMetadata: {
          'set-voice': { position: { x: 100, y: 0 } },
          'play-alert': { position: { x: 300, y: 0 } },
          'get-input': { position: { x: 500, y: 0 }, conditionMetadata: [{ id: 'c1', value: '1' }, { id: 'c2', value: '2' }] },
          'ack-confirmed': { position: { x: 700, y: -100 } },
          'escalate-message': { position: { x: 700, y: 100 } },
          'repeat-message': { position: { x: 500, y: 200 } },
          'get-input-retry': { position: { x: 700, y: 200 }, conditionMetadata: [{ id: 'c3', value: '1' }] },
          'invoke-callback-ack': { position: { x: 900, y: -100 } },
          'invoke-callback-escalate': { position: { x: 900, y: 100 } },
          'invoke-callback-no-response': { position: { x: 900, y: 200 } },
          'disconnect': { position: { x: 1100, y: 0 } },
        },
      },
      Actions: [
        {
          Identifier: 'set-voice',
          Type: 'UpdateContactTextToSpeechVoice',
          Parameters: { TextToSpeechEngine: 'Neural', TextToSpeechStyle: 'None', TextToSpeechVoice: 'Seoyeon' },
          Transitions: {
            NextAction: 'play-alert',
            Errors: [{ NextAction: 'disconnect', ErrorType: 'NoMatchingError' }],
          },
        },
        {
          Identifier: 'play-alert',
          Type: 'MessageParticipant',
          Parameters: {
            Text: '긴급 알림입니다. $.Attributes.alertTitle. 모니터: $.Attributes.monitorName. 상태: $.Attributes.alertStatus. 확인하시려면 1번, 에스컬레이션은 2번을 눌러주세요.',
          },
          Transitions: { NextAction: 'get-input' },
        },
        {
          Identifier: 'get-input',
          Type: 'GetParticipantInput',
          Parameters: { Text: '1번을 눌러 확인, 2번을 눌러 에스컬레이션.', StoreInput: 'False', InputTimeLimitSeconds: '10' },
          Transitions: {
            NextAction: 'repeat-message',
            Conditions: [
              { NextAction: 'ack-confirmed', Condition: { Operator: 'Equals', Operands: ['1'] } },
              { NextAction: 'escalate-message', Condition: { Operator: 'Equals', Operands: ['2'] } },
            ],
            Errors: [
              { NextAction: 'repeat-message', ErrorType: 'InputTimeLimitExceeded' },
              { NextAction: 'repeat-message', ErrorType: 'NoMatchingCondition' },
              { NextAction: 'disconnect', ErrorType: 'NoMatchingError' },
            ],
          },
        },
        {
          Identifier: 'ack-confirmed',
          Type: 'MessageParticipant',
          Parameters: { Text: '알림이 확인되었습니다. 감사합니다.' },
          Transitions: { NextAction: 'invoke-callback-ack' },
        },
        {
          Identifier: 'escalate-message',
          Type: 'MessageParticipant',
          Parameters: { Text: '에스컬레이션이 요청되었습니다.' },
          Transitions: { NextAction: 'invoke-callback-escalate' },
        },
        {
          Identifier: 'repeat-message',
          Type: 'MessageParticipant',
          Parameters: { Text: '응답이 없습니다. 다시 안내합니다. $.Attributes.alertTitle. 1번을 눌러 확인하세요.' },
          Transitions: { NextAction: 'get-input-retry' },
        },
        {
          Identifier: 'get-input-retry',
          Type: 'GetParticipantInput',
          Parameters: { Text: '1번을 눌러 확인하세요.', StoreInput: 'False', InputTimeLimitSeconds: '10' },
          Transitions: {
            NextAction: 'invoke-callback-no-response',
            Conditions: [
              { NextAction: 'ack-confirmed', Condition: { Operator: 'Equals', Operands: ['1'] } },
            ],
            Errors: [
              { NextAction: 'invoke-callback-no-response', ErrorType: 'InputTimeLimitExceeded' },
              { NextAction: 'invoke-callback-no-response', ErrorType: 'NoMatchingCondition' },
              { NextAction: 'disconnect', ErrorType: 'NoMatchingError' },
            ],
          },
        },
        {
          Identifier: 'invoke-callback-ack',
          Type: 'InvokeLambdaFunction',
          Parameters: {
            LambdaFunctionARN: callResponseArn,
            InvocationTimeLimitSeconds: '8',
            LambdaInvocationAttributes: { callResult: 'acknowledged' },
          },
          Transitions: {
            NextAction: 'disconnect',
            Errors: [{ NextAction: 'disconnect', ErrorType: 'NoMatchingError' }],
          },
        },
        {
          Identifier: 'invoke-callback-escalate',
          Type: 'InvokeLambdaFunction',
          Parameters: {
            LambdaFunctionARN: callResponseArn,
            InvocationTimeLimitSeconds: '8',
            LambdaInvocationAttributes: { callResult: 'escalated' },
          },
          Transitions: {
            NextAction: 'disconnect',
            Errors: [{ NextAction: 'disconnect', ErrorType: 'NoMatchingError' }],
          },
        },
        {
          Identifier: 'invoke-callback-no-response',
          Type: 'InvokeLambdaFunction',
          Parameters: {
            LambdaFunctionARN: callResponseArn,
            InvocationTimeLimitSeconds: '8',
            LambdaInvocationAttributes: { callResult: 'no_response' },
          },
          Transitions: {
            NextAction: 'disconnect',
            Errors: [{ NextAction: 'disconnect', ErrorType: 'NoMatchingError' }],
          },
        },
        { Identifier: 'disconnect', Type: 'DisconnectParticipant', Parameters: {}, Transitions: {} },
      ],
    };

    // Lambda must be associated with Connect instance before it can be used in a Contact Flow
    const lambdaAssociation = new connect.CfnIntegrationAssociation(this, 'CallResponseLambdaAssociation', {
      instanceId: connectInstanceArn,
      integrationType: 'LAMBDA_FUNCTION',
      integrationArn: callResponseFn.functionArn,
    });

    const contactFlow = new connect.CfnContactFlow(this, 'OutboundAlertFlow', {
      instanceArn: connectInstanceArn,
      name: 'oncall-outbound-alert',
      type: 'CONTACT_FLOW',
      content: JSON.stringify(contactFlowContent),
    });
    contactFlow.addDependency(lambdaAssociation);

    // Connect instance must allow invoking the call-response Lambda
    callResponseFn.addPermission('ConnectInvoke', {
      principal: new iam.ServicePrincipal('connect.amazonaws.com'),
      sourceArn: connectInstanceArn,
      action: 'lambda:InvokeFunction',
    });

    // Extract contactFlowId from ARN: .../contact-flow/<id>
    const contactFlowId = cdk.Fn.select(3, cdk.Fn.split('/', contactFlow.attrContactFlowArn));
    callEngineerFn.addEnvironment('CONTACT_FLOW_ID', contactFlowId);

    // ─── Step Functions State Machine Definition ───────────────────

    // Task states
    const parseEvent = new tasks.LambdaInvoke(this, 'ParseEvent', {
      lambdaFunction: parseEventFn,
      outputPath: '$.Payload',
    });

    const getSettings = new tasks.LambdaInvoke(this, 'GetSystemSettings', {
      lambdaFunction: getSettingsFn,
      outputPath: '$.Payload',
    });

    const checkDedup = new tasks.LambdaInvoke(this, 'CheckDedup', {
      lambdaFunction: checkDedupFn,
      outputPath: '$.Payload',
    });

    const createCallLog = new tasks.LambdaInvoke(this, 'CreateCallLog', {
      lambdaFunction: createCallLogFn,
      outputPath: '$.Payload',
    });

    const getEngineer = new tasks.LambdaInvoke(this, 'GetOncallEngineer', {
      lambdaFunction: getEngineerFn,
      outputPath: '$.Payload',
    });

    const callEngineer = new tasks.LambdaInvoke(this, 'CallEngineer', {
      lambdaFunction: callEngineerFn,
      integrationPattern: sfn.IntegrationPattern.WAIT_FOR_TASK_TOKEN,
      payload: sfn.TaskInput.fromObject({
        'taskToken': sfn.JsonPath.taskToken,
        'alert.$': '$.alert',
        'settings.$': '$.settings',
        'callLog.$': '$.callLog',
        'engineer.$': '$.engineer',
        'retryState.$': '$.retryState',
      }),
      resultPath: '$.callResult',
      heartbeatTimeout: sfn.Timeout.duration(cdk.Duration.seconds(90)),
    });

    // Update status (no engineer found)
    const updateStatusNoEngineer = new tasks.LambdaInvoke(this, 'UpdateStatusNoEngineer', {
      lambdaFunction: updateCallStatusFn,
      outputPath: '$.Payload',
      payload: sfn.TaskInput.fromObject({
        'alert.$': '$.alert',
        'settings.$': '$.settings',
        'callLog.$': '$.callLog',
        'engineer.$': '$.engineer',
        'isTest.$': '$.isTest',
        updateStatus: 'unresolved',
      }),
    });

    // Update status (retries exhausted)
    const updateStatusFailed = new tasks.LambdaInvoke(this, 'UpdateStatusFailed', {
      lambdaFunction: updateCallStatusFn,
      outputPath: '$.Payload',
      payload: sfn.TaskInput.fromObject({
        'alert.$': '$.alert',
        'settings.$': '$.settings',
        'callLog.$': '$.callLog',
        'engineer.$': '$.engineer',
        'retryState.$': '$.retryState',
        'callResult.$': '$.callResult',
        'isTest.$': '$.isTest',
        updateStatus: 'unresolved',
      }),
    });

    // Pass states
    const initRetryCounter = new sfn.Pass(this, 'InitRetryCounter', {
      result: sfn.Result.fromObject({ retryCount: 0 }),
      resultPath: '$.retryState',
    });

    const incrementRetry = new sfn.Pass(this, 'IncrementRetry', {
      inputPath: '$',
      parameters: {
        'alert.$': '$.alert',
        'settings.$': '$.settings',
        'callLog.$': '$.callLog',
        'engineer.$': '$.engineer',
        'callResult.$': '$.callResult',
        retryState: {
          'retryCount.$': 'States.MathAdd($.retryState.retryCount, 1)',
        },
      },
    });

    // Wait state for retry delay
    const waitRetry = new sfn.Wait(this, 'WaitRetry', {
      time: sfn.WaitTime.secondsPath('$.settings.retryDelaySeconds'),
    });

    // Update status (acknowledged)
    const updateStatusAcknowledged = new tasks.LambdaInvoke(this, 'UpdateStatusAcknowledged', {
      lambdaFunction: updateCallStatusFn,
      outputPath: '$.Payload',
      payload: sfn.TaskInput.fromObject({
        'alert.$': '$.alert',
        'settings.$': '$.settings',
        'callLog.$': '$.callLog',
        'engineer.$': '$.engineer',
        'callResult.$': '$.callResult',
        'retryState.$': '$.retryState',
        'isTest.$': '$.isTest',
        updateStatus: 'acknowledged',
      }),
    });

    // Terminal states
    const successEnd = new sfn.Succeed(this, 'CallAcknowledgedEnd');
    const noEngineerEnd = new sfn.Succeed(this, 'NoEngineerEnd');
    const retriesExhaustedEnd = new sfn.Succeed(this, 'RetriesExhaustedEnd');
    const dedupEnd = new sfn.Succeed(this, 'DedupEnd');

    // Choice states
    const checkDedupResult = new sfn.Choice(this, 'IsDeduplicated?')
      .when(
        sfn.Condition.booleanEquals('$.deduplicated', true),
        dedupEnd,
      )
      .otherwise(createCallLog);

    const checkEngineer = new sfn.Choice(this, 'EngineerFound?')
      .when(
        sfn.Condition.or(
          sfn.Condition.isNotPresent('$.engineer'),
          sfn.Condition.isNull('$.engineer'),
        ),
        updateStatusNoEngineer
          .next(noEngineerEnd),
      )
      .otherwise(
        initRetryCounter.next(callEngineer),
      );

    const checkCallResult = new sfn.Choice(this, 'CallAcknowledged?')
      .when(
        sfn.Condition.booleanEquals('$.callResult.acknowledged', true),
        updateStatusAcknowledged.next(successEnd),
      )
      .otherwise(incrementRetry);

    const checkRetries = new sfn.Choice(this, 'RetriesLeft?')
      .when(
        sfn.Condition.numberLessThanJsonPath('$.retryState.retryCount', '$.settings.maxRetryCount'),
        waitRetry.next(callEngineer),
      )
      .otherwise(
        updateStatusFailed
          .next(retriesExhaustedEnd),
      );

    // Heartbeat timeout or Lambda error → treat as not acknowledged
    const callNotAcknowledged = new sfn.Pass(this, 'CallNotAcknowledged', {
      result: sfn.Result.fromObject({ acknowledged: false }),
      resultPath: '$.callResult',
    });

    callEngineer.addCatch(callNotAcknowledged, {
      errors: ['States.ALL'],
      resultPath: '$.callError',
    });

    // Chain: callEngineer → checkCallResult → (incrementRetry → checkRetries)
    callEngineer.next(checkCallResult);
    callNotAcknowledged.next(checkCallResult);
    incrementRetry.next(checkRetries);

    // Chain: createCallLog → getEngineer → checkEngineer (non-dedup path)
    createCallLog.next(getEngineer).next(checkEngineer);

    // Main chain
    const definition = parseEvent
      .next(getSettings)
      .next(checkDedup)
      .next(checkDedupResult);

    // Log group for Step Functions
    const sfnLogGroup = new logs.LogGroup(this, 'SfnLogGroup', {
      logGroupName: '/aws/stepfunctions/oncall-alert-workflow',
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // State Machine
    const stateMachine = new sfn.StateMachine(this, 'OncallAlertWorkflow', {
      stateMachineName: 'oncall-alert-workflow',
      definitionBody: sfn.DefinitionBody.fromChainable(definition),
      stateMachineType: sfn.StateMachineType.STANDARD,
      timeout: cdk.Duration.minutes(10),
      tracingEnabled: true,
      logs: {
        destination: sfnLogGroup,
        level: sfn.LogLevel.ALL,
        includeExecutionData: true,
      },
    });

    // call-response Lambda: grant SendTaskSuccess/Failure
    // ARN constructed manually to avoid circular dependency:
    // CallResponseFn → StateMachine → CallEngineerFn → ContactFlow → CallResponseFn
    callResponseFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['states:SendTaskSuccess', 'states:SendTaskFailure'],
        resources: [
          `arn:aws:states:${this.region}:${this.account}:stateMachine:oncall-alert-workflow`,
        ],
      }),
    );

    // ─── EventBridge Pipe (SQS → Step Functions) ───────────────────

    const pipeRole = new iam.Role(this, 'AlertPipeRole', {
      roleName: 'oncall-alert-pipe-role',
      assumedBy: new iam.ServicePrincipal('pipes.amazonaws.com'),
    });

    alertQueue.grantConsumeMessages(pipeRole);
    stateMachine.grantStartExecution(pipeRole);

    new pipes.CfnPipe(this, 'AlertPipe', {
      name: 'oncall-alert-pipe',
      roleArn: pipeRole.roleArn,
      source: alertQueue.queueArn,
      sourceParameters: {
        sqsQueueParameters: {
          batchSize: 1,
        },
      },
      target: stateMachine.stateMachineArn,
      targetParameters: {
        stepFunctionStateMachineParameters: {
          invocationType: 'FIRE_AND_FORGET',
        },
      },
    });

    // ─── Alert Caller Wrapper Lambda (for test-call) ───────────────

    const alertCallerFn = new lambdaNodejs.NodejsFunction(this, 'AlertCallerFunction', {
      functionName: 'alert-caller',
      entry: path.join(__dirname, '../lambda/alert-caller/index.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(30),
      memorySize: 128,
      environment: {
        STATE_MACHINE_ARN: stateMachine.stateMachineArn,
      },
      bundling: defaultBundling,
    });

    stateMachine.grantStartExecution(alertCallerFn);

    // ─── Seed initial system settings into DynamoDB ──────────────────
    new cr.AwsCustomResource(this, 'SeedSystemSettings', {
      onCreate: {
        service: 'DynamoDB',
        action: 'updateItem',
        parameters: {
          TableName: scheduleTable.tableName,
          Key: {
            PK: { S: 'CONFIG' },
            SK: { S: 'SYSTEM_SETTINGS' },
          },
          UpdateExpression: [
            'SET maxRetryCount = if_not_exists(maxRetryCount, :mrc)',
            'retryDelaySeconds = if_not_exists(retryDelaySeconds, :rds)',
            'escalationThreshold = if_not_exists(escalationThreshold, :et)',
            'dedupCooldownMinutes = if_not_exists(dedupCooldownMinutes, :dcm)',
            'quietHoursStart = if_not_exists(quietHoursStart, :qhs)',
            'quietHoursEnd = if_not_exists(quietHoursEnd, :qhe)',
            'connectInstanceId = :cid',
            'contactFlowId = :fid',
            'sourcePhoneNumber = :phone',
            'updatedAt = :ua',
          ].join(', '),
          ExpressionAttributeValues: {
            ':mrc': { N: '3' },
            ':rds': { N: '60' },
            ':et': { N: '2' },
            ':dcm': { N: '15' },
            ':qhs': { S: '22:00' },
            ':qhe': { S: '08:00' },
            ':cid': { S: connectInstanceId },
            ':fid': { S: contactFlowId },
            ':phone': { S: sourcePhoneNumber },
            ':ua': { S: new Date().toISOString() },
          },
        },
        physicalResourceId: cr.PhysicalResourceId.of('seed-system-settings'),
      },
      onUpdate: {
        service: 'DynamoDB',
        action: 'updateItem',
        parameters: {
          TableName: scheduleTable.tableName,
          Key: {
            PK: { S: 'CONFIG' },
            SK: { S: 'SYSTEM_SETTINGS' },
          },
          UpdateExpression: 'SET connectInstanceId = :cid, contactFlowId = :fid, sourcePhoneNumber = :phone',
          ExpressionAttributeValues: {
            ':cid': { S: connectInstanceId },
            ':fid': { S: contactFlowId },
            ':phone': { S: sourcePhoneNumber },
          },
        },
        physicalResourceId: cr.PhysicalResourceId.of('seed-system-settings'),
      },
      policy: cr.AwsCustomResourcePolicy.fromSdkCalls({
        resources: [scheduleTable.tableArn],
      }),
    });

    // ─── Outputs ──────────────────────────────────────────────────────
    new cdk.CfnOutput(this, 'ContactFlowId', {
      value: contactFlowId,
      description: 'CDK-managed Contact Flow ID',
    });
  }
}
