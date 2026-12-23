# 약관 필수/선택 분리 + 이메일·구글 회원가입 플로우 통일 (2026-12-16)

## 커밋

| 해시 | 내용 |
|---|---|
| `0d276e5` | feat: 약관 필수·선택 분리 및 이메일·구글 회원가입 플로우 통일, profiles 연동·아이디 찾기 |
| `aea3a71` | fix: 회원가입·아이디 찾기에서 로그인으로 돌아갈 때 비밀번호 입력값 비우기 |

`main` 푸시 → Vercel 자동 배포 확인(프로덕션 `/app.js`에 `submitGoogleSignup`, `healstory.profile_cache`, `terms_agreed_at` 반영).

## 변경 요약

### 1) 약관 동의 필수/선택 분리 (`src/lib/policies.ts`, `src/App.tsx`)
- `TermsView` 6개 항목:
  - **[필수]** 만 14세 이상입니다
  - **[필수]** 서비스 이용약관 동의 (`전문 보기` → `terms`)
  - **[필수]** 개인정보 수집·이용 동의 (`전문 보기` → `privacy`)
  - **[필수]** 민감정보(건강정보) 수집·이용 동의 (`전문 보기` → `sensitive` 신규 문서)
  - **[선택]** AI 기록 정리·음성 입력 국외 이전 동의 (`전문 보기` → `ai_transfer` 신규 문서, 미동의 시 AI 정리 없이 직접 입력만 가능 안내)
  - **[선택]** 서비스 소식·업데이트 알림(마케팅) 수신 동의
- `전체 동의`는 6개(필수+선택) 일괄 체크/해제. 필수 4개가 모두 체크돼야 `다음` 활성화.
- 화면을 `position:absolute` 고정 좌표 대신 `height:100vh` flex column(헤더 + `flex:1; minHeight:0; overflowY:auto` 본문 + 하단 버튼 바)으로 변경 → 390px 및 작은 화면(높이 540px)에서도 스크롤되며 버튼이 잘리지 않음.
- 동의 시각(`terms_agreed_at`, `sensitive_agreed_at`), 선택 동의 플래그(`ai_transfer_agreed`, `marketing_agreed`)와 항목별 플래그(`age14_agreed`, `service_terms_agreed`, `privacy_agreed`)를 가입 metadata + `profiles`에 저장.

### 2) 이메일·구글 첫 가입 플로우 통일 (`src/App.tsx`, `src/lib/profiles.ts` 신규)
- **이메일 회원가입**: `로그인 → 회원가입 → 약관 동의 → SignupView(닉네임·아이디·이메일·비밀번호·비밀번호 재입력) → 6자리 OTP → 완료`.
  - 검증: 닉네임 2~20자, 아이디 `^[a-z0-9_]{4,20}$` + `중복 확인`, 이메일 형식, 비밀번호 8자 이상, 재입력 일치.
  - `supabase.auth.signUp({options:{data:{nickname, username, …약관 동의 플래그}}})` → OTP 인증 후 `profiles` upsert.
- **구글 첫 가입**: OAuth 세션 생성 후 `profiles`·`user_metadata`·로컬 캐시에 가입 완료 정보(`username`, `nickname`, `terms_agreed_at`)가 없으면 메인 대신 추가 가입 완료 플로우(`TermsView` → `GoogleSignupView`: 닉네임·아이디·비밀번호·비밀번호 재입력, 닉네임/아이디는 Google 이름·이메일로 미리 채움)를 거침.
  - 완료 시 `supabase.auth.updateUser({password, data:{nickname, username, …동의}})`, `profiles` upsert.
  - 이미 가입 완료된 구글 회원(metadata/profiles에 완료 정보 있음)과 배포 전(2026-12-16 22:30 KST 이전) 가입한 기존 구글 회원은 바로 메인 진입.
- **MY(프로필)**: 로그인 사용자의 닉네임·아이디·이메일 표시(기존 구글 회원은 닉네임이 없으면 Google 이름, 아이디 `미설정`).
- **아이디 찾기 / 비밀번호 찾기 (`ForgotView`)**: 탭으로 분리.
  - 아이디 찾기: 이메일 → `find_username_by_email` RPC → 마스킹된 아이디 안내(`ji*****01`). 결과 없음/미설치 안내 분기.
  - 비밀번호 찾기: 이메일 → `resetPasswordForEmail` 재설정 링크 전송.

