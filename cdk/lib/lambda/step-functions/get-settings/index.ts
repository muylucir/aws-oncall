import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb';
import { SystemSettings, WorkflowState } from '../shared/types';

const ddbClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const ONCALL_TABLE_NAME = process.env.ONCALL_TABLE_NAME!;

const DEFAULT_SETTINGS: SystemSettings = {
  maxRetryCount: 3,
  retryDelaySeconds: 30,
  escalationThreshold: 3,
  dedupCooldownMinutes: 15,
};

export const handler = async (state: WorkflowState): Promise<WorkflowState> => {
  console.log('GetSettings for team:', state.alert.teamName);

  let settings: SystemSettings;
  try {
    const result = await ddbClient.send(
      new GetCommand({
        TableName: ONCALL_TABLE_NAME,
        Key: { PK: 'CONFIG', SK: 'SYSTEM_SETTINGS' },
      }),
    );
    if (result.Item) {
      settings = {
        maxRetryCount: result.Item.maxRetryCount ?? DEFAULT_SETTINGS.maxRetryCount,
        retryDelaySeconds: result.Item.retryDelaySeconds ?? DEFAULT_SETTINGS.retryDelaySeconds,
        escalationThreshold: result.Item.escalationThreshold ?? DEFAULT_SETTINGS.escalationThreshold,
        dedupCooldownMinutes: result.Item.dedupCooldownMinutes ?? DEFAULT_SETTINGS.dedupCooldownMinutes,
      };
    } else {
      settings = DEFAULT_SETTINGS;
    }
  } catch (err) {
    console.warn('Failed to fetch system settings, using defaults:', err);
    settings = DEFAULT_SETTINGS;
  }

  return { ...state, settings };
};
