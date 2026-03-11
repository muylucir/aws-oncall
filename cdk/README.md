# CDK 인프라

AWS OnCall 시스템의 인프라를 정의하는 AWS CDK (TypeScript) 프로젝트입니다.

## 스택 구성

### OncallConnectStack (`connect-stack.ts`)

Amazon Connect 인스턴스와 관리자 사용자를 생성합니다.

- **Connect 인스턴스**: 아웃바운드 전용 (`oncall-<ACCOUNT>-<REGION>`)
- **관리자 사용자**: Custom Resource Lambda로 생성 (비밀번호 제공 시에만)

### OncallAlertingStack (`alerting-stack.ts`)

알림 수신부터 전화 발신까지의 전체 워크플로우 인프라를 생성합니다.

**DynamoDB 테이블:**
- `oncall-schedule` — 팀, 엔지니어, 로테이션, 오버라이드, 휴가, 시스템 설정 (Single-Table Design, GSI1)
- `oncall-call-logs` — 콜 로그 + 중복 제거 센티널 (GSI1, GSI2, TTL)

**Step Functions 워크플로우 (`oncall-alert-workflow`):**
1. `oncall-parse-event` — Bedrock Claude Haiku로 알림 이벤트 LLM 파싱
2. `oncall-get-settings` — DynamoDB에서 시스템 설정 조회
3. `oncall-check-dedup` — 중복 알림 확인 (센티널 기반, fail-open)
4. `oncall-create-call-log` — 콜 로그 + 중복 센티널 생성
5. `oncall-get-engineer` — 로테이션/오버라이드/휴가 기반 온콜 담당자 결정
6. `oncall-call-engineer` — Amazon Connect 아웃바운드 전화 발신 (`WAIT_FOR_TASK_TOKEN`)
7. `oncall-call-response` — Connect Contact Flow 콜백으로 `SendTaskSuccess` 호출
8. `oncall-update-call-status` — 콜 로그 최종 상태 업데이트 + 중복 센티널 동기화

**Amazon Connect Contact Flow:**
- CDK가 `oncall-outbound-alert` Contact Flow를 직접 생성 (Lambda 연동 포함)
- 한국어 Neural TTS (Seoyeon 음성)로 알림 안내
- DTMF 입력: 1번(확인), 2번(에스컬레이션), 미응답 시 1회 재안내 후 `call-response` Lambda 호출

**이벤트 수신 (조건부 생성):**
- Datadog Partner EventBridge Bus + Rule (`datadogEventBusName` 설정 시)
- CloudWatch Alarm State Change Rule (`enableCloudWatch=true` 시)
- API Gateway REST API + Custom EventBridge Bus (`enableWebhook=true` 시)
  - API Key 인증, Rate limiting (5 req/sec, burst 10), 일일 쿼터 10,000건

**기타:**
- SQS 큐 (`oncall-alert-queue`) + DLQ (`oncall-alert-dlq`, 14일 보관)
- EventBridge Pipe (SQS → Step Functions, batch size 1)
- `alert-caller` Lambda (테스트 콜 트리거)
- DLQ CloudWatch Alarm (메시지 1건 이상 시 경보)
- 시스템 설정 초기값 Seed (Custom Resource로 DynamoDB에 기본 설정 주입)

## Lambda 함수

| 함수명 | 경로 | 용도 |
|---|---|---|
| `oncall-parse-event` | `lambda/step-functions/parse-event/` | Bedrock Converse API로 알림 파싱 |
| `oncall-get-settings` | `lambda/step-functions/get-settings/` | 시스템 설정 조회 |
| `oncall-check-dedup` | `lambda/step-functions/check-dedup/` | 중복 알림 확인 |
| `oncall-create-call-log` | `lambda/step-functions/create-call-log/` | 콜 로그 + 센티널 생성 |
| `oncall-get-engineer` | `lambda/step-functions/get-engineer/` | 온콜 담당자 결정 |
| `oncall-call-engineer` | `lambda/step-functions/call-engineer/` | Connect 전화 발신 |
| `oncall-call-response` | `lambda/step-functions/call-response/` | Contact Flow 콜백 처리 |
| `oncall-update-call-status` | `lambda/step-functions/update-call-status/` | 최종 상태 업데이트 |
| `oncall-webhook-ingestion` | `lambda/webhook-ingestion/` | Webhook → EventBridge 전달 |
| `alert-caller` | `lambda/alert-caller/` | 테스트 콜 트리거 |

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
npx cdk deploy OncallConnectStack
npx cdk deploy OncallAlertingStack -c connectInstanceId=<ID> -c sourcePhoneNumber=<PHONE>
```

## CDK Context 파라미터

| 파라미터 | 대상 스택 | 기본값 | 설명 |
|---|---|---|---|
| `connectAdminUsername` | ConnectStack | `admin` | Connect 관리자 ID |
| `connectAdminPassword` | ConnectStack | *(필수)* | Connect 관리자 비밀번호 |
| `connectAdminFirstName` | ConnectStack | `Admin` | 관리자 이름 |
| `connectAdminLastName` | ConnectStack | `User` | 관리자 성 |
| `connectInstanceId` | AlertingStack | *(placeholder)* | Connect 인스턴스 ID |
| `sourcePhoneNumber` | AlertingStack | *(placeholder)* | 발신 전화번호 (E.164) |
| `datadogEventBusName` | AlertingStack | *(미설정)* | Datadog Partner Bus 이름 |
| `enableCloudWatch` | AlertingStack | `false` | CloudWatch 알람 연동 |
| `enableWebhook` | AlertingStack | `false` | Webhook API 엔드포인트 생성 |

## 주요 의존성

- `aws-cdk-lib` 2.215.0
- `@aws-sdk/client-bedrock-runtime` — Bedrock Converse API 호출
- `@aws-sdk/client-connect` — Connect StartOutboundVoiceContact
- `@aws-sdk/client-sfn` — Step Functions SendTaskSuccess
- `@aws-sdk/client-dynamodb` + `@aws-sdk/lib-dynamodb` — DynamoDB 접근
- `@aws-sdk/client-eventbridge` — EventBridge PutEvents
- `ulid` — 정렬 가능한 고유 ID 생성
