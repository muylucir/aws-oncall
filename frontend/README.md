# Frontend — Next.js 대시보드

AWS OnCall 시스템의 웹 대시보드입니다. Next.js 15 (App Router) + Cloudscape Design System으로 구성되어 있으며, AWS Amplify에 SSR로 배포됩니다.

## 기술 스택

- **Next.js 15** (App Router, React 19)
- **Cloudscape Design System v3** — AWS 콘솔 스타일 UI 컴포넌트
- **react-hook-form** + **Zod** — 폼 관리 및 유효성 검증
- **SWR v2** — 데이터 페칭 및 캐싱
- **AWS SDK v3** — DynamoDB, Lambda 직접 호출

## 로컬 개발

```bash
# 의존성 설치 (루트에서 npm install 시 자동 설치)
npm install

# 개발 서버 실행
npm run dev
# http://localhost:3000

# 환경변수 설정 (실제 AWS 리소스 접근 시, CDK 배포된 리소스명 기준)
export AWS_REGION=ap-northeast-2
export DYNAMODB_TABLE_NAME=oncall-schedule
export CALL_LOGS_TABLE_NAME=oncall-call-logs
export ALERT_LAMBDA_FUNCTION_NAME=alert-caller
```

### Mock 모드

AWS 자격 증명 없이 로컬에서 개발하려면 `USE_MOCK=true`를 설정합니다. Mock 클라이언트와 Seed 데이터(`lib/mock/seed-data.ts`)를 사용하여 DynamoDB/Lambda 호출을 시뮬레이션합니다.

```bash
USE_MOCK=true npm run dev
```

## 대시보드 페이지

| 경로 | 파일 | 기능 |
|---|---|---|
| `/dashboard` | `app/dashboard/page.tsx` | 통계 카드 (활성 팀, 현재 온콜, 최근 알림, 미해결) + 최근 알림 테이블 |
| `/dashboard/teams` | `app/dashboard/teams/page.tsx` | 팀 CRUD, 멤버 뱃지, 액션 드롭다운 |
| `/dashboard/engineers` | `app/dashboard/engineers/page.tsx` | 엔지니어 CRUD, 팀 소속 관리 |
| `/dashboard/schedules` | `app/dashboard/schedules/page.tsx` | 캘린더 뷰, 주간 로테이션, 수동 오버라이드 |
| `/dashboard/leaves` | `app/dashboard/leaves/page.tsx` | 휴가 등록/삭제 |
| `/dashboard/call-logs` | `app/dashboard/call-logs/page.tsx` | 콜 로그 필터링 (팀, 상태, 날짜, 테스트), 상세 타임라인 다이얼로그 |
| `/dashboard/test-call` | `app/dashboard/test-call/page.tsx` | 테스트 알림 페이로드 발송 |
| `/dashboard/settings` | `app/dashboard/settings/page.tsx` | 콜 재시도 설정, 중복 제거 쿨다운, Quiet Hours, Connect 정보 (읽기 전용) |

## API Routes

모든 API Route는 DynamoDB에 직접 접근합니다 (별도 백엔드 서버 없음).

| 엔드포인트 | 메서드 | 설명 |
|---|---|---|
| `/api/teams` | GET, POST | 팀 목록 조회 (멤버 포함), 팀 생성 |
| `/api/teams/[teamId]` | GET, PUT, DELETE | 팀 조회/수정/삭제 (삭제 시 멤버 연쇄 처리) |
| `/api/teams/[teamId]/rotation` | GET, PUT | 로테이션 설정 조회/수정 (순서, 핸드오프 요일, 시작일) |
| `/api/engineers` | GET, POST | 엔지니어 목록 조회, 생성 (MEMBER 아이템 동시 생성) |
| `/api/engineers/[engineerId]` | GET, PUT, DELETE | 엔지니어 조회/수정/삭제 |
| `/api/schedules` | GET, POST | GET: 로테이션+휴가+오버라이드 기반 스케줄 계산, POST: 수동 오버라이드 생성 |
| `/api/schedules/[scheduleId]` | DELETE | 오버라이드 삭제 |
| `/api/leaves` | GET, POST | 휴가 목록 조회/생성 |
| `/api/leaves/[leaveId]` | DELETE | 휴가 삭제 |
| `/api/call-logs` | GET | 콜 로그 조회 (페이지네이션, 팀/상태/날짜/테스트 필터) |
| `/api/settings` | GET, PUT | 시스템 설정 조회/수정 |
| `/api/test-call` | POST | 테스트 콜 발신 (alert-caller Lambda 호출 → Step Functions) |

## SWR 데이터 훅

각 엔티티별 커스텀 SWR 훅이 데이터 페칭과 뮤테이션을 처리합니다.

| 훅 | 파일 | 용도 |
|---|---|---|
| `useTeams()` | `hooks/use-teams.ts` | 팀 CRUD |
| `useEngineers()` | `hooks/use-engineers.ts` | 엔지니어 CRUD |
| `useSchedules()` | `hooks/use-schedules.ts` | 스케줄 조회 + 오버라이드 |
| `useRotation()` | `hooks/use-rotation.ts` | 로테이션 설정 |
| `useLeaves()` | `hooks/use-leaves.ts` | 휴가 관리 |
| `useCallLogs()` | `hooks/use-call-logs.ts` | 콜 로그 조회 |
| `useSettings()` | `hooks/use-settings.ts` | 시스템 설정 |

## 프로젝트 구조

```
frontend/
├── app/
│   ├── layout.tsx                # 루트 레이아웃 (한국어 locale, Cloudscape CSS)
│   ├── page.tsx                  # 루트 리다이렉트
│   ├── api/                      # API Routes (12개)
│   └── dashboard/
│       ├── layout.tsx            # 대시보드 셸 (TopNavigation + SideNavigation)
│       └── ...                   # 8개 페이지
├── components/
│   ├── call-logs/
│   │   └── call-log-detail-dialog.tsx  # 콜 로그 상세 다이얼로그
│   └── cloudscape/
│       ├── confirm-modal.tsx     # 확인 모달
│       └── flash-context.tsx     # Flash 알림 Context Provider
├── hooks/                        # SWR 데이터 페칭 훅 (7개)
├── lib/
│   ├── types.ts                  # 프론트엔드 타입 정의
│   ├── validators.ts             # Zod 검증 스키마 (8개)
│   ├── rotation.ts               # 스케줄 계산 로직
│   ├── aws/
│   │   ├── dynamodb.ts           # DynamoDB 클라이언트 팩토리
│   │   └── lambda.ts             # Lambda 클라이언트 팩토리
│   └── mock/                     # Mock 클라이언트 + Seed 데이터 (로컬 개발용)
└── package.json
```

## 명령어

```bash
npm run dev      # 개발 서버 (http://localhost:3000)
npm run build    # 프로덕션 빌드
npm run start    # 프로덕션 서버
npm run lint     # ESLint 실행
```

## 배포

AWS Amplify에 SSR로 배포됩니다. 루트의 `amplify.yml`이 빌드 설정을 정의합니다.

필수 환경변수:
- `AWS_REGION` = `ap-northeast-2`
- `DYNAMODB_TABLE_NAME` = `oncall-schedule`
- `CALL_LOGS_TABLE_NAME` = `oncall-call-logs`
- `ALERT_LAMBDA_FUNCTION_NAME` = `alert-caller`

Amplify 서비스 역할에 `amplify-iam-policy.json` 정책을 추가해야 DynamoDB/Lambda에 접근할 수 있습니다.
