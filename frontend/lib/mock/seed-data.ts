// Seed data for mock DynamoDB — 3 teams, 6 engineers, rotations, leaves, overrides, call logs, settings

type Item = Record<string, unknown>;

// Engineer IDs (stable ULIDs for cross-reference)
const ENG_MINJUN = "01HQRS0001MINJUN000000001";
const ENG_SOYEON = "01HQRS0002SOYEON000000002";
const ENG_JUNHO = "01HQRS0003JUNHO0000000003";
const ENG_YUNA = "01HQRS0004YUNA00000000004";
const ENG_WOOSEOK = "01HQRS0005WOOSEOK00000005";
const ENG_HAEUN = "01HQRS0006HAEUN0000000006";

function daysFromToday(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().split("T")[0];
}

function isoAgo(hoursAgo: number): string {
  return new Date(Date.now() - hoursAgo * 3600_000).toISOString();
}

export function buildSeedItems(): Item[] {
  const items: Item[] = [];

  // ── Teams ──────────────────────────────────────────────
  items.push({
    PK: "TEAM#플랫폼팀", SK: "METADATA",
    GSI1PK: "TEAMS", GSI1SK: "플랫폼팀",
    name: "플랫폼팀", description: "인프라 및 플랫폼 서비스 관리",
    memberCount: 3, createdAt: isoAgo(720), updatedAt: isoAgo(24),
  });
  items.push({
    PK: "TEAM#결제팀", SK: "METADATA",
    GSI1PK: "TEAMS", GSI1SK: "결제팀",
    name: "결제팀", description: "결제 시스템 운영 및 모니터링",
    memberCount: 2, createdAt: isoAgo(600), updatedAt: isoAgo(48),
  });
  items.push({
    PK: "TEAM#검색팀", SK: "METADATA",
    GSI1PK: "TEAMS", GSI1SK: "검색팀",
    name: "검색팀", description: "검색 엔진 운영",
    memberCount: 2, createdAt: isoAgo(480), updatedAt: isoAgo(72),
  });

  // ── Engineers ──────────────────────────────────────────
  items.push({
    PK: `ENGINEER#${ENG_MINJUN}`, SK: "METADATA",
    GSI1PK: "ENGINEERS", GSI1SK: "김민준",
    engineerId: ENG_MINJUN, name: "김민준",
    phoneNumber: "+821012345678", email: "minjun@example.com",
    active: true, teams: ["플랫폼팀"], createdAt: isoAgo(700),
  });
  items.push({
    PK: `ENGINEER#${ENG_SOYEON}`, SK: "METADATA",
    GSI1PK: "ENGINEERS", GSI1SK: "이소연",
    engineerId: ENG_SOYEON, name: "이소연",
    phoneNumber: "+821023456789", email: "soyeon@example.com",
    active: true, teams: ["플랫폼팀", "결제팀"], createdAt: isoAgo(690),
  });
  items.push({
    PK: `ENGINEER#${ENG_JUNHO}`, SK: "METADATA",
    GSI1PK: "ENGINEERS", GSI1SK: "박준호",
    engineerId: ENG_JUNHO, name: "박준호",
    phoneNumber: "+821034567890", email: "junho@example.com",
    active: true, teams: ["플랫폼팀"], createdAt: isoAgo(680),
  });
  items.push({
    PK: `ENGINEER#${ENG_YUNA}`, SK: "METADATA",
    GSI1PK: "ENGINEERS", GSI1SK: "최유나",
    engineerId: ENG_YUNA, name: "최유나",
    phoneNumber: "+821045678901", email: "yuna@example.com",
    active: true, teams: ["결제팀"], createdAt: isoAgo(670),
  });
  items.push({
    PK: `ENGINEER#${ENG_WOOSEOK}`, SK: "METADATA",
    GSI1PK: "ENGINEERS", GSI1SK: "정우석",
    engineerId: ENG_WOOSEOK, name: "정우석",
    phoneNumber: "+821056789012", email: "wooseok@example.com",
    active: true, teams: ["검색팀"], createdAt: isoAgo(660),
  });
  items.push({
    PK: `ENGINEER#${ENG_HAEUN}`, SK: "METADATA",
    GSI1PK: "ENGINEERS", GSI1SK: "강하은",
    engineerId: ENG_HAEUN, name: "강하은",
    phoneNumber: "+821067890123", email: "haeun@example.com",
    active: false, teams: ["검색팀"], createdAt: isoAgo(650),
  });

  // ── Team Members (bidirectional) ──────────────────────
  // 플랫폼팀: 김민준, 이소연, 박준호
  for (const [engId, engName] of [
    [ENG_MINJUN, "김민준"], [ENG_SOYEON, "이소연"], [ENG_JUNHO, "박준호"],
  ] as const) {
    items.push({
      PK: "TEAM#플랫폼팀", SK: `MEMBER#${engId}`,
      GSI1PK: `ENGINEER#${engId}`, GSI1SK: "TEAM#플랫폼팀",
      engineerId: engId, engineerName: engName,
    });
  }
  // 결제팀: 이소연, 최유나
  for (const [engId, engName] of [
    [ENG_SOYEON, "이소연"], [ENG_YUNA, "최유나"],
  ] as const) {
    items.push({
      PK: "TEAM#결제팀", SK: `MEMBER#${engId}`,
      GSI1PK: `ENGINEER#${engId}`, GSI1SK: "TEAM#결제팀",
      engineerId: engId, engineerName: engName,
    });
  }
  // 검색팀: 정우석, 강하은
  for (const [engId, engName] of [
    [ENG_WOOSEOK, "정우석"], [ENG_HAEUN, "강하은"],
  ] as const) {
    items.push({
      PK: "TEAM#검색팀", SK: `MEMBER#${engId}`,
      GSI1PK: `ENGINEER#${engId}`, GSI1SK: "TEAM#검색팀",
      engineerId: engId, engineerName: engName,
    });
  }

  // ── Rotation Configs ──────────────────────────────────
  items.push({
    PK: "TEAM#플랫폼팀", SK: "ROTATION_CONFIG",
    teamName: "플랫폼팀",
    rotationOrder: [ENG_MINJUN, ENG_SOYEON, ENG_JUNHO],
    handoffDay: 1, // Monday
    rotationStartDate: "2025-01-06",
    updatedAt: isoAgo(24),
  });
  items.push({
    PK: "TEAM#결제팀", SK: "ROTATION_CONFIG",
    teamName: "결제팀",
    rotationOrder: [ENG_SOYEON, ENG_YUNA],
    handoffDay: 1,
    rotationStartDate: "2025-01-06",
    updatedAt: isoAgo(48),
  });
  items.push({
    PK: "TEAM#검색팀", SK: "ROTATION_CONFIG",
    teamName: "검색팀",
    rotationOrder: [ENG_WOOSEOK, ENG_HAEUN],
    handoffDay: 1,
    rotationStartDate: "2025-01-06",
    updatedAt: isoAgo(72),
  });

  // ── Leaves (2건) ──────────────────────────────────────
  const leave1Start = daysFromToday(3);
  const leave1End = daysFromToday(5);
  items.push({
    PK: `ENGINEER#${ENG_MINJUN}`, SK: `LEAVE#${leave1Start}#LEAVE001`,
    GSI1PK: "LEAVES", GSI1SK: leave1Start,
    leaveId: "LEAVE001", engineerId: ENG_MINJUN, engineerName: "김민준",
    startDate: leave1Start, endDate: leave1End,
    reason: "개인 휴가", createdAt: isoAgo(48),
  });
  const leave2Start = daysFromToday(7);
  const leave2End = daysFromToday(9);
  items.push({
    PK: `ENGINEER#${ENG_WOOSEOK}`, SK: `LEAVE#${leave2Start}#LEAVE002`,
    GSI1PK: "LEAVES", GSI1SK: leave2Start,
    leaveId: "LEAVE002", engineerId: ENG_WOOSEOK, engineerName: "정우석",
    startDate: leave2Start, endDate: leave2End,
    reason: "병가", createdAt: isoAgo(24),
  });

  // ── Manual Override (1건) ─────────────────────────────
  const overrideDate = daysFromToday(1);
  items.push({
    PK: "TEAM#플랫폼팀", SK: `OVERRIDE#${overrideDate}`,
    teamName: "플랫폼팀", date: overrideDate,
    engineerId: ENG_JUNHO, engineerName: "박준호",
    phoneNumber: "+821034567890",
    reason: "긴급 교대 요청", createdAt: isoAgo(12),
  });

  // ── Call Logs (4건) ───────────────────────────────────
  items.push({
    PK: "ALERT#ALERT001", SK: "METADATA",
    GSI1PK: "ALERTS", GSI1SK: isoAgo(2),
    alertId: "ALERT001", teamName: "플랫폼팀",
    alertTitle: "CPU 사용률 90% 초과", monitorId: "MON-CPU-001",
    alertSource: "datadog", sourceAlertId: "MON-CPU-001",
    status: "acknowledged",
    callAttempts: [{
      engineerName: "김민준", phoneNumber: "+821012345678",
      attempt: 1, status: "acknowledged", connectContactId: "CTX-001",
      calledAt: isoAgo(2), duration: 45,
    }],
    totalAttempts: 1, maxRetries: 3, isTest: false,
    alertPayload: { metric: "CPUUtilization", threshold: 90, value: 93.5 },
    resolvedAt: isoAgo(1.5), createdAt: isoAgo(2),
  });
  items.push({
    PK: "ALERT#ALERT002", SK: "METADATA",
    GSI1PK: "ALERTS", GSI1SK: isoAgo(5),
    alertId: "ALERT002", teamName: "결제팀",
    alertTitle: "결제 실패율 급증", monitorId: "MON-PAY-001",
    alertSource: "cloudwatch", sourceAlertId: "MON-PAY-001",
    status: "acknowledged",
    callAttempts: [
      {
        engineerName: "이소연", phoneNumber: "+821023456789",
        attempt: 1, status: "no-answer", connectContactId: "CTX-002",
        calledAt: isoAgo(5), duration: 0,
      },
      {
        engineerName: "최유나", phoneNumber: "+821045678901",
        attempt: 2, status: "acknowledged", connectContactId: "CTX-003",
        calledAt: isoAgo(4.8), duration: 30,
      },
    ],
    totalAttempts: 2, maxRetries: 3, isTest: false,
    alertPayload: { metric: "PaymentFailureRate", threshold: 5, value: 12.3 },
    resolvedAt: isoAgo(4), createdAt: isoAgo(5),
  });
  items.push({
    PK: "ALERT#ALERT003", SK: "METADATA",
    GSI1PK: "ALERTS", GSI1SK: isoAgo(10),
    alertId: "ALERT003", teamName: "검색팀",
    alertTitle: "검색 응답 지연 3초 초과", monitorId: "MON-SEARCH-001",
    alertSource: "grafana", sourceAlertId: "MON-SEARCH-001",
    status: "escalated",
    callAttempts: [
      {
        engineerName: "정우석", phoneNumber: "+821056789012",
        attempt: 1, status: "no-answer", connectContactId: "CTX-004",
        calledAt: isoAgo(10), duration: 0,
      },
      {
        engineerName: "강하은", phoneNumber: "+821067890123",
        attempt: 2, status: "no-answer", connectContactId: "CTX-005",
        calledAt: isoAgo(9.8), duration: 0,
      },
      {
        engineerName: "정우석", phoneNumber: "+821056789012",
        attempt: 3, status: "no-answer", connectContactId: "CTX-006",
        calledAt: isoAgo(9.6), duration: 0,
      },
    ],
    totalAttempts: 3, maxRetries: 3, isTest: false,
    alertPayload: { metric: "SearchLatencyP99", threshold: 3000, value: 4500 },
    createdAt: isoAgo(10),
  });
  items.push({
    PK: "ALERT#ALERT004", SK: "METADATA",
    GSI1PK: "ALERTS", GSI1SK: isoAgo(1),
    alertId: "ALERT004", teamName: "플랫폼팀",
    alertTitle: "테스트 알림", monitorId: "TEST",
    alertSource: "datadog", sourceAlertId: "TEST",
    status: "acknowledged",
    callAttempts: [{
      engineerName: "김민준", phoneNumber: "+821012345678",
      attempt: 1, status: "acknowledged", connectContactId: "CTX-007",
      calledAt: isoAgo(1), duration: 10,
    }],
    totalAttempts: 1, maxRetries: 3, isTest: true,
    alertPayload: { test: true },
    resolvedAt: isoAgo(0.9), createdAt: isoAgo(1),
  });

  // ── System Settings ───────────────────────────────────
  items.push({
    PK: "CONFIG", SK: "SYSTEM_SETTINGS",
    maxRetryCount: 3, retryDelaySeconds: 60,
    escalationThreshold: 2,
    quietHoursStart: "22:00", quietHoursEnd: "08:00",
    connectInstanceId: "e52433c1-901e-45bd-ba28-50f096a28c2c",
    contactFlowId: "73bc834b-cfb3-4bee-99f5-1cf9e3e1f992",
    sourcePhoneNumber: "+16468254931",
    updatedAt: isoAgo(168),
  });

  return items;
}
