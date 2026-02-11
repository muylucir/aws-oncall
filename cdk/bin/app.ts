#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { ConnectStack } from '../lib/stacks/connect-stack';
import { AlertingStack } from '../lib/stacks/alerting-stack';

const app = new cdk.App();

const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION ?? 'ap-northeast-2',
};

const connectStack = new ConnectStack(app, 'OncallConnectStack', { env });

new AlertingStack(app, 'OncallAlertingStack', {
  env,
  connectInstanceId: app.node.tryGetContext('connectInstanceId'),
  contactFlowId: app.node.tryGetContext('contactFlowId'),
  sourcePhoneNumber: app.node.tryGetContext('sourcePhoneNumber'),
  datadogPartnerEventBusName: app.node.tryGetContext('datadogEventBusName'),
  enableCloudWatchSource: app.node.tryGetContext('enableCloudWatch') === 'true',
  enableWebhookIngestion: app.node.tryGetContext('enableWebhook') === 'true',
  webhookSecret: app.node.tryGetContext('webhookSecret'),
});
