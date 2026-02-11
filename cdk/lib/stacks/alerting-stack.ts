import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as sns from 'aws-cdk-lib/aws-sns';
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
import * as cr from 'aws-cdk-lib/custom-resources';
import * as path from 'path';
import { Construct } from 'constructs';

interface AlertingStackProps extends cdk.StackProps {
  /** Connect Instance ID — CDK context 'connectInstanceId' 로도 설정 가능 */
  connectInstanceId?: string;
  /** Contact Flow ID — CDK context 'contactFlowId' 로도 설정 가능 */
  contactFlowId?: string;
  /** 발신 전화번호 — CDK context 'sourcePhoneNumber' 로도 설정 가능 */
  sourcePhoneNumber?: string;
  datadogPartnerEventBusName?: string;
  enableCloudWatchSource?: boolean;
  enableWebhookIngestion?: boolean;
  webhookSecret?: string;
}

export class AlertingStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: AlertingStackProps) {
    super(scope, id, props);

    // Connect 값: props > CDK context > placeholder (나중에 설정)
    const connectInstanceId =
      props.connectInstanceId
      ?? this.node.tryGetContext('connectInstanceId')
      ?? 'PLACEHOLDER_INSTANCE_ID';
    const contactFlowId =
      props.contactFlowId
      ?? this.node.tryGetContext('contactFlowId')
      ?? 'PLACEHOLDER_FLOW_ID';
    const sourcePhoneNumber =
      props.sourcePhoneNumber
      ?? this.node.tryGetContext('sourcePhoneNumber')
      ?? 'PLACEHOLDER_PHONE_NUMBER';

    if (connectInstanceId.startsWith('PLACEHOLDER')) {
      console.warn(
        '\n⚠️  Connect 설정이 placeholder 입니다. 전화 발신이 동작하지 않습니다.\n'
        + '   배포 후 Connect 콘솔에서 설정을 완료하고 다시 배포하세요:\n'
        + '   npx cdk deploy OncallAlertingStack \\\n'
        + '     -c connectInstanceId=<ID> -c contactFlowId=<ID> -c sourcePhoneNumber=<NUMBER>\n',
      );
    }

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

    // ─── SNS ───────────────────────────────────────────────────────

    const smsTopic = new sns.Topic(this, 'SmsBackupTopic', {
      topicName: 'oncall-sms-backup',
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

      // Webhook ingestion Lambda with Function URL
      const webhookFn = new lambdaNodejs.NodejsFunction(this, 'WebhookIngestionFunction', {
        functionName: 'oncall-webhook-ingestion',
        entry: path.join(__dirname, '../lambda/webhook-ingestion/index.ts'),
        handler: 'handler',
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(10),
        memorySize: 128,
        environment: {
          EVENT_BUS_NAME: alertBus.eventBusName,
          WEBHOOK_SECRET: props.webhookSecret ?? '',
        },
        bundling: defaultBundling,
      });
      alertBus.grantPutEventsTo(webhookFn);
      const fnUrl = webhookFn.addFunctionUrl({
        authType: lambda.FunctionUrlAuthType.NONE,
      });
      new cdk.CfnOutput(this, 'WebhookIngestionUrl', {
        value: fnUrl.url,
        description: 'Webhook ingestion endpoint URL',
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
        CONTACT_FLOW_ID: contactFlowId,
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
      outputPath: '$.Payload',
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
        updateStatus: 'unresolved',
      }),
    });

    // SMS notifications via SNS SDK integration
    const sendSmsNoEngineer = new tasks.SnsPublish(this, 'SendSmsNoEngineer', {
      topic: smsTopic,
      subject: sfn.JsonPath.format('[Oncall Alert] {}', sfn.JsonPath.stringAt('$.alert.alertName')),
      message: sfn.TaskInput.fromJsonPathAt(
        "States.Format('긴급 알림: {}\n팀: {}\n담당자 없음 - SMS 백업 알림입니다.', $.alert.alertName, $.alert.teamName)",
      ),
      resultPath: sfn.JsonPath.DISCARD,
    });

    const sendSmsFailed = new tasks.SnsPublish(this, 'SendSmsFailed', {
      topic: smsTopic,
      subject: sfn.JsonPath.format('[Oncall Alert] {}', sfn.JsonPath.stringAt('$.alert.alertName')),
      message: sfn.TaskInput.fromJsonPathAt(
        "States.Format('긴급 알림: {}\n팀: {}\n전화 연결 실패 - SMS 백업 알림입니다.', $.alert.alertName, $.alert.teamName)",
      ),
      resultPath: sfn.JsonPath.DISCARD,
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

    // Terminal states
    const successEnd = new sfn.Succeed(this, 'CallAcknowledgedEnd');
    const noEngineerEnd = new sfn.Succeed(this, 'NoEngineerEnd');
    const retriesExhaustedEnd = new sfn.Succeed(this, 'RetriesExhaustedEnd');

    // Choice states
    const checkEngineer = new sfn.Choice(this, 'EngineerFound?')
      .when(
        sfn.Condition.or(
          sfn.Condition.isNotPresent('$.engineer'),
          sfn.Condition.isNull('$.engineer'),
        ),
        updateStatusNoEngineer
          .next(sendSmsNoEngineer)
          .next(noEngineerEnd),
      )
      .otherwise(
        initRetryCounter.next(callEngineer),
      );

    const checkCallResult = new sfn.Choice(this, 'CallAcknowledged?')
      .when(
        sfn.Condition.booleanEquals('$.callResult.acknowledged', true),
        successEnd,
      )
      .otherwise(incrementRetry);

    const checkRetries = new sfn.Choice(this, 'RetriesLeft?')
      .when(
        sfn.Condition.numberLessThanJsonPath('$.retryState.retryCount', '$.settings.maxRetryCount'),
        waitRetry.next(callEngineer),
      )
      .otherwise(
        updateStatusFailed
          .next(sendSmsFailed)
          .next(retriesExhaustedEnd),
      );

    // Chain: callEngineer → checkCallResult → (incrementRetry → checkRetries)
    callEngineer.next(checkCallResult);
    incrementRetry.next(checkRetries);

    // Main chain
    const definition = parseEvent
      .next(getSettings)
      .next(createCallLog)
      .next(getEngineer)
      .next(checkEngineer);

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
        action: 'putItem',
        parameters: {
          TableName: scheduleTable.tableName,
          Item: {
            PK: { S: 'CONFIG' },
            SK: { S: 'SYSTEM_SETTINGS' },
            maxRetryCount: { N: '3' },
            retryDelaySeconds: { N: '60' },
            escalationThreshold: { N: '2' },
            quietHoursStart: { S: '22:00' },
            quietHoursEnd: { S: '08:00' },
            connectInstanceId: { S: connectInstanceId },
            contactFlowId: { S: contactFlowId },
            sourcePhoneNumber: { S: sourcePhoneNumber },
            updatedAt: { S: new Date().toISOString() },
          },
          ConditionExpression: 'attribute_not_exists(PK)',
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
  }
}
