import { Handler } from 'aws-lambda';
import { SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';

const sfnClient = new SFNClient({});
const STATE_MACHINE_ARN = process.env.STATE_MACHINE_ARN!;

interface TestCallEvent {
  teamName: string;
  isTest?: boolean;
  alertSource?: string;
  alertPayload?: unknown;
}

export const handler: Handler = async (event: TestCallEvent) => {
  console.log('alert-caller wrapper invoked:', JSON.stringify(event));

  const source = event.alertSource ?? 'test';
  const testEvent = event.alertPayload ?? buildDefaultTestPayload(source, event.teamName, event.isTest);

  const sfnInput = {
    ...(testEvent as Record<string, unknown>),
    isTest: event.isTest ?? false,
  };

  const result = await sfnClient.send(
    new StartExecutionCommand({
      stateMachineArn: STATE_MACHINE_ARN,
      input: JSON.stringify(sfnInput),
    }),
  );

  return {
    statusCode: 200,
    body: {
      executionArn: result.executionArn,
      startDate: result.startDate?.toISOString(),
    },
  };
};

function buildDefaultTestPayload(source: string, teamName: string, isTest?: boolean): unknown {
  const testLabel = isTest ? `[TEST] Manual test call - ${teamName}` : 'Manual call';

  switch (source) {
    case 'cloudwatch':
      return {
        source: 'aws.cloudwatch',
        'detail-type': 'CloudWatch Alarm State Change',
        detail: {
          alarmName: `[${teamName}] ${testLabel}`,
          state: { value: 'ALARM', reason: 'Test call' },
          previousState: { value: 'OK' },
        },
        resources: [`arn:aws:cloudwatch:ap-northeast-2:000000000000:alarm:test-alarm`],
      };
    case 'grafana':
      return {
        source: 'oncall.grafana',
        'detail-type': 'grafana Alert',
        detail: {
          title: testLabel,
          ruleUid: 'test-rule-uid',
          state: 'alerting',
          tags: { team: teamName, env: 'test' },
        },
      };
    default:
      // Datadog-style or generic test event
      return {
        source: 'oncall.test',
        'detail-type': 'Test Alert',
        detail: {
          alert_type: 'error',
          meta: {
            monitor: { id: 0, name: testLabel },
            transition: { trans_name: 'Triggered', trans_type: 'alert' },
            states: { source_state: 'OK', dest_state: 'Alert' },
          },
          tags: [`team:${teamName}`, 'test:true'],
        },
      };
  }
}
