# AWS OnCall - 온콜 알림 관리 시스템

다양한 모니터링 소스(Datadog, CloudWatch, Grafana, 커스텀 Webhook)에서 알람 발생 시 Amazon Connect를 통해 온콜 담당자에게 자동 전화 발신하고, 웹 대시보드에서 팀/엔지니어/스케줄/휴가/콜 로그를 관리하는 서버리스 시스템입니다.

## 아키텍처

```
알림 소스 (다중 지원)
    │
    ├─ Datadog ──────▶ EventBridge Partner Bus ──┐
    ├─ CloudWatch ───▶ EventBridge Default Bus ──┤
    ├─ Grafana ──────▶ API Gateway + API Key ─────┤── EventBridge Rules
    └─ Custom Webhook ▶ API Gateway + API Key ─────┘       │
                                                          ▼
                              SQS Queue ──▶ EventBridge Pipe ──▶ Step Functions
                                                                      │
                                                    ├─ ParseEvent (LLM 기반 알람 파싱 — Bedrock Claude Haiku)
                                                    ├─ GetSettings (시스템 설정 조회)
                                                    ├─ CheckDedup (알림 중복 제거)
                                                    ├─ CreateCallLog (콜 로그 + 중복 센티널 생성)
                                                    ├─ GetEngineer (온콜 담당자 조회)
                                                    ├─ CallEngineer (Amazon Connect 전화 발신, WAIT_FOR_TASK_TOKEN)
                                                    ├─ CallResponse (Connect Contact Flow 콜백 → SendTaskSuccess)
                                                    ├─ 재시도 루프 (설정된 횟수만큼)
                                                    └─ UpdateCallStatus (최종 상태 업데이트 + 중복 센티널 동기화)

Frontend (Next.js on Amplify)
    │
    ├─ API Routes ──▶ DynamoDB (직접 접근)
    └─ Test Call ──▶ Lambda (alert-caller) ──▶ Step Functions
```

### 지원 알림 소스

| 소스 | 수신 경로 | 활성화 조건 |
|---|---|---|
| **Datadog** | EventBridge Partner Bus | `datadogEventBusName` 파라미터 설정 시 |
| **CloudWatch** | EventBridge Default Bus | `enableCloudWatch=true` |
| **Grafana** | API Gateway REST API (`?source=grafana`) | `enableWebhook=true` |
| **Custom Webhook** | API Gateway REST API (`?source=webhook`) | `enableWebhook=true` |

모든 소스의 이벤트는 ParseEvent Lambda에서 **Bedrock Claude Haiku**가 LLM 기반으로 파싱하여 정규화된 `NormalizedAlert` 형태로 변환됩니다. 새로운 알림 소스를 추가할 때 파서 코드 변경 없이 LLM이 자동으로 처리합니다.

### 사용 서비스

| 서비스 | 용도 |
|---|---|
| **Amazon Connect** | 아웃바운드 음성 통화 (한국어 TTS, Seoyeon 음성) |
| **Amazon Bedrock** | LLM 기반 알림 이벤트 파싱 (Claude Haiku 4.5) |
| **Step Functions** | 알림 워크플로우 오케스트레이션 (WAIT_FOR_TASK_TOKEN 패턴) |
| **Lambda** | 워크플로우 각 단계 처리 (Node.js 20) |
| **DynamoDB** | 팀, 엔지니어, 스케줄, 콜 로그, 설정 저장 (Single-Table Design) |
| **API Gateway** | Webhook REST API (API Key 인증, Rate limiting) |
| **SQS** | 알람 이벤트 큐 (DLQ 포함) |
| **EventBridge** | 다중 소스 이벤트 수신 (Partner Bus, Default Bus, Custom Bus) + Pipe |
| **Amplify Hosting** | Next.js SSR 프론트엔드 호스팅 |

## 프로젝트 구조

