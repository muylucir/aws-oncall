import { z } from "zod";

export const teamSchema = z.object({
  name: z
    .string()
    .min(2, "팀 이름은 최소 2자 이상이어야 합니다")
    .max(50, "팀 이름은 50자를 초과할 수 없습니다"),
  description: z
    .string()
    .min(1, "설명을 입력해주세요")
    .max(200, "설명은 200자를 초과할 수 없습니다"),
});

export const engineerSchema = z.object({
  name: z
    .string()
    .min(2, "이름은 최소 2자 이상이어야 합니다")
    .max(50, "이름은 50자를 초과할 수 없습니다"),
  phoneNumber: z
    .string()
    .regex(/^\+[1-9]\d{1,14}$/, "E.164 형식의 전화번호를 입력해주세요 (예: +821012345678)"),
  email: z
    .string()
    .email("올바른 이메일 주소를 입력해주세요"),
  teams: z.array(z.string()).optional(),
});

export const scheduleSchema = z.object({
  teamName: z
    .string()
    .min(1, "팀을 선택해주세요"),
  engineerId: z
    .string()
    .min(1, "엔지니어를 선택해주세요"),
  startDate: z
    .string()
    .min(1, "시작일을 선택해주세요"),
  endDate: z
    .string()
    .min(1, "종료일을 선택해주세요"),
});

export const settingsSchema = z.object({
  maxRetryCount: z
    .number()
    .min(1, "최소 1회 이상이어야 합니다")
    .max(10, "최대 10회까지 설정 가능합니다"),
  retryDelaySeconds: z
    .number()
    .min(10, "최소 10초 이상이어야 합니다")
    .max(300, "최대 300초까지 설정 가능합니다"),
  escalationThreshold: z
    .number()
    .min(1, "최소 1회 이상이어야 합니다")
    .max(10, "최대 10회까지 설정 가능합니다"),
  dedupCooldownMinutes: z
    .number()
    .min(0, "0 이상이어야 합니다 (0이면 비활성화)")
    .max(1440, "최대 1440분(24시간)까지 설정 가능합니다"),
  quietHoursStart: z.string().optional(),
  quietHoursEnd: z.string().optional(),
});

export const testCallSchema = z.object({
  teamName: z
    .string()
    .min(1, "팀을 선택해주세요"),
  mockPayload: z
    .string()
    .min(1, "페이로드를 입력해주세요"),
});

export const rotationConfigSchema = z.object({
  rotationOrder: z.array(z.string()).min(1, "최소 1명의 엔지니어가 필요합니다"),
  handoffDay: z.number().min(0).max(6),
  rotationStartDate: z.string().min(1, "시작 기준일을 선택해주세요"),
});

export const leaveSchema = z.object({
  engineerId: z.string().min(1, "엔지니어를 선택해주세요"),
  startDate: z.string().min(1, "시작일을 선택해주세요"),
  endDate: z.string().min(1, "종료일을 선택해주세요"),
  reason: z.string().max(200, "사유는 200자를 초과할 수 없습니다").optional(),
});

export const overrideSchema = z.object({
  teamName: z.string().min(1, "팀을 선택해주세요"),
  date: z.string().min(1, "날짜를 선택해주세요"),
  engineerId: z.string().min(1, "엔지니어를 선택해주세요"),
  reason: z.string().max(200, "사유는 200자를 초과할 수 없습니다").optional(),
});

export type TeamFormValues = z.infer<typeof teamSchema>;
export type EngineerFormValues = z.infer<typeof engineerSchema>;
export type ScheduleFormValues = z.infer<typeof scheduleSchema>;
export type SettingsFormValues = z.infer<typeof settingsSchema>;
export type TestCallFormValues = z.infer<typeof testCallSchema>;
export type RotationConfigFormValues = z.infer<typeof rotationConfigSchema>;
export type LeaveFormValues = z.infer<typeof leaveSchema>;
export type OverrideFormValues = z.infer<typeof overrideSchema>;
