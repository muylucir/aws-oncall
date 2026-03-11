// ─── Alert Source Types ──────────────────────────────────────────
export type AlertSource = 'datadog' | 'cloudwatch' | 'grafana' | 'webhook' | 'test' | string;

export interface NormalizedAlert {
  alertSource: AlertSource;
  sourceAlertId: string;
  alertName: string;
  alertStatus: string;
  teamName: string;
  tags: Record<string, string>;
  rawEvent: unknown;
}

// ─── Workflow Types ─────────────────────────────────────────────
export interface CallAttempt {
  engineerName: string;
  phoneNumber: string;
  attempt: number;
  status: 'initiated' | 'connected' | 'acknowledged' | 'no-answer' | 'failed' | 'busy';
  connectContactId: string;
  calledAt: string;
  duration: number;
}

export interface SystemSettings {
  maxRetryCount: number;
  retryDelaySeconds: number;
  escalationThreshold: number;
  dedupCooldownMinutes: number;
}

export interface OncallEngineer {
  engineerName: string;
  phoneNumber: string;
  email: string;
  teamName: string;
}

export interface WorkflowState {
  alert: NormalizedAlert;
  isTest?: boolean;
  settings?: SystemSettings;
  deduplicated?: boolean;
  callLog?: { pk: string; sk: string };
  engineer?: OncallEngineer | null;
  retryState?: { retryCount: number };
  callResult?: { acknowledged: boolean; contactId?: string };
}