```
aws-oncall/
├── cdk/                          # AWS CDK 인프라
│   ├── bin/app.ts                # CDK 앱 진입점 (2개 스택)
│   ├── lib/
│   │   ├── stacks/
│   │   │   ├── connect-stack.ts  # Amazon Connect 인스턴스 + 관리자 사용자
│   │   │   └── alerting-stack.ts # DynamoDB, Lambda, SFN, SQS, EventBridge, API GW, Contact Flow
│   │   ├── lambda/
│   │   │   ├── alert-caller/       # 테스트 콜 트리거 Lambda
│   │   │   ├── connect-admin-user/ # Connect 관리자 생성 Custom Resource
│   │   │   ├── webhook-ingestion/  # Webhook 수신 Lambda (API Gateway 연동)
│   │   │   └── step-functions/     # 워크플로우 Lambda 함수들 (8개)
│   │   │       ├── shared/types.ts   # 공통 타입 (NormalizedAlert, WorkflowState)
│   │   │       ├── parse-event/      # LLM 기반 이벤트 파싱 (Bedrock)
│   │   │       ├── get-settings/     # 시스템 설정 조회
│   │   │       ├── check-dedup/      # 알림 중복 제거 확인
│   │   │       ├── create-call-log/  # 콜 로그 + 중복 센티널 생성
│   │   │       ├── get-engineer/     # 온콜 담당자 결정 (로테이션/오버라이드/휴가)
│   │   │       ├── call-engineer/    # Amazon Connect 전화 발신 (WAIT_FOR_TASK_TOKEN)
│   │   │       ├── call-response/    # Connect Contact Flow 콜백 (SendTaskSuccess)
│   │   │       └── update-call-status/ # 최종 상태 업데이트 + 중복 센티널 동기화
│   │   └── contact-flows/          # Connect Contact Flow JSON (수동 Import용)
│   └── package.json
├── frontend/                     # Next.js 15 프론트엔드
│   ├── app/
│   │   ├── api/                  # API Routes 12개 (DynamoDB 직접 접근)
│   │   └── dashboard/            # 대시보드 페이지 8개
│   ├── components/               # Cloudscape UI 컴포넌트
│   ├── hooks/                    # SWR 데이터 페칭 훅 (7개)
│   └── lib/                      # 타입, 검증 스키마, 유틸리티
├── amplify.yml                   # Amplify 빌드 설정 (.gitignore — 로컬 참조용)
├── amplify-iam-policy.json       # Amplify 서비스 역할 IAM 정책 (.gitignore — 로컬 참조용)
└── package.json                  # npm workspaces 루트
```

## 사전 요구사항

- **Node.js** 20 이상
- **npm** 9 이상
- **AWS CLI** 설정 완료 (`aws configure`)
- **AWS CDK CLI** (`npm install -g aws-cdk`)
- **AWS 계정** (ap-northeast-2 리전)

## 로컬 개발

```bash
# 의존성 설치 (루트에서 실행하면 workspaces 전체 설치)
npm install

# 프론트엔드 개발 서버
cd frontend
npm run dev
# http://localhost:3000

# 로컬에서 DynamoDB 접근하려면 환경변수 설정 (CDK 배포된 리소스명 기준)
export AWS_REGION=ap-northeast-2
export DYNAMODB_TABLE_NAME=oncall-schedule
export CALL_LOGS_TABLE_NAME=oncall-call-logs
export ALERT_LAMBDA_FUNCTION_NAME=alert-caller
```

> 로컬 개발 시 API Routes가 실제 AWS DynamoDB에 접근합니다. AWS 자격 증명이 설정되어 있어야 합니다. `USE_MOCK=true` 설정 시 Mock 데이터로 동작합니다.

## 배포

### 1단계: CDK 인프라 배포

CDK 부트스트랩이 처음이라면 먼저 실행합니다.

```bash
cd cdk
npx cdk bootstrap aws://<ACCOUNT_ID>/ap-northeast-2
```

#### 1-1. Amazon Connect 인스턴스 생성

관리자 아이디/비밀번호를 지정하여 인스턴스를 생성합니다.

```bash
npx cdk deploy OncallConnectStack \
  -c connectAdminUsername=admin \
  -c connectAdminPassword='YourPassword123!'
```

| Context 파라미터 | 기본값 | 설명 |
|---|---|---|
| `connectAdminUsername` | `admin` | Connect 관리자 로그인 ID |
| `connectAdminPassword` | *(필수)* | Connect 관리자 비밀번호 (대소문자/숫자/특수문자 포함 8자 이상) |
| `connectAdminFirstName` | `Admin` | 관리자 이름 |
| `connectAdminLastName` | `User` | 관리자 성 |

