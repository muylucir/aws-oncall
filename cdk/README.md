# CDK 인프라

AWS OnCall 시스템의 인프라를 정의하는 AWS CDK (TypeScript) 프로젝트입니다.

## 스택 구성

### OncallConnectStack (`connect-stack.ts`)

Amazon Connect 인스턴스와 관리자 사용자를 생성합니다.

- **Connect 인스턴스**: 아웃바운드 전용 (`oncall-<ACCOUNT>-<REGION>`)
- **관리자 사용자**: Custom Resource Lambda로 생성 (비밀번호 제공 시에만)
  - `connect-admin-user/index.ts` — Node.js 22, Connect `CreateUser` API 호출

**출력값:**
- `ConnectInstanceId` (exported: `OncallConnectInstanceId`)
- `ConnectInstanceArn` (exported: `OncallConnectInstanceArn`)
- `ConnectLoginUrl`
- `ConnectAdminUsername` (비밀번호 제공 시에만)

### OncallAlertingStack (`alerting-stack.ts`)

알림 수신부터 전화 발신까지의 전체 워크플로우 인프라를 생성합니다.

**DynamoDB 테이블:**
- `oncall-schedule` — 팀, 엔지니어, 로테이션, 오버라이드, 휴가, 시스템 설정 (Single-Table Design, GSI1, PITR, RETAIN)
- `oncall-call-logs` — 콜 로그 + 중복 제거 센티널 (GSI1, GSI2, TTL)

**Step Functions 워크플로우 (`oncall-alert-workflow`):**
1. `ParseEvent` — Bedrock Claude Haiku로 알림 이벤트 LLM 파싱
2. `GetSystemSettings` — DynamoDB에서 시스템 설정 조회
3. `CheckDedup` — 중복 알림 확인 (센티널 기반, fail-open)
4. `IsDeduplicated?` — 중복이면 `DedupEnd` (Succeed), 아니면 계속
5. `CreateCallLog` — 콜 로그 + 중복 센티널 생성
6. `GetOncallEngineer` — 로테이션/오버라이드/휴가 기반 온콜 담당자 결정
7. `EngineerFound?` — 없으면 `UpdateStatusNoEngineer` → `NoEngineerEnd`
8. `InitRetryCounter` → `CallEngineer` (`WAIT_FOR_TASK_TOKEN`, heartbeat 90초)
9. `CallAcknowledged?` — 확인됨: `UpdateStatusAcknowledged` → `CallAcknowledgedEnd`
10. 미확인: `IncrementRetry` → `RetriesLeft?` → 재시도 또는 `UpdateStatusFailed` → `RetriesExhaustedEnd`
11. Heartbeat timeout / Lambda 오류 시 `CallNotAcknowledged` (Pass) → `CallAcknowledged?`

State Machine 설정: STANDARD, 타임아웃 10분, X-Ray 추적, 로그 ALL (1개월 보관)

**Amazon Connect Contact Flow (`oncall-outbound-alert`):**
- CDK가 inline으로 Contact Flow를 직접 생성 (Lambda 연동 포함)
- 한국어 Neural TTS (Seoyeon 음성)로 알림 안내
- DTMF 입력: 1번(확인), 2번(에스컬레이션), 미응답 시 1회 재안내
- 각 결과별 `call-response` Lambda 호출 (`acknowledged`, `escalated`, `no_response`)
- `contact-flows/outbound-alert-flow.json`은 수동 Import이 필요한 경우를 위한 참조 파일

**이벤트 수신 (조건부 생성):**
- Datadog Partner EventBridge Bus + Rule (`datadogEventBusName` 설정 시)
  - 패턴: `alert_type: error`, `meta.transition.trans_type: alert`, `meta.states.dest_state: Alert`
- CloudWatch Alarm State Change Rule (`enableCloudWatch=true` 시)
  - 패턴: `source: aws.cloudwatch`, `state.value: ALARM`
