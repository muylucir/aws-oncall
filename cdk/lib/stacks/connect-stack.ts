import * as cdk from 'aws-cdk-lib';
import * as connect from 'aws-cdk-lib/aws-connect';
import * as fs from 'fs';
import * as path from 'path';
import { Construct } from 'constructs';

export class ConnectStack extends cdk.Stack {
  public readonly instanceId: string;
  public readonly instanceArn: string;
  public readonly contactFlowArn: string;
  public readonly phoneNumber: string;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // 1. Amazon Connect Instance
    const instance = new connect.CfnInstance(this, 'ConnectInstance', {
      attributes: {
        outboundCalls: true,
        inboundCalls: false,
      },
      identityManagementType: 'CONNECT_MANAGED',
      instanceAlias: `oncall-${this.account}-${this.region}`,
    });

    this.instanceId = instance.attrId;
    this.instanceArn = instance.attrArn;

    // 2. Contact Flow
    const flowContent = fs.readFileSync(
      path.join(__dirname, '../contact-flows/outbound-alert-flow.json'),
      'utf-8',
    );

    const contactFlow = new connect.CfnContactFlow(this, 'OutboundAlertFlow', {
      instanceArn: instance.attrArn,
      content: flowContent,
      type: 'CONTACT_FLOW',
      name: 'OutboundAlertFlow',
    });

    contactFlow.addDependency(instance);
    this.contactFlowArn = contactFlow.attrContactFlowArn;

    // 3. Phone Number
    const phoneNumber = new connect.CfnPhoneNumber(this, 'PhoneNumber', {
      targetArn: instance.attrArn,
      countryCode: 'KR',
      type: 'DID',
    });

    phoneNumber.addDependency(instance);
    this.phoneNumber = phoneNumber.attrAddress;

    // CfnOutputs
    new cdk.CfnOutput(this, 'ConnectInstanceId', {
      value: this.instanceId,
      exportName: 'OncallConnectInstanceId',
    });

    new cdk.CfnOutput(this, 'ConnectInstanceArn', {
      value: this.instanceArn,
      exportName: 'OncallConnectInstanceArn',
    });

    new cdk.CfnOutput(this, 'ContactFlowArn', {
      value: this.contactFlowArn,
      exportName: 'OncallContactFlowArn',
    });

    new cdk.CfnOutput(this, 'PhoneNumberOutput', {
      value: this.phoneNumber,
      exportName: 'OncallPhoneNumber',
    });
  }
}
