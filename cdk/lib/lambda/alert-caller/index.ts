import { SQSHandler, SQSRecord } from 'aws-lambda';
import {
  ConnectClient,
  StartOutboundVoiceContactCommand,
} from '@aws-sdk/client-connect';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { ulid } from 'ulid';
import {
  DatadogEvent,
  CallAttempt,
  SystemSettings,
  OncallEngineer,
} from './types';

const connectClient = new ConnectClient({});
const ddbClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const snsClient = new SNSClient({});

const CONNECT_INSTANCE_ID = process.env.CONNECT_INSTANCE_ID!;
const CONTACT_FLOW_ID = process.env.CONTACT_FLOW_ID!;
const SOURCE_PHONE_NUMBER = process.env.SOURCE_PHONE_NUMBER!;
const ONCALL_TABLE_NAME = process.env.ONCALL_TABLE_NAME!;
const CALL_LOGS_TABLE_NAME = process.env.CALL_LOGS_TABLE_NAME!;
const SMS_TOPIC_ARN = process.env.SMS_TOPIC_ARN!;

const DEFAULT_SETTINGS: SystemSettings = {
  maxRetryCount: 3,
  retryDelaySeconds: 30,
  escalationThreshold: 3,
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractTeamFromTags(tags: string[]): string {
  for (const tag of tags) {
    if (tag.startsWith('team:')) {
      return tag.split(':')[1];
    }
  }
  return 'default';
}

async function getSystemSettings(): Promise<SystemSettings> {
  try {
    const result = await ddbClient.send(
      new GetCommand({
        TableName: ONCALL_TABLE_NAME,
        Key: { PK: 'CONFIG', SK: 'SYSTEM_SETTINGS' },
      }),
    );
    if (result.Item) {
      return {
        maxRetryCount: result.Item.maxRetryCount ?? DEFAULT_SETTINGS.maxRetryCount,
        retryDelaySeconds: result.Item.retryDelaySeconds ?? DEFAULT_SETTINGS.retryDelaySeconds,
        escalationThreshold: result.Item.escalationThreshold ?? DEFAULT_SETTINGS.escalationThreshold,
      };
    }
  } catch (err) {
    console.warn('Failed to fetch system settings, using defaults:', err);
  }
  return DEFAULT_SETTINGS;
}

async function getOncallEngineer(teamName: string): Promise<OncallEngineer | null> {
  const today = new Date().toISOString().split('T')[0];

  try {
    // 1. Get rotation config
    const configResult = await ddbClient.send(
      new GetCommand({
        TableName: ONCALL_TABLE_NAME,
        Key: { PK: `TEAM#${teamName}`, SK: 'ROTATION_CONFIG' },
      }),
    );

    if (!configResult.Item || !configResult.Item.rotationOrder?.length) {
      console.warn(`No rotation config for team: ${teamName}`);
      return null;
    }

    const rotationOrder: string[] = configResult.Item.rotationOrder;
    const handoffDay: number = configResult.Item.handoffDay ?? 1;
    const rotationStartDate: string = configResult.Item.rotationStartDate;

    // 2. Check for manual override today
    const overrideResult = await ddbClient.send(
      new GetCommand({
        TableName: ONCALL_TABLE_NAME,
        Key: { PK: `TEAM#${teamName}`, SK: `OVERRIDE#${today}` },
      }),
    );

    if (overrideResult.Item) {
      return {
        engineerName: overrideResult.Item.engineerName,
        phoneNumber: overrideResult.Item.phoneNumber,
        email: overrideResult.Item.email ?? '',
        teamName,
      };
    }

    // 3. Compute rotation assignment
    const targetDate = new Date(today + 'T00:00:00Z');
    const anchorDate = new Date(rotationStartDate + 'T00:00:00Z');

    function getWeekStart(date: Date, hd: number): Date {
      const dayOfWeek = date.getUTCDay();
      const diff = (dayOfWeek - hd + 7) % 7;
      return new Date(date.getTime() - diff * 86400000);
    }

    const targetWeekStart = getWeekStart(targetDate, handoffDay);
    const anchorWeekStart = getWeekStart(anchorDate, handoffDay);
    const daysDiff = Math.round(
      (targetWeekStart.getTime() - anchorWeekStart.getTime()) / 86400000,
    );
    const weekIndex = Math.floor(daysDiff / 7);
    const normalizedIndex =
      ((weekIndex % rotationOrder.length) + rotationOrder.length) %
      rotationOrder.length;

    // 4. Get leaves for rotation members (parallel queries)
    const leaveResults = await Promise.all(
      rotationOrder.map((engId) =>
        ddbClient.send(
          new QueryCommand({
            TableName: ONCALL_TABLE_NAME,
            KeyConditionExpression: 'PK = :pk AND begins_with(SK, :sk)',
            ExpressionAttributeValues: {
              ':pk': `ENGINEER#${engId}`,
              ':sk': 'LEAVE#',
            },
          }),
        ),
      ),
    );

    const onLeaveSet = new Set<string>();
    for (let i = 0; i < rotationOrder.length; i++) {
      const items = leaveResults[i].Items ?? [];
      for (const item of items) {
        if (item.startDate <= today && item.endDate >= today) {
          onLeaveSet.add(rotationOrder[i]);
          break;
        }
      }
    }

    // 5. Find available engineer (skip if on leave)
    let assignedId = rotationOrder[normalizedIndex];
    if (onLeaveSet.has(assignedId)) {
      for (let i = 1; i < rotationOrder.length; i++) {
        const candidateIndex = (normalizedIndex + i) % rotationOrder.length;
        if (!onLeaveSet.has(rotationOrder[candidateIndex])) {
          assignedId = rotationOrder[candidateIndex];
          break;
        }
      }
    }

    // 6. Get engineer details
    const engResult = await ddbClient.send(
      new GetCommand({
        TableName: ONCALL_TABLE_NAME,
        Key: { PK: `ENGINEER#${assignedId}`, SK: 'METADATA' },
      }),
    );

    if (!engResult.Item) {
      console.error(`Engineer not found: ${assignedId}`);
      return null;
    }

    return {
      engineerName: engResult.Item.name,
      phoneNumber: engResult.Item.phoneNumber,
      email: engResult.Item.email ?? '',
      teamName,
    };
  } catch (err) {
    console.error('Failed to compute oncall engineer:', err);
  }
  return null;
}

async function createCallLogRecord(
  teamName: string,
  alertTitle: string,
  monitorId: number,
  monitorName: string,
  event: DatadogEvent,
): Promise<{ pk: string; sk: string }> {
  const timestamp = new Date().toISOString();
  const pk = `TEAM#${teamName}`;
  const sk = `ALERT#${timestamp}#${ulid()}`;

  await ddbClient.send(
    new PutCommand({
      TableName: CALL_LOGS_TABLE_NAME,
      Item: {
        PK: pk,
        SK: sk,
        GSI1PK: 'ALERTS',
        GSI1SK: timestamp,
        GSI2PK: 'STATUS#in-progress',
        GSI2SK: timestamp,
        alertTitle,
        monitorId,
        monitorName,
        status: 'in-progress',
        callAttempts: [],
        createdAt: timestamp,
        rawEvent: event,
      },
    }),
  );

  return { pk, sk };
}

async function appendCallAttempt(
  pk: string,
  sk: string,
  attempt: CallAttempt,
): Promise<void> {
  await ddbClient.send(
    new UpdateCommand({
      TableName: CALL_LOGS_TABLE_NAME,
      Key: { PK: pk, SK: sk },
      UpdateExpression: 'SET callAttempts = list_append(callAttempts, :attempt)',
      ExpressionAttributeValues: {
        ':attempt': [attempt],
      },
    }),
  );
}

async function updateCallLogStatus(
  pk: string,
  sk: string,
  status: string,
): Promise<void> {
  const timestamp = new Date().toISOString();
  await ddbClient.send(
    new UpdateCommand({
      TableName: CALL_LOGS_TABLE_NAME,
      Key: { PK: pk, SK: sk },
      UpdateExpression: 'SET #s = :status, GSI2PK = :gsi2pk, updatedAt = :ts',
      ExpressionAttributeNames: {
        '#s': 'status',
      },
      ExpressionAttributeValues: {
        ':status': status,
        ':gsi2pk': `STATUS#${status}`,
        ':ts': timestamp,
      },
    }),
  );
}

async function sendSmsBackup(
  alertTitle: string,
  monitorName: string,
  teamName: string,
): Promise<void> {
  try {
    await snsClient.send(
      new PublishCommand({
        TopicArn: SMS_TOPIC_ARN,
        Subject: `[Oncall Alert] ${alertTitle}`,
        Message: `긴급 알림: ${alertTitle}\n모니터: ${monitorName}\n팀: ${teamName}\n전화 연결 실패 - SMS 백업 알림입니다.`,
      }),
    );
  } catch (err) {
    console.warn('Failed to send SMS backup, ignoring:', err);
  }
}

async function processRecord(record: SQSRecord): Promise<void> {
  const event: DatadogEvent = JSON.parse(record.body);

  const alertTitle = event.detail.meta.monitor.name;
  const monitorId = event.detail.meta.monitor.id;
  const monitorName = event.detail.meta.monitor.name;
  const alertStatus = event.detail.meta.states.dest_state;
  const tags = event.detail.tags ?? [];
  const teamName = extractTeamFromTags(tags);

  const settings = await getSystemSettings();

  const { pk, sk } = await createCallLogRecord(
    teamName,
    alertTitle,
    monitorId,
    monitorName,
    event,
  );

  const engineer = await getOncallEngineer(teamName);
  if (!engineer) {
    console.error(`No oncall engineer found for team: ${teamName}`);
    await updateCallLogStatus(pk, sk, 'unresolved');
    await sendSmsBackup(alertTitle, monitorName, teamName);
    return;
  }

  let acknowledged = false;

  for (let attempt = 1; attempt <= settings.maxRetryCount; attempt++) {
    const calledAt = new Date().toISOString();
    let contactId = '';
    let status: CallAttempt['status'] = 'initiated';

    try {
      const response = await connectClient.send(
        new StartOutboundVoiceContactCommand({
          InstanceId: CONNECT_INSTANCE_ID,
          ContactFlowId: CONTACT_FLOW_ID,
          DestinationPhoneNumber: engineer.phoneNumber,
          SourcePhoneNumber: SOURCE_PHONE_NUMBER,
          Attributes: {
            alertTitle,
            monitorName,
            alertStatus,
          },
        }),
      );

      contactId = response.ContactId ?? '';
      status = 'connected';
      acknowledged = true;

      const callAttempt: CallAttempt = {
        engineerName: engineer.engineerName,
        phoneNumber: engineer.phoneNumber,
        attempt,
        status: 'acknowledged',
        connectContactId: contactId,
        calledAt,
        duration: 0,
      };

      await appendCallAttempt(pk, sk, callAttempt);
      await updateCallLogStatus(pk, sk, 'acknowledged');
      break;
    } catch (err) {
      console.error(`Call attempt ${attempt} failed:`, err);
      status = 'failed';

      const callAttempt: CallAttempt = {
        engineerName: engineer.engineerName,
        phoneNumber: engineer.phoneNumber,
        attempt,
        status,
        connectContactId: contactId,
        calledAt,
        duration: 0,
      };

      await appendCallAttempt(pk, sk, callAttempt);

      if (attempt < settings.maxRetryCount) {
        await delay(settings.retryDelaySeconds * 1000);
      }
    }
  }

  if (!acknowledged) {
    await updateCallLogStatus(pk, sk, 'unresolved');
    await sendSmsBackup(alertTitle, monitorName, teamName);
  }
}

export const handler: SQSHandler = async (event) => {
  for (const record of event.Records) {
    await processRecord(record);
  }
};
