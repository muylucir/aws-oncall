import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';

const ebClient = new EventBridgeClient({});
const EVENT_BUS_NAME = process.env.EVENT_BUS_NAME!;

const MAX_PAYLOAD_BYTES = 256 * 1024; // 256KB — EventBridge limit

export const handler = async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
  try {
    const rawBody = event.isBase64Encoded
      ? Buffer.from(event.body ?? '', 'base64').toString()
      : event.body ?? '';

    if (!rawBody) {
      return { statusCode: 400, body: JSON.stringify({ message: 'Empty request body' }) };
    }

    if (Buffer.byteLength(rawBody, 'utf-8') > MAX_PAYLOAD_BYTES) {
      return { statusCode: 400, body: JSON.stringify({ message: 'Payload too large (max 256KB)' }) };
    }

    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return { statusCode: 400, body: JSON.stringify({ message: 'Invalid JSON' }) };
    }

    const source = event.queryStringParameters?.source ?? 'webhook';
    const sourceMap: Record<string, string> = {
      grafana: 'oncall.grafana',
      webhook: 'oncall.webhook',
    };
    const ebSource = sourceMap[source] ?? 'oncall.webhook';

    await ebClient.send(new PutEventsCommand({
      Entries: [{
        EventBusName: EVENT_BUS_NAME,
        Source: ebSource,
        DetailType: `${source} Alert`,
        Detail: JSON.stringify(body),
      }],
    }));

    return { statusCode: 200, body: JSON.stringify({ message: 'Event accepted', source: ebSource }) };
  } catch (err) {
    console.error('Webhook ingestion error:', err);
    return { statusCode: 500, body: JSON.stringify({ message: 'Internal server error' }) };
  }
};
