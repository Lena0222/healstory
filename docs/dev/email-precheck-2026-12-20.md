# 이메일 회원가입 사전 중복 차단 · 로그인 이동 (2026-12-20)

## 커밋

| 해시 | 내용 |
|---|---|
| `1c22f66` | feat: 이메일 회원가입 사전 중복 확인 — 가입된 이메일이면 인증 메일 발송 전 로그인으로 이동 |

`main` 푸시 → GitHub commit status `Vercel: success`(배포 `https://vercel.com/lena18/health-record-app/3pPTngJ3A448DHvSoxg6NVB45vee`), 프로덕션 `https://health-record-app-three.vercel.app`.

## 구현 요약

### 1) SQL — `docs/supabase-check-email.sql` 신규 · `docs/supabase-profiles.sql` 8) 반영

- `public.check_email_available(p_email text)` RPC (`returns boolean`, `language sql`, `security definer`, `set search_path = ''`)
  - `auth.users`에서 `lower(email) = lower(trim(p_email))`이고 `email_confirmed_at is not null`인 행이 있거나, `public.profiles`에 같은 이메일이 있으면 `false`(이미 가입됨)
  - 없으면 `true` — 이메일 인증을 마치지 않은 계정은 재가입·인증 코드 재발송이 가능하도록 `true` 유지
- `revoke all on function public.check_email_available(text) from public;`
- `grant execute on function public.check_email_available(text) to anon, authenticated;`
- `docs/supabase-profiles.sql`에도 같은 정의를 8)로 추가(한 번에 실행해도 되고, 단독 실행은 `supabase-check-email.sql`).

### 2) 클라이언트 — `src/lib/profiles.ts`, `src/App.tsx`

- `checkEmailAvailable(email): Promise<'available' | 'taken' | 'unknown'>`
  - `supabase.rpc('check_email_available', {p_email: email.trim().toLowerCase()})`
  - RPC 오류·예외·응답이 boolean이 아니거나 빈 이메일이면 `'unknown'`(가입은 그대로 진행)
- `App.tsx` `submitEmailSignup`
  - 입력값 검증 직후, `signUp` 호출 **전**에 `checkEmailAvailable(authEmail)` 호출
  - `'taken'`이면 `signUp`을 호출하지 않고 스낵바 `이미 가입한 적이 있어요. 로그인으로 이동할게요.` 표시 → 비밀번호·비밀번호 재입력만 비우고 `authEmail`은 유지한 채 `setAuthFlow('login')`
  - 아이디 확인(`ensureUsernameOk`)보다 먼저 검사해, 이미 가입된 이메일이면 불필요한 아이디 중복 확인 없이 바로 로그인으로 이동
  - SQL 미적용 환경 방어: `supabase.auth.signUp()` 응답의 `data.user.identities`가 빈 배열이면(Supabase가 이미 가입된 이메일을 숨기기 위해 돌려주는 형태) 같은 스낵바로 로그인 화면 이동

## 테스트

- `tests/authFlow.cjs`: `checkEmailAvailable` 단위 테스트 — RPC `true` → `available`(trim·소문자 `p_email` 전달 확인), `false` → `taken`, `null`/RPC 미존재(`PGRST202`)/예외 → `unknown`, 빈 이메일·공백은 RPC 호출 없이 `unknown`.
- `tests/authFlowUi.cjs` (jsdom)
  - 13) 이미 가입된 이메일(`check_email_available` → `false`): `signUp` 0회 호출, `check_username_available` 미호출, 로그인 화면 이동, 스낵바 `이미 가입한 적이 있어요. 로그인으로 이동할게요.`, 이메일 입력값 유지(` Taken@Example.com ` → trim·소문자로 RPC 확인), 로그인 비밀번호 칸 비움.
  - 14) SQL 미적용 fallback(`check_email_available` → `PGRST202`, `signUp` 응답 `identities: []`): `signUp` 1회 호출 후 로그인 화면 이동·스낵바·이메일 유지·비밀번호 비움, OTP 화면으로 가지 않음.
- `tests/sqlDocs.cjs`: `docs/supabase-check-email.sql`과 `docs/supabase-profiles.sql`에서 `check_email_available(p_email text)` 정의(`security definer`, `set search_path = ''`, `auth.users` + `email_confirmed_at is not null`, `public.profiles`, `select not (exists … or exists …)`, `revoke … from public`, `grant execute … to anon, authenticated`) 검증.
- `node build.cjs` 성공, `npm test` 전체 PASS(기존 24개 파일 + 변경 테스트 그대로 PASS), `npx tsc --noEmit` 새 오류 없음(기존 오류만).

## 프로덕션 확인 (2026-12-20)

- `https://health-record-app-three.vercel.app/app.js` HTTP 200 · `check_email_available`·`이미 가입한 적이 있어요. 로그인으로 이동할게요.` 포함 확인.
- Supabase 프로덕션 RPC 확인(없는 이메일 `pickle-qa-no-such-user-20261220@example.com`으로만 호출): **HTTP 404 `PGRST202` — `check_email_available(p_email)` 함수가 아직 없음**. `docs/supabase-check-email.sql`을 아직 실행하지 않은 상태라 현재는 `signUp` 응답 `identities: []` fallback으로 동작한다.

## 지현 님이 콘솔에서 실행할 SQL

1. Supabase 대시보드 → SQL Editor에서 `docs/supabase-check-email.sql` 실행(또는 `docs/supabase-profiles.sql` 8) 포함 전체 재실행).
2. 실행 후에는 가입된 이메일로 회원가입을 시도할 때 `signUp`(인증 메일 발송) 자체가 호출되지 않고 즉시 로그인 화면으로 이동한다.
