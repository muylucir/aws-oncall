import { LambdaClient } from "@aws-sdk/client-lambda";

const REGION = process.env.AWS_REGION || "ap-northeast-2";
const ALERT_FUNCTION_NAME =
  process.env.ALERT_LAMBDA_FUNCTION_NAME || "aws-oncall-alert-handler";

let client: LambdaClient | null = null;

export function getLambdaClient(): LambdaClient {
  if (!client) {
    client = new LambdaClient({ region: REGION });
  }
  return client;
}

export function getAlertFunctionName(): string {
  return ALERT_FUNCTION_NAME;
}
