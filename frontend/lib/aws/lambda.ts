import { LambdaClient } from "@aws-sdk/client-lambda";

const REGION = process.env.AWS_REGION || "ap-northeast-2";
const ALERT_FUNCTION_NAME =
  process.env.ALERT_LAMBDA_FUNCTION_NAME || "aws-oncall-alert-handler";
const USE_MOCK = process.env.USE_MOCK === "true";

let client: LambdaClient | null = null;

export function getLambdaClient(): LambdaClient {
  if (!client) {
    if (USE_MOCK) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { createMockLambdaClient } = require("@/lib/mock/mock-lambda-client");
      client = createMockLambdaClient() as unknown as LambdaClient;
    } else {
      client = new LambdaClient({ region: REGION });
    }
  }
  return client;
}

export function getAlertFunctionName(): string {
  return ALERT_FUNCTION_NAME;
}
