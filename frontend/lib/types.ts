export interface TeamMember {
  engineerId: string;
  engineerName: string;
}

export interface Team {
  id: string;
  name: string;
  description: string;
  memberCount: number;
  currentOncall?: string;
  members?: TeamMember[];
  createdAt: string;
  updatedAt: string;
}

export interface Engineer {
  id: string;
  name: string;
  phoneNumber: string;
  email: string;
  active: boolean;
  teams: string[];
  createdAt: string;
}


export interface AlertLog {
  id: string;
  teamName: string;
  alertTitle: string;
  alertSource?: string;
  sourceAlertId?: string;
  monitorId?: string;
  status: 'in-progress' | 'acknowledged' | 'escalated' | 'unresolved' | 'failed';
  callAttempts: CallAttempt[];
  totalAttempts: number;
  maxRetries: number;
  isTest: boolean;
  alertPayload: Record<string, unknown>;
  resolvedAt?: string;
  createdAt: string;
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
  dedupCooldownMinutes: number;
  quietHoursStart: string;
  quietHoursEnd: string;
  connectInstanceId: string;
  contactFlowId: string;
  sourcePhoneNumber: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  nextCursor?: string;
  totalCount?: number;
}

export interface RotationConfig {
  teamName: string;
  rotationOrder: string[];
  handoffDay: number;
  rotationStartDate: string;
  updatedAt: string;
}

export interface Leave {
  id: string;
  engineerId: string;
  engineerName: string;
  startDate: string;
  endDate: string;
  reason: string;
  createdAt: string;
}

export interface ManualOverride {
  teamName: string;
  date: string;
  engineerId: string;
  engineerName: string;
  phoneNumber: string;
  reason: string;
  createdAt: string;
}

export interface ComputedScheduleEntry {
  date: string;
  teamName: string;
  engineerId: string;
  engineerName: string;
  phoneNumber: string;
  source: "rotation" | "override" | "skip";
  originalEngineerId?: string;
}
