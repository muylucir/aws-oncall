import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { WorkflowState } from '../shared/types';

const ddbClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const CALL_LOGS_TABLE_NAME = process.env.CALL_LOGS_TABLE_NAME!;

interface UpdateStatusInput extends WorkflowState {
  updateStatus: string;
}

export const handler = async (state: UpdateStatusInput): Promise<WorkflowState> => {
  const callLog = state.callLog!;
  const status = state.updateStatus;
  const timestamp = new Date().toISOString();

  console.log(`Updating call log status to: ${status}`);

  await ddbClient.send(
    new UpdateCommand({
      TableName: CALL_LOGS_TABLE_NAME,
      Key: { PK: callLog.pk, SK: callLog.sk },
      UpdateExpression: 'SET #s = :status, GSI2PK = :gsi2pk, updatedAt = :ts',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: {
        ':status': status,
        ':gsi2pk': `STATUS#${status}`,
        ':ts': timestamp,
      },
    }),
  );

  // Update individual call attempt statuses in callAttempts array
  const retryCount = state.retryState?.retryCount ?? 0;
  if (status === 'acknowledged') {
    // Acknowledged: update the current attempt (index = retryCount)
    try {
      await ddbClient.send(
        new UpdateCommand({
          TableName: CALL_LOGS_TABLE_NAME,
          Key: { PK: callLog.pk, SK: callLog.sk },
          UpdateExpression: `SET callAttempts[${retryCount}].#s = :attemptStatus`,
          ExpressionAttributeNames: { '#s': 'status' },
          ExpressionAttributeValues: { ':attemptStatus': 'acknowledged' },
        }),
      );
      console.log(`Updated call attempt [${retryCount}] status to: acknowledged`);
    } catch (err) {
      console.warn('Failed to update call attempt status (non-fatal):', err);
    }
  } else if (status === 'unresolved' && retryCount > 0) {
    // Unresolved (retries exhausted): retryCount was already incremented past the last attempt.
    // Update all attempts that are still 'initiated' to 'no-answer'.
    for (let i = 0; i < retryCount; i++) {
      try {
        await ddbClient.send(
          new UpdateCommand({
            TableName: CALL_LOGS_TABLE_NAME,
            Key: { PK: callLog.pk, SK: callLog.sk },
            UpdateExpression: `SET callAttempts[${i}].#s = :attemptStatus`,
            ConditionExpression: `callAttempts[${i}].#s = :initiated`,
            ExpressionAttributeNames: { '#s': 'status' },
            ExpressionAttributeValues: {
              ':attemptStatus': 'no-answer',
              ':initiated': 'initiated',
            },
          }),
        );
      } catch {
        // ConditionalCheckFailed or index out of range — skip
      }
    }
    console.log(`Updated ${retryCount} call attempt(s) to: no-answer`);
  }

  // Sync dedup sentinel record status (skip for test calls or missing sourceAlertId)
  const { alert, isTest } = state;
  if (!isTest && alert.sourceAlertId) {
    const dedupPK = `DEDUP#${alert.teamName}#${alert.alertSource}#${alert.sourceAlertId}`;
    try {
      await ddbClient.send(
        new UpdateCommand({
          TableName: CALL_LOGS_TABLE_NAME,
          Key: { PK: dedupPK, SK: 'ACTIVE' },
          UpdateExpression: 'SET callLogStatus = :status, updatedAt = :ts',
          ConditionExpression: 'callLogPK = :pk AND callLogSK = :sk',
          ExpressionAttributeValues: {
            ':status': status,
            ':ts': timestamp,
            ':pk': callLog.pk,
            ':sk': callLog.sk,
          },
        }),
      );
      console.log('Updated dedup sentinel status:', dedupPK, status);
    } catch (err: any) {
      if (err.name === 'ConditionalCheckFailedException') {
        console.log('Dedup sentinel owned by another call log, skipping update');
      } else {
        console.warn('Failed to update dedup sentinel (non-fatal):', err);
      }
    }
  }

  return state;
};
