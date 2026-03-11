import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb';
import { WorkflowState } from '../shared/types';

const ddbClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const CALL_LOGS_TABLE_NAME = process.env.CALL_LOGS_TABLE_NAME!;

export const handler = async (state: WorkflowState): Promise<WorkflowState> => {
  const { alert, settings, isTest } = state;
  const cooldown = settings?.dedupCooldownMinutes ?? 15;

  // Skip dedup: test calls, missing sourceAlertId, or cooldown disabled
  if (isTest || !alert.sourceAlertId || cooldown === 0) {
    console.log('Dedup skipped:', { isTest, sourceAlertId: alert.sourceAlertId, cooldown });
    return { ...state, deduplicated: false };
  }

  const dedupPK = `DEDUP#${alert.teamName}#${alert.alertSource}#${alert.sourceAlertId}`;

  try {
    const result = await ddbClient.send(
      new GetCommand({
        TableName: CALL_LOGS_TABLE_NAME,
        Key: { PK: dedupPK, SK: 'ACTIVE' },
      }),
    );

    if (result.Item) {
      const now = Math.floor(Date.now() / 1000);
      const expiresAt = result.Item.expiresAt as number;
      const status = result.Item.callLogStatus as string;

      if (expiresAt > now && (status === 'in-progress' || status === 'acknowledged')) {
        console.log('Deduplicated alert:', { dedupPK, expiresAt, status });
        return { ...state, deduplicated: true };
      }
    }

    console.log('No active dedup record found, allowing alert:', dedupPK);
    return { ...state, deduplicated: false };
  } catch (err) {
    // Fail-open: if DynamoDB read fails, allow the alert through
    console.warn('Dedup check failed (fail-open), allowing alert:', err);
    return { ...state, deduplicated: false };
  }
};
