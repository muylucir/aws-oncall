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

  return state;
};
