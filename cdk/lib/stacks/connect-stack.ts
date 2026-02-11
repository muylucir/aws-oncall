import * as cdk from 'aws-cdk-lib';
import * as connect from 'aws-cdk-lib/aws-connect';
import * as cr from 'aws-cdk-lib/custom-resources';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as path from 'path';
import { Construct } from 'constructs';

interface ConnectStackProps extends cdk.StackProps {
  adminUsername?: string;
  adminPassword?: string;
  adminFirstName?: string;
  adminLastName?: string;
}

export class ConnectStack extends cdk.Stack {
  public readonly instanceId: string;
  public readonly instanceArn: string;

  constructor(scope: Construct, id: string, props?: ConnectStackProps) {
    super(scope, id, props);

    const adminUsername = props?.adminUsername
      ?? this.node.tryGetContext('connectAdminUsername')
      ?? 'admin';
    const adminPassword = props?.adminPassword
      ?? this.node.tryGetContext('connectAdminPassword');
    const adminFirstName = props?.adminFirstName
      ?? this.node.tryGetContext('connectAdminFirstName')
      ?? 'Admin';
    const adminLastName = props?.adminLastName
      ?? this.node.tryGetContext('connectAdminLastName')
      ?? 'User';

    // Amazon Connect Instance (outbound-only)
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

    // ─── Admin User Custom Resource ────────────────────────────────
    if (adminPassword) {
      const adminUserFn = new nodejs.NodejsFunction(this, 'AdminUserFn', {
        entry: path.join(__dirname, '../lambda/connect-admin-user/index.ts'),
        handler: 'handler',
        runtime: lambda.Runtime.NODEJS_22_X,
        timeout: cdk.Duration.minutes(2),
        initialPolicy: [
          new iam.PolicyStatement({
            actions: [
              'connect:ListSecurityProfiles',
              'connect:ListRoutingProfiles',
              'connect:CreateUser',
              'connect:ListUsers',
              'connect:DeleteUser',
            ],
            resources: [
              this.instanceArn,
              `${this.instanceArn}/*`,
            ],
          }),
        ],
      });

      const provider = new cr.Provider(this, 'AdminUserProvider', {
        onEventHandler: adminUserFn,
      });

      new cdk.CustomResource(this, 'AdminUser', {
        serviceToken: provider.serviceToken,
        properties: {
          InstanceId: this.instanceId,
          Username: adminUsername,
          Password: adminPassword,
          FirstName: adminFirstName,
          LastName: adminLastName,
        },
      });
    }

    // ─── Outputs ──────────────────────────────────────────────────
    new cdk.CfnOutput(this, 'ConnectInstanceId', {
      value: this.instanceId,
      exportName: 'OncallConnectInstanceId',
    });

    new cdk.CfnOutput(this, 'ConnectInstanceArn', {
      value: this.instanceArn,
      exportName: 'OncallConnectInstanceArn',
    });

    new cdk.CfnOutput(this, 'ConnectLoginUrl', {
      value: `https://oncall-${this.account}-${this.region}.my.connect.aws`,
      description: 'Amazon Connect login URL',
    });

    if (adminPassword) {
      new cdk.CfnOutput(this, 'ConnectAdminUsername', {
        value: adminUsername,
        description: 'Connect admin username',
      });
    }
  }
}
