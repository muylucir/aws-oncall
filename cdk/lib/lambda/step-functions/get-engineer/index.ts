import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { WorkflowState } from '../shared/types';

const ddbClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const ONCALL_TABLE_NAME = process.env.ONCALL_TABLE_NAME!;

export const handler = async (state: WorkflowState): Promise<WorkflowState> => {
  const teamName = state.alert.teamName;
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
      return { ...state, engineer: null };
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
        ...state,
        engineer: {
          engineerName: overrideResult.Item.engineerName,
          phoneNumber: overrideResult.Item.phoneNumber,
          email: overrideResult.Item.email ?? '',
          teamName,
        },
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
      return { ...state, engineer: null };
    }

    return {
      ...state,
      engineer: {
        engineerName: engResult.Item.name,
        phoneNumber: engResult.Item.phoneNumber,
        email: engResult.Item.email ?? '',
        teamName,
      },
    };
  } catch (err) {
    console.error('Failed to compute oncall engineer:', err);
    return { ...state, engineer: null };
  }
};
