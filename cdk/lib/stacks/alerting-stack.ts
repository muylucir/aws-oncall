import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaNodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as lambdaEventSources from 'aws-cdk-lib/aws-lambda-event-sources';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as path from 'path';
import { Construct } from 'constructs';

interface AlertingStackProps extends cdk.StackProps {
  connectInstanceId: string;
  contactFlowArn: string;
  sourcePhoneNumber: string;
  datadogPartnerEventBusName: string;
}

export class AlertingStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: AlertingStackProps) {
    super(scope, id, props);

    // 1. DynamoDB: oncall-schedule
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

    // 2. DynamoDB: oncall-call-logs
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

    // 3. SQS: Dead Letter Queue
    const dlq = new sqs.Queue(this, 'AlertDLQ', {
      queueName: 'oncall-alert-dlq',
      retentionPeriod: cdk.Duration.days(14),
    });

    // 4. SQS: Alert Queue
    const alertQueue = new sqs.Queue(this, 'AlertQueue', {
      queueName: 'oncall-alert-queue',
      visibilityTimeout: cdk.Duration.seconds(120),
      deadLetterQueue: {
        queue: dlq,
        maxReceiveCount: 3,
      },
    });

    // 5. SNS Topic: SMS backup
    const smsTopic = new sns.Topic(this, 'SmsBackupTopic', {
      topicName: 'oncall-sms-backup',
    });

    // 6. Lambda: alert-caller
    const alertCallerFn = new lambdaNodejs.NodejsFunction(this, 'AlertCallerFunction', {
      functionName: 'alert-caller',
      entry: path.join(__dirname, '../lambda/alert-caller/index.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(60),
      memorySize: 256,
      environment: {
        CONNECT_INSTANCE_ID: props.connectInstanceId,
        CONTACT_FLOW_ID: cdk.Fn.select(
          3,
          cdk.Fn.split('/', props.contactFlowArn),
        ),
        SOURCE_PHONE_NUMBER: props.sourcePhoneNumber,
        ONCALL_TABLE_NAME: scheduleTable.tableName,
        CALL_LOGS_TABLE_NAME: callLogsTable.tableName,
        SMS_TOPIC_ARN: smsTopic.topicArn,
      },
      bundling: {
        externalModules: [],
        minify: true,
        sourceMap: true,
      },
    });

    // SQS event source
    alertCallerFn.addEventSource(
      new lambdaEventSources.SqsEventSource(alertQueue, {
        batchSize: 1,
        maxConcurrency: 2,
      }),
    );

    // 7. EventBridge: partner event bus + rule
    const partnerBus = events.EventBus.fromEventBusName(
      this,
      'DatadogPartnerBus',
      props.datadogPartnerEventBusName,
    );

    new events.Rule(this, 'DatadogAlertRule', {
      eventBus: partnerBus,
      ruleName: 'oncall-datadog-alert-rule',
      eventPattern: {
        source: [{ prefix: 'aws.partner/datadog.com' }] as any[],
        detailType: ['Datadog Alert Notification'],
        detail: {
          alert_type: ['error'],
          meta: {
            transition: {
              trans_type: ['alert'],
            },
            states: {
              dest_state: ['Alert'],
            },
          },
        },
      },
      targets: [new targets.SqsQueue(alertQueue)],
    });

    // 8. CloudWatch Alarm on DLQ
    new cloudwatch.Alarm(this, 'DlqAlarm', {
      alarmName: 'oncall-dlq-messages-alarm',
      metric: dlq.metricApproximateNumberOfMessagesVisible(),
      threshold: 1,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
    });

    // 9. IAM grants
    scheduleTable.grantReadWriteData(alertCallerFn);
    callLogsTable.grantReadWriteData(alertCallerFn);

    alertCallerFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['connect:StartOutboundVoiceContact'],
        resources: ['*'],
      }),
    );

    alertCallerFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['sns:Publish'],
        resources: [smsTopic.topicArn],
      }),
    );
  }
}
