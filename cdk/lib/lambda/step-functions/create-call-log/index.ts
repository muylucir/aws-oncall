import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import { ulid } from 'ulid';
import { WorkflowState } from '../shared/types';

const ddbClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const CALL_LOGS_TABLE_NAME = process.env.CALL_LOGS_TABLE_NAME!;

export const handler = async (state: WorkflowState): Promise<WorkflowState> => {
  const timestamp = new Date().toISOString();
  const pk = `TEAM#${state.alert.teamName}`;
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
        // New canonical fields
        alertName: state.alert.alertName,
        sourceAlertId: state.alert.sourceAlertId,
        alertSource: state.alert.alertSource,
        teamName: state.alert.teamName,
        alertId: sk,
        isTest: state.isTest ?? false,
        totalAttempts: 0,
        maxRetries: state.settings?.maxRetryCount ?? 3,
        alertPayload: state.alert.rawEvent ?? {},
        // Backward-compatible dual-write
        alertTitle: state.alert.alertName,
        monitorId: state.alert.sourceAlertId,
        monitorName: state.alert.alertName,
        status: 'in-progress',
        callAttempts: [],
        createdAt: timestamp,
        rawEvent: state.alert.rawEvent,
      },
    }),
  );

  console.log('Created call log:', pk, sk);
  return { ...state, callLog: { pk, sk } };
};
