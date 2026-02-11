import { BedrockRuntimeClient, ConverseCommand, Tool } from '@aws-sdk/client-bedrock-runtime';
import { NormalizedAlert, WorkflowState } from '../shared/types';

const bedrock = new BedrockRuntimeClient({});
const MODEL_ID = process.env.MODEL_ID ?? 'global.anthropic.claude-haiku-4-5-20251001-v1:0';

const EXTRACT_TOOL: Tool = {
  toolSpec: {
    name: 'extract_alert',
    description: 'Extract normalized alert information from a monitoring event',
    inputSchema: {
      json: {
        type: 'object',
        properties: {
          alertSource: {
            type: 'string',
            description: 'Monitoring tool name: datadog, cloudwatch, grafana, pagerduty, opsgenie, zabbix, prometheus, or other tool name',
          },
          sourceAlertId: {
            type: 'string',
            description: 'Unique alert/monitor/alarm ID from the source system (monitor ID, alarm ARN, rule UID, etc.)',
          },
          alertName: {
            type: 'string',
            description: 'Human-readable alert title or alarm name',
          },
          alertStatus: {
            type: 'string',
            description: 'Current alert state: Alert, ALARM, alerting, critical, warning, etc.',
          },
          teamName: {
            type: 'string',
            description: 'Team name extracted from tags (team:xxx), labels (team=xxx), alarm name prefix ([team-name] ...), or any team indicator. Use "default" if not found',
          },
          tags: {
            type: 'object',
            description: 'Key-value pairs of relevant tags/labels from the event',
            additionalProperties: { type: 'string' },
          },
        },
        required: ['alertSource', 'sourceAlertId', 'alertName', 'alertStatus', 'teamName'],
      },
    },
  },
};

export const handler = async (event: unknown): Promise<WorkflowState> => {
  console.log('ParseEvent input:', JSON.stringify(event));

  const response = await bedrock.send(new ConverseCommand({
    modelId: MODEL_ID,
    messages: [{
      role: 'user',
      content: [{
        text: `You are an alert event parser. Extract structured alert information from this monitoring event JSON.

Rules:
- alertSource: identify the monitoring tool from the event structure (datadog, cloudwatch, grafana, etc.)
- sourceAlertId: find the unique ID (monitor ID, alarm ARN, rule UID, etc.). Convert numbers to strings.
- alertName: find the human-readable alert title or alarm name
- alertStatus: find the current alert state (Alert, ALARM, alerting, etc.)
- teamName: look for team info in tags (team:xxx), labels (team=xxx), alarm name prefix ([team-name] ...), or any team field. If not found, use "default"
- tags: extract all meaningful key-value metadata. For array-style tags like ["team:platform", "env:prod"], convert to {"team": "platform", "env": "prod"}

Event JSON:
${JSON.stringify(event, null, 2)}`,
      }],
    }],
    toolConfig: {
      tools: [EXTRACT_TOOL],
      toolChoice: { tool: { name: 'extract_alert' } },
    },
  }));

  const toolUseBlock = response.output?.message?.content?.find(
    (block) => 'toolUse' in block,
  );
  const parsed = (toolUseBlock as any)?.toolUse?.input as Record<string, unknown> | undefined;

  if (!parsed?.alertName) {
    throw new Error('LLM failed to extract alert information');
  }

  const alert: NormalizedAlert = {
    alertSource: String(parsed.alertSource ?? 'unknown'),
    sourceAlertId: String(parsed.sourceAlertId ?? ''),
    alertName: String(parsed.alertName),
    alertStatus: String(parsed.alertStatus ?? 'unknown'),
    teamName: String(parsed.teamName ?? 'default'),
    tags: (parsed.tags as Record<string, string>) ?? {},
    rawEvent: event,
  };

  const isTest = typeof event === 'object' && event !== null && 'isTest' in event
    ? Boolean((event as Record<string, unknown>).isTest)
    : false;

  console.log('Parsed alert:', JSON.stringify(alert, null, 2));
  return { alert, isTest };
};