### 3) Supabase 스키마 호환 방어 + SQL
- `docs/supabase-profiles.sql`: `public.profiles` 테이블, 본인 행 RLS(select/insert/update), `updated_at` 트리거, `SECURITY DEFINER` RPC `check_username_available(target_username text)` · `find_username_by_email(target_email text)`(search_path 설정, anon/authenticated 실행 권한), 기존 회원 백필(선택).
- 앱은 `42P01` / `PGRST205` / `PGRST202` / `42703` / `PGRST204` / `42883` 등 테이블·함수 미존재 오류를 감지해 깨지지 않고 `user_metadata` + `localStorage`(`healstory.profile_cache`) fallback으로 진행. RPC 미설치 시 아이디 중복 확인은 "준비 중(가입 시 재확인)" 안내 후 진행, 아이디 찾기는 로컬 캐시 → "준비 중" 안내.
- `src/lib/database.types.ts`에 `profiles` 테이블·Functions 타입 추가.

## 검증
- `npx tsc --noEmit`: 기존 57건 → 57건(새 오류 0).
- `node build.cjs`: 성공.
- `npm test` 전체 통과:
  - 기존 5개 테스트 그대로 통과.
  - `tests/authFlow.cjs` 신규: 입력 검증, 마스킹, 스키마 오류 판별, 동의 메타데이터/프로필 생성·복원, 구글 신규/기존 판별, resolveUserProfile(metadata/DB/캐시/legacy), saveProfile unique 충돌, RPC·테이블 fallback, 아이디 찾기 fallback.
  - `tests/authFlowUi.cjs` 신규(jsdom+React): 약관 6항목·전체 동의·필수 4개 활성화·전문 보기, 이메일 가입 전체 흐름(검증·중복 확인·signUp metadata·OTP·profiles upsert·온보딩·MY 표시), 구글 첫 가입(약관→추가 정보→updateUser→profiles), 배포 전 구글 회원 바로 메인, 가입 완료 구글 회원, 아이디/비밀번호 찾기 탭.
- 프로덕션 실브라우저(`https://health-record-app-three.vercel.app`, 앱 프레임 390px, 원격 Chrome):
  - 로그인 → 회원가입 → 약관 화면: 6개 항목·안내 문구·전문 보기 4개 표시, 390px 프레임 가로 넘침 없음(`overflow: []`), `overflowY` 스크롤·하단 버튼 고정.
  - 전문 보기(민감정보) 문서 정상 표시·복귀.
  - 전체 동의 체크/해제, 필수 4개만 체크 시 `다음` 활성화 확인.
  - 회원가입 정보 화면: 닉네임·아이디(중복 확인 버튼)·이메일·비밀번호·비밀번호 재입력 5개 칸 모두 표시, 빈 값/비밀번호 불일치 검증 문구 표시(제출 전 차단, 실제 가입 요청 미전송).
  - `중복 확인` → 프로덕션 Supabase에 SQL 미실행 상태(PGRST202/PGRST205)에서 "중복 확인 기능을 준비 중이에요. 가입할 때 중복 여부를 다시 확인해요." 안내(방어 동작 확인).
  - 아이디 찾기 탭 → `test-check@example.com` 조회 시 RPC 미설치 fallback "아이디 찾기 기능을 준비 중이에요…" 안내, 비밀번호 찾기 탭 전환 확인(재설정 메일은 발송하지 않음).
  - 브라우저 175% 줌(뷰포트 높이 540px)에서 약관·회원가입 화면 모두 가운데 영역만 스크롤되고 하단 버튼이 잘리지 않음(스크린샷: `browser/terms-small-height-2026-12-16-224836.png`, `browser/signup-small-height-2026-12-16-224855.png`).
  - 회원가입 → 로그인 복귀 시 비밀번호 입력값이 비워지는 것 확인(`aea3a71`).
- 실브라우저에서 확인하지 못한 것: 실제 이메일 OTP 수신·인증 완료, 실제 Google OAuth 왕복, SQL 실행 후 RPC·profiles 실동작(지현 님 SQL 실행 후 확인 필요). 해당 경로는 모킹 기반 UI 통합 테스트로 검증.
- SQL 실행 전 프로덕션 상태 확인: `GET /rest/v1/profiles` → 404 `PGRST205`, `POST /rest/v1/rpc/check_username_available` → 404 `PGRST202`.

## Supabase SQL Editor에서 실행할 것 (지현 님)
`docs/supabase-profiles.sql` 전체를 실행.

```sql
-- 1) profiles 테이블
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  username text unique,
  nickname text,
  terms_agreed_at timestamptz,
  sensitive_agreed_at timestamptz,
  ai_transfer_agreed boolean not null default false,
  marketing_agreed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- RLS·트리거·RPC·권한·백필은 docs/supabase-profiles.sql 참고
```

실행 전에도 가입·로그인·MY 표시는 `user_metadata` + localStorage fallback으로 동작하며, 실행 후에는 `profiles` 저장·아이디 중복 확인·아이디 찾기가 서버에서 동작한다.