- API Gateway REST API + Custom EventBridge Bus (`enableWebhook=true` 시)
  - API Key 인증, Rate limiting (5 req/sec, burst 10), 일일 쿼터 10,000건
  - `oncall-alert-bus`에 `oncall.grafana`, `oncall.webhook` 소스별 규칙

**기타:**
- SQS 큐 (`oncall-alert-queue`, visibility 120초) + DLQ (`oncall-alert-dlq`, 14일 보관, maxReceiveCount 3)
- EventBridge Pipe (`oncall-alert-pipe`, SQS → Step Functions, batch size 1, FIRE_AND_FORGET)
- `alert-caller` Lambda (테스트 콜 트리거 → Step Functions StartExecution)
- DLQ CloudWatch Alarm (`oncall-dlq-messages-alarm`, 메시지 >= 1건 시 경보)
- 시스템 설정 Seed (Custom Resource → DynamoDB `updateItem` with `if_not_exists`)

**출력값:**
- `ContactFlowId` — CDK가 생성한 Contact Flow ID
- `WebhookIngestionUrl` — Webhook 엔드포인트 (`enableWebhook=true` 시)
- `WebhookApiKeyId` — API Key ID (`enableWebhook=true` 시)

## Lambda 함수

| 함수명 | 경로 | 런타임 | 타임아웃 | 메모리 | 용도 |
|---|---|---|---|---|---|
| `oncall-parse-event` | `lambda/step-functions/parse-event/` | Node.js 20 | 30초 | 256MB | Bedrock Converse API로 알림 파싱 |
| `oncall-get-settings` | `lambda/step-functions/get-settings/` | Node.js 20 | 10초 | 128MB | 시스템 설정 조회 |
| `oncall-check-dedup` | `lambda/step-functions/check-dedup/` | Node.js 20 | 10초 | 128MB | 중복 알림 확인 |
| `oncall-create-call-log` | `lambda/step-functions/create-call-log/` | Node.js 20 | 10초 | 128MB | 콜 로그 + 센티널 생성 |
| `oncall-get-engineer` | `lambda/step-functions/get-engineer/` | Node.js 20 | 10초 | 128MB | 온콜 담당자 결정 |
| `oncall-call-engineer` | `lambda/step-functions/call-engineer/` | Node.js 20 | 60초 | 256MB | Connect 전화 발신 (WAIT_FOR_TASK_TOKEN) |
| `oncall-call-response` | `lambda/step-functions/call-response/` | Node.js 20 | 10초 | 128MB | Contact Flow 콜백 → SendTaskSuccess |
| `oncall-update-call-status` | `lambda/step-functions/update-call-status/` | Node.js 20 | 10초 | 128MB | 최종 상태 업데이트 + 센티널 동기화 |
| `oncall-webhook-ingestion` | `lambda/webhook-ingestion/` | Node.js 20 | 10초 | 128MB | Webhook → EventBridge 전달 (조건부) |
| `alert-caller` | `lambda/alert-caller/` | Node.js 20 | 30초 | 128MB | 테스트 콜 → Step Functions 트리거 |

## Lambda 환경 변수

CDK가 배포 시 자동 주입합니다. 수동 설정 불필요합니다.

| 변수 | 설정 대상 Lambda | 값 |
|---|---|---|
| `MODEL_ID` | parse-event | `global.anthropic.claude-haiku-4-5-20251001-v1:0` |
| `ONCALL_TABLE_NAME` | get-settings, get-engineer | `oncall-schedule` |
| `CALL_LOGS_TABLE_NAME` | check-dedup, create-call-log, call-engineer, update-call-status | `oncall-call-logs` |
| `CONNECT_INSTANCE_ID` | call-engineer | CDK context 또는 placeholder |
| `SOURCE_PHONE_NUMBER` | call-engineer | CDK context 또는 placeholder |
| `CONTACT_FLOW_ID` | call-engineer | CDK가 Contact Flow 생성 후 ARN에서 추출하여 자동 주입 |
| `STATE_MACHINE_ARN` | alert-caller | `oncall-alert-workflow` ARN |
| `EVENT_BUS_NAME` | webhook-ingestion | `oncall-alert-bus` (조건부) |