배포 완료 후 출력값:

- **ConnectInstanceId** — 이후 AlertingStack 배포에 사용
- **ConnectLoginUrl** — `https://oncall-<ACCOUNT>-<REGION>.my.connect.aws`
- **ConnectAdminUsername** — 로그인 ID

> `connectAdminPassword`를 생략하면 관리자 사용자 생성을 건너뛰고 인스턴스만 생성합니다. 이 경우 콘솔에서 수동으로 사용자를 추가해야 합니다.

#### 1-2. 알림 인프라 배포

Connect 설정값과 알림 소스 옵션을 CDK context로 전달하여 나머지 인프라를 배포합니다. Contact Flow는 CDK가 자동으로 생성하므로 별도의 콘솔 설정이 필요 없습니다.

**기본 배포 (Connect 연동만):**

```bash
npx cdk deploy OncallAlertingStack \
  -c connectInstanceId=<INSTANCE_ID> \
  -c sourcePhoneNumber=<PHONE_NUMBER>
```

> Connect 설정 없이도 배포 가능합니다 (placeholder 값 사용). 이 경우 DynamoDB, SQS, Step Functions 등은 정상 생성되지만, 전화 발신 기능은 동작하지 않습니다. Connect 설정 완료 후 같은 명령어로 재배포하면 됩니다.

**모든 알림 소스 활성화 (Datadog + CloudWatch + Webhook):**

```bash
npx cdk deploy OncallAlertingStack \
  -c connectInstanceId=<INSTANCE_ID> \
  -c sourcePhoneNumber=<PHONE_NUMBER> \
  -c datadogEventBusName=aws.partner/datadog.com/your-event-bus-name \
  -c enableCloudWatch=true \
  -c enableWebhook=true
```

**AlertingStack Context 파라미터:**

| 파라미터 | 기본값 | 설명 |
|---|---|---|
| `connectInstanceId` | *(placeholder)* | Amazon Connect 인스턴스 ID |
| `sourcePhoneNumber` | *(placeholder)* | 발신 전화번호 (E.164 형식, 예: `+821012345678`) |
| `datadogEventBusName` | *(미설정)* | Datadog Partner EventBridge Bus 이름. 설정 시 Datadog 규칙 활성화 |
| `enableCloudWatch` | `false` | `true`로 설정하면 CloudWatch Alarm → EventBridge 규칙 활성화 |
| `enableWebhook` | `false` | `true`로 설정하면 API Gateway REST API + API Key 인증 Webhook 엔드포인트 생성 |

> Contact Flow ID는 CDK가 Contact Flow를 직접 생성하여 자동으로 Lambda에 주입합니다. 별도 파라미터 불필요합니다. `cdk/lib/contact-flows/outbound-alert-flow.json`은 수동 Import이 필요한 경우를 위한 참조 파일입니다.

#### 1-3. Webhook 엔드포인트 설정 (선택)

`enableWebhook=true`로 배포하면 CDK 출력에 **WebhookIngestionUrl**과 **WebhookApiKeyId**가 표시됩니다.

**API Key 조회:**

```bash
# CDK 출력의 WebhookApiKeyId로 실제 API Key 값을 조회
API_KEY_ID=$(aws cloudformation describe-stacks \
  --stack-name OncallAlertingStack \
  --query "Stacks[0].Outputs[?OutputKey=='WebhookApiKeyId'].OutputValue" \
  --output text)
API_KEY=$(aws apigateway get-api-key --api-key "$API_KEY_ID" --include-value --query "value" --output text)
```

**Grafana Webhook 설정:**

```
URL: <WebhookIngestionUrl>?source=grafana
Method: POST
Header: x-api-key: <API_KEY>
```

**커스텀 Webhook 설정:**

```
URL: <WebhookIngestionUrl>?source=webhook
Method: POST
Header: x-api-key: <API_KEY>
Body: 임의 JSON (LLM이 자동 파싱)
```

`?source` 쿼리 파라미터로 소스를 구분합니다. 지원 값: `grafana`, `webhook` (기본값).

> API Gateway가 API Key 인증, Rate limiting (5 req/sec, burst 10), 일일 쿼터 (10,000건)를 자동으로 적용합니다. API Key 없는 요청은 403 응답을 받습니다.

