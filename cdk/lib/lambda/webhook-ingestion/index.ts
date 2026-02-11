import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';

const ebClient = new EventBridgeClient({});
const EVENT_BUS_NAME = process.env.EVENT_BUS_NAME!;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET;

interface FunctionUrlEvent {
  requestContext: { http: { method: string } };
  queryStringParameters?: Record<string, string>;
  headers: Record<string, string>;
  body?: string;
  isBase64Encoded?: boolean;
}

export const handler = async (event: FunctionUrlEvent) => {
  if (event.requestContext.http.method !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  if (WEBHOOK_SECRET) {
    const auth = event.headers['authorization'] ?? event.headers['Authorization'] ?? '';
    if (auth !== `Bearer ${WEBHOOK_SECRET}`) {
      return { statusCode: 401, body: 'Unauthorized' };
    }
  }

  const source = event.queryStringParameters?.source ?? 'webhook';
  const sourceMap: Record<string, string> = {
    grafana: 'oncall.grafana',
    webhook: 'oncall.webhook',
  };
  const ebSource = sourceMap[source] ?? 'oncall.webhook';

  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body ?? '', 'base64').toString()
    : event.body ?? '{}';
  const body = JSON.parse(rawBody);

  await ebClient.send(new PutEventsCommand({
    Entries: [{
      EventBusName: EVENT_BUS_NAME,
      Source: ebSource,
      DetailType: `${source} Alert`,
      Detail: JSON.stringify(body),
    }],
  }));

  return { statusCode: 200, body: JSON.stringify({ message: 'Event accepted', source: ebSource }) };
};
