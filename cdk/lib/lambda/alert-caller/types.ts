export interface DatadogEvent {
  detail: {
    alert_type: string;
    event_type?: string;
    meta: {
      monitor: { id: number; name: string; type?: string; message?: string };
      transition: { trans_name: string; trans_type: string };
      states: { source_state: string; dest_state: string };
    };
    priority?: string;
    source_type_name?: string;
    tags: string[];
  };
}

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
}

export interface OncallEngineer {
  engineerName: string;
  phoneNumber: string;
  email: string;
  teamName: string;
}