## Seed 시스템 설정

CDK 배포 시 Custom Resource가 DynamoDB에 초기 설정을 주입합니다 (`if_not_exists` 패턴으로 기존 값 보존).

| 필드 | 초기값 | 설명 |
|---|---|---|
| `maxRetryCount` | `3` | 최대 전화 재시도 횟수 |
| `retryDelaySeconds` | `60` | 재시도 간격 (초) |
| `escalationThreshold` | `2` | 에스컬레이션 기준 (회) |
| `dedupCooldownMinutes` | `15` | 중복 제거 쿨다운 (분, 0이면 비활성화) |
| `quietHoursStart` | `22:00` | 야간 시간 시작 |
| `quietHoursEnd` | `08:00` | 야간 시간 종료 |
| `connectInstanceId` | CDK context | 재배포 시 항상 업데이트됨 |
| `contactFlowId` | CDK에서 추출 | 재배포 시 항상 업데이트됨 |
| `sourcePhoneNumber` | CDK context | 재배포 시 항상 업데이트됨 |

## 명령어

```bash
# TypeScript 컴파일
npm run build

# 변경 감시 모드
npm run watch

# 테스트 실행
npm run test

# CloudFormation 템플릿 출력
npx cdk synth

# 배포된 스택과 차이 비교
npx cdk diff

# 스택 배포
npx cdk deploy OncallConnectStack \
  -c connectAdminUsername=admin \
  -c connectAdminPassword='YourPassword123!'

npx cdk deploy OncallAlertingStack \
  -c connectInstanceId=<ID> \
  -c sourcePhoneNumber=<PHONE>
```

## CDK Context 파라미터

| 파라미터 | 대상 스택 | 기본값 | 설명 |
|---|---|---|---|
| `connectAdminUsername` | ConnectStack | `admin` | Connect 관리자 ID |
| `connectAdminPassword` | ConnectStack | *(필수)* | Connect 관리자 비밀번호 (대소문자/숫자/특수문자 포함 8자 이상) |
| `connectAdminFirstName` | ConnectStack | `Admin` | 관리자 이름 |
| `connectAdminLastName` | ConnectStack | `User` | 관리자 성 |
| `connectInstanceId` | AlertingStack | *(placeholder)* | Connect 인스턴스 ID |
| `sourcePhoneNumber` | AlertingStack | *(placeholder)* | 발신 전화번호 (E.164) |
| `datadogEventBusName` | AlertingStack | *(미설정)* | Datadog Partner Bus 이름 |
| `enableCloudWatch` | AlertingStack | `false` | CloudWatch 알람 연동 |
| `enableWebhook` | AlertingStack | `false` | Webhook API 엔드포인트 생성 |

## 주요 의존성

| 패키지 | 버전 | 용도 |
|---|---|---|
| `aws-cdk-lib` | 2.215.0 | CDK 코어 라이브러리 |
| `aws-cdk` (CLI) | 2.1033.0 | CDK CLI |
| `typescript` | ~5.9.3 | TypeScript 컴파일러 |
| `esbuild` | ^0.27.3 | Lambda 번들링 |
| `@aws-sdk/client-bedrock-runtime` | ^3.987.0 | Bedrock Converse API 호출 |
| `@aws-sdk/client-connect` | ^3.986.0 | Connect StartOutboundVoiceContact |
| `@aws-sdk/client-sfn` | ^3.986.0 | Step Functions SendTaskSuccess |
| `@aws-sdk/client-dynamodb` + `@aws-sdk/lib-dynamodb` | ^3.986.0 | DynamoDB 접근 |
| `@aws-sdk/client-eventbridge` | ^3.987.0 | EventBridge PutEvents |
| `ulid` | ^3.0.2 | 정렬 가능한 고유 ID 생성 |