#### 1-4. CloudWatch 알람 연동 (선택)

`enableCloudWatch=true`로 배포하면 CloudWatch Alarm State Change 이벤트가 자동으로 워크플로우를 트리거합니다. 별도 설정 없이 기존 CloudWatch Alarm이 `ALARM` 상태로 전환될 때 동작합니다.

> CloudWatch 알람의 description 또는 이름에 팀 이름을 포함시켜 주세요 (예: `[platform] High CPU`). LLM이 알람 내용을 분석하여 팀 이름을 추출합니다.

#### 1-5. Datadog 연동 (선택)

1. Datadog 콘솔에서 **Integrations** → **Amazon EventBridge** 연동을 설정합니다.
2. 생성된 Partner Event Bus 이름을 `datadogEventBusName` 파라미터로 전달하여 배포합니다.

```bash
npx cdk deploy OncallAlertingStack \
  -c datadogEventBusName=aws.partner/datadog.com/your-account/your-event-bus \
  # ... 기타 파라미터
```

**배포 후 생성되는 주요 리소스:**

| 리소스 | 이름 | 비고 |
|---|---|---|
| Amazon Connect 인스턴스 | `oncall-<ACCOUNT>-<REGION>` | OncallConnectStack |
| Contact Flow | `oncall-outbound-alert` | CDK 자동 생성 (AlertingStack) |
| DynamoDB 테이블 | `oncall-schedule`, `oncall-call-logs` | |
| Step Functions | `oncall-alert-workflow` | |
| Lambda (테스트 콜용) | `alert-caller` | |
| Lambda (이벤트 파싱) | `oncall-parse-event` | Bedrock 호출 |
| Lambda (중복 제거) | `oncall-check-dedup` | |
| Lambda (콜 로그 생성) | `oncall-create-call-log` | |
| Lambda (담당자 조회) | `oncall-get-engineer` | |
| Lambda (전화 발신) | `oncall-call-engineer` | Connect 연동 |
| Lambda (콜 응답) | `oncall-call-response` | Connect Contact Flow 콜백 |
| Lambda (상태 업데이트) | `oncall-update-call-status` | |
| Lambda (설정 조회) | `oncall-get-settings` | |
| Lambda (Webhook 수신) | `oncall-webhook-ingestion` | `enableWebhook=true` 시 |
| API Gateway | `oncall-webhook-api` | `enableWebhook=true` 시, API Key 인증 |
| SQS 큐 | `oncall-alert-queue` | DLQ 포함 |
| EventBridge Custom Bus | `oncall-alert-bus` | `enableWebhook=true` 시 |

### 2단계: Amplify 프론트엔드 배포

#### 방법 A: Amplify Console (권장)

