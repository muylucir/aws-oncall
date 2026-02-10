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
  connectInstanceId: connectStack.instanceId,
  contactFlowArn: connectStack.contactFlowArn,
  sourcePhoneNumber: connectStack.phoneNumber,
  datadogPartnerEventBusName: app.node.tryGetContext('datadogEventBusName')
    ?? 'aws.partner/datadog.com/Datadog-default',
});
