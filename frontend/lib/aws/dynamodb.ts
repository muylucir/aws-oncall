import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

const REGION = process.env.AWS_REGION || "ap-northeast-2";
const TABLE_NAME = process.env.DYNAMODB_TABLE_NAME || "aws-oncall";
const CALL_LOGS_TABLE_NAME = process.env.CALL_LOGS_TABLE_NAME || "oncall-call-logs";
const USE_MOCK = process.env.USE_MOCK === "true";

let client: DynamoDBDocumentClient | null = null;

export function getDynamoDBClient(): DynamoDBDocumentClient {
  if (!client) {
    if (USE_MOCK) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { createMockDynamoDBClient } = require("@/lib/mock/mock-dynamo-client");
      client = createMockDynamoDBClient() as unknown as DynamoDBDocumentClient;
    } else {
      const ddbClient = new DynamoDBClient({ region: REGION });
      client = DynamoDBDocumentClient.from(ddbClient, {
        marshallOptions: {
          removeUndefinedValues: true,
        },
      });
    }
  }
  return client;
}

export function getTableName(): string {
  return TABLE_NAME;
}

export function getCallLogsTableName(): string {
  return CALL_LOGS_TABLE_NAME;
}