1. [AWS Amplify Console](https://console.aws.amazon.com/amplify/) 접속
2. **새 앱** > **Git 저장소 호스팅** 선택
3. Git 저장소 연결 (GitHub, CodeCommit 등)
4. 빌드 설정은 `amplify.yml`이 자동 인식됨
5. **환경 변수** 설정:

| 변수 | 값 | 비고 |
|---|---|---|
| `DYNAMODB_TABLE_NAME` | `oncall-schedule` | 필수 |
| `CALL_LOGS_TABLE_NAME` | `oncall-call-logs` | 필수 |
| `ALERT_LAMBDA_FUNCTION_NAME` | `alert-caller` | 필수 |
| `AWS_REGION` | `ap-northeast-2` | 필수 |

6. **IAM 권한 설정** — Amplify 서비스 역할에 `amplify-iam-policy.json` 정책 추가:
   - IAM Console > 역할 > Amplify 서비스 역할 선택
   - **인라인 정책 추가** > JSON 탭에 `amplify-iam-policy.json` 내용 붙여넣기

7. 배포 실행

#### 방법 B: Git Push 자동 배포

Amplify Console에서 Git 연결을 완료하면, 이후에는 push만으로 자동 배포됩니다.

```bash
git push origin main
```

### 배포 확인

배포가 완료되면 Amplify에서 제공하는 URL(예: `https://main.xxxxx.amplifyapp.com`)로 접속하여 대시보드가 정상적으로 표시되는지 확인합니다.

## 환경 변수

### Frontend (Amplify)

| 변수 | 기본값 | 설명 |
|---|---|---|
| `AWS_REGION` | `ap-northeast-2` | AWS 리전 |
| `DYNAMODB_TABLE_NAME` | `aws-oncall` | 온콜 스케줄 DynamoDB 테이블명 (CDK 배포 시 `oncall-schedule`) |
| `CALL_LOGS_TABLE_NAME` | `oncall-call-logs` | 콜 로그 DynamoDB 테이블명 |
| `ALERT_LAMBDA_FUNCTION_NAME` | `aws-oncall-alert-handler` | 테스트 콜 Lambda 함수명 (CDK 배포 시 `alert-caller`) |
| `USE_MOCK` | `false` | `true` 설정 시 Mock 데이터로 로컬 개발 (AWS 자격 증명 불필요) |

> CDK가 생성하는 리소스명과 프론트엔드 기본값이 다릅니다. Amplify 환경 변수를 반드시 설정하세요.

### CDK Lambda (자동 설정)

CDK가 배포 시 Lambda 환경 변수를 자동으로 주입합니다. 수동 설정 불필요합니다.

| 변수 | 설정 대상 |
|---|---|
| `ONCALL_TABLE_NAME` | get-settings, get-engineer |
| `CALL_LOGS_TABLE_NAME` | check-dedup, create-call-log, call-engineer, update-call-status |
| `CONNECT_INSTANCE_ID` | call-engineer |
| `CONTACT_FLOW_ID` | call-engineer (CDK가 Contact Flow 생성 후 자동 주입) |
| `SOURCE_PHONE_NUMBER` | call-engineer |
| `STATE_MACHINE_ARN` | alert-caller |
| `MODEL_ID` | parse-event (기본: `global.anthropic.claude-haiku-4-5-20251001-v1:0`) |
| `EVENT_BUS_NAME` | webhook-ingestion |

## DynamoDB 데이터 모델

Single-Table Design을 사용합니다.

### oncall-schedule 테이블

| 엔터티 | PK | SK | GSI1PK | GSI1SK |
|---|---|---|---|---|
| 팀 | `TEAM#{name}` | `METADATA` | `TEAMS` | `{name}` |
| 팀 멤버 | `TEAM#{name}` | `MEMBER#{engineerId}` | `ENGINEER#{id}` | `TEAM#{name}` |
| 로테이션 설정 | `TEAM#{name}` | `ROTATION_CONFIG` | - | - |
| 수동 오버라이드 | `TEAM#{name}` | `OVERRIDE#{date}` | - | - |
| 엔지니어 | `ENGINEER#{id}` | `METADATA` | `ENGINEERS` | `{name}` |
| 휴가 | `ENGINEER#{id}` | `LEAVE#{startDate}#{ulid}` | `LEAVES` | `{startDate}` |
| 시스템 설정 | `CONFIG` | `SYSTEM_SETTINGS` | - | - |

### oncall-call-logs 테이블

| 엔터티 | PK | SK | GSI1PK | GSI1SK | GSI2PK | GSI2SK |
|---|---|---|---|---|---|---|
| 콜 로그 | `TEAM#{name}` | `ALERT#{ts}#{ulid}` | `ALERTS` | `{ts}` | `STATUS#{status}` | `{ts}` |
| 중복 센티널 | `DEDUP#{team}#{source}#{alertId}` | `ACTIVE` | - | - | - | - |

중복 센티널은 TTL 속성을 사용하여 `dedupCooldownMinutes` 경과 후 자동 만료됩니다.

## 대시보드 페이지

| 경로 | 기능 |
|---|---|
| `/dashboard` | 통계 개요 및 최근 알람 |
| `/dashboard/teams` | 팀 CRUD, 멤버 관리 |
| `/dashboard/engineers` | 엔지니어 CRUD, 팀 소속 관리 |
| `/dashboard/schedules` | 캘린더 뷰, 로테이션 설정, 수동 오버라이드 |
| `/dashboard/leaves` | 휴가 등록/삭제 |
| `/dashboard/call-logs` | 콜 로그 조회, 필터링 (팀/상태/날짜/테스트), 상세 타임라인 |
| `/dashboard/test-call` | 테스트 알람 발신 |
| `/dashboard/settings` | 재시도 횟수/간격, 중복 제거 쿨다운, Quiet Hours, Connect 정보 (읽기 전용) |

## 알림 워크플로우

1. **알림 이벤트 수신** — 소스에 따라 다른 경로로 EventBridge에 전달:
   - **Datadog**: EventBridge Partner Bus → 규칙 매칭 (`alert_type: error`, `meta.transition.trans_type: alert`, `meta.states.dest_state: Alert`)
   - **CloudWatch**: EventBridge Default Bus → CloudWatch Alarm State Change 규칙
   - **Grafana/Webhook**: API Gateway REST API → Lambda → Custom EventBridge Bus (`oncall-alert-bus`)
2. **SQS 큐**에 이벤트 적재 → EventBridge Pipe가 **Step Functions** 실행
3. 워크플로우:
   - **ParseEvent** — Bedrock Claude Haiku가 LLM 기반으로 이벤트를 분석하여 `NormalizedAlert`로 변환 (소스 형식에 관계없이 자동 파싱)
   - **GetSettings** — 시스템 설정 조회 (재시도, 중복 제거, 에스컬레이션 임계값)
   - **CheckDedup** — 동일 알림 중복 확인 (팀+소스+알림ID 기반 센티널 조회, 쿨다운 이내이면 건너뜀)
   - **CreateCallLog** — 콜 로그 생성 + 중복 방지 센티널 레코드 (TTL 포함) 생성
   - **GetEngineer** — 로테이션/오버라이드/휴가 기반으로 온콜 담당자 결정
   - **CallEngineer** — Amazon Connect로 음성 통화 발신 (한국어 TTS, `WAIT_FOR_TASK_TOKEN` 패턴으로 응답 대기)
   - **Contact Flow** — 담당자가 **1번** 누르면 확인(acknowledge), **2번** 누르면 에스컬레이션, 미응답 시 1회 재안내
   - **CallResponse** — Contact Flow가 `call-response` Lambda 호출 → `SendTaskSuccess`로 Step Functions 재개
   - 미응답 시 설정된 횟수만큼 재시도 (하트비트 타임아웃 90초)
   - **UpdateCallStatus** — 최종 상태 업데이트 + 중복 센티널 상태 동기화

## 기술 스택

| 레이어 | 기술 |
|---|---|
| 프론트엔드 | Next.js 15, React 19, Cloudscape Design System v3 |
| 폼 관리 | react-hook-form, Zod |
| 데이터 페칭 | SWR v2 |
| 인프라 | AWS CDK v2.215 (TypeScript) |
| 런타임 | Lambda (Node.js 20), DynamoDB, Step Functions |
| AI/ML | Amazon Bedrock (Claude Haiku 4.5 — 알림 이벤트 파싱) |
| 음성 통화 | Amazon Connect (한국어 Neural TTS, Seoyeon 음성) |
| 이벤트 수신 | EventBridge (Partner Bus, Default Bus, Custom Bus), API Gateway REST API |
| 호스팅 | AWS Amplify (SSR) |
| 모노레포 | npm workspaces |

## 배포 예시: 전체 스택 한 번에 배포

```bash
# 1. 의존성 설치
npm install

# 2. CDK 부트스트랩 (최초 1회)
cd cdk
npx cdk bootstrap aws://<ACCOUNT_ID>/ap-northeast-2

# 3. Connect 인스턴스 생성
npx cdk deploy OncallConnectStack \
  -c connectAdminUsername=admin \
  -c connectAdminPassword='YourSecureP@ss1'

# 4. Connect 콘솔에서 전화번호 할당 후,
#    모든 알림 소스를 활성화하여 알림 인프라 배포
#    (Contact Flow는 CDK가 자동 생성)
npx cdk deploy OncallAlertingStack \
  -c connectInstanceId=<INSTANCE_ID> \
  -c sourcePhoneNumber=+821012345678 \
  -c datadogEventBusName=aws.partner/datadog.com/your-account/your-bus \
  -c enableCloudWatch=true \
  -c enableWebhook=true

# 5. Amplify에 프론트엔드 배포 (Git 연결 후 자동 배포)
git push origin main
```

## 라이선스

Private
