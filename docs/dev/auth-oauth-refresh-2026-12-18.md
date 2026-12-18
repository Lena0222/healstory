# 구글 OAuth 로그인 복귀 · 새로고침 세션 유지 수정 (2026-12-18)

## 커밋

| 해시 | 내용 |
|---|---|
| `9ccf173` | fix: 구글 OAuth 복귀·새로고침 시 기기 저장 모드가 세션을 덮어쓰지 않도록 Auth 초기화 수정 |

`main` 푸시 → Vercel 자동 배포 성공(GitHub commit status `Vercel: success`), 프로덕션 `/app.js`에서 `hasOAuthCallbackParams`·`planAuthInit`·`resolveSessionRestore`·`canSwitchToDeviceMode` 반영 확인.

## 원인

- `Auth init`(`src/App.tsx`)이 `localStorage.getItem('storage_mode') === 'device'` 이면 `setSession(null)` 후 바로 `return` 했다.
  - 기기 저장 모드(게스트)에서 `Google로 계속하기` → 구글 OAuth 리다이렉트로 돌아오면 `getSession()`과 `onAuthStateChange` 구독 자체가 실행되지 않아 로그인 세션이 무시됐다.
  - `storage_mode='device'` 표시가 남은 채로 세션이 있어도 기기 모드가 세션을 덮어써, 새로고침할 때마다 로그인 상태가 풀렸다.
- `records`·`health_cards` 로딩 `useEffect`가 `session`과 `localStorage`의 `storage_mode`에만 의존해, `SIGNED_IN` 시점과 `storage_mode` 정리 타이밍이 어긋나면 서버 기록을 다시 불러오지 못할 수 있었다.

## 변경 요약

### 1) 순수 판단 함수 분리 (`src/lib/authInit.ts` 신규)
- `hasOAuthCallbackParams(hash, search)`: URL 해시/쿼리(전체 URL 포함)에 `access_token`·`refresh_token`·`code` 가 비어 있지 않은 값으로 있으면 `true`.
- `planAuthInit({storageMode, hash, search})`:
  - OAuth 콜백 파라미터가 있으면 `storage_mode==='device'` 를 무시·제거(`oauthCallback: true, deviceMode: false, clearStorageMode: true`)하고 세션 복구를 시도.
  - 아니면 `storage_mode==='device'` 여부로 기기 모드를 정하되 `restoreSession: true`(항상 `getSession()` 확인).
- `resolveSessionRestore({hasSession, deviceMode})`:
  - 유효한 세션(`s.user`)이 있으면 남아 있는 `storage_mode` 표시를 정리하고 세션을 유지(`applySession: true, clearStorageMode: deviceMode, deviceMode: false`).
  - 세션이 없을 때만 기기 모드를 유지.
- `canSwitchToDeviceMode(hasSession)`: `'로그인 없이 기기 저장으로 계속하기'` 는 세션이 없을 때만 기기 모드로 전환.

### 2) Auth 초기화 (`src/App.tsx`)
- `planAuthInit` 로 URL 해시/쿼리 OAuth 콜백을 감지하면 `storage_mode` 를 지우고 `setDeviceMode(false)`.
- `onAuthStateChange` 구독은 기기 저장 모드에서도 항상 등록.
  - 세션이 있는 이벤트(`s?.user`)에서 `storage_mode` 정리, `setDeviceMode(false)`, `setCameFromGuest(false)`, `setSession(s)`.
  - `SIGNED_IN` 이면 기존 신규 가입(60초 이내) 온보딩 처리 유지.
- 기기 모드여도 `getSession()` 을 실행하고 `resolveSessionRestore` 결과로 세션/기기 모드를 확정. 유효한 세션이 있으면 `storage_mode='device'` 가 남아 있어도 세션을 유지.
- `backToDeviceMode`(`'로그인 없이 기기 저장으로 계속하기'`·뒤로가기)는 `getSession()` 으로 세션을 확인해, 세션이 있으면 기기 모드로 덮어쓰지 않고 세션을 유지. 세션이 없을 때만 `storage_mode='device'` 설정.

### 3) 서버 기록·건강카드 로딩 (`src/App.tsx`)
- `isCloud = !!session && !deviceMode` 로 통일(ProfileScreen 포함) — `localStorage` 직접 읽기 제거.
- `authResolved = session !== undefined` 를 의존성에 포함하고 `[authResolved, isCloud, session?.user?.id]` 로 변경.
  - `SIGNED_IN`/`getSession()` 으로 세션이 잡히고 기기 모드가 해제되면(`isCloud` false→true) `fetchRecords()`·`fetchHealthCard()` 를 확실히 다시 실행.
  - 이전 요청은 `cancelled` 플래그로 무시.

## 검증

- `node build.cjs`: 성공.
- `npm test` 전체 통과(7개 스위트).
  - `tests/authFlow.cjs`: `hasOAuthCallbackParams`(해시/쿼리/PKCE code/전체 URL/빈 값/무관 파라미터), `planAuthInit`, `resolveSessionRestore`, `canSwitchToDeviceMode` 단위 테스트 추가.
  - `tests/authFlowUi.cjs`(jsdom+React, supabase 모킹) 추가 케이스:
    1. 기기 저장 모드 + OAuth 해시 콜백 복귀 → `storage_mode` 제거, 세션 유지, 서버 `records`·`health_cards` 조회·표시(기기 기록이 아니라 서버 기록), `onAuthStateChange` 구독 등록 확인.
    2. 기기 저장 모드 + PKCE `?code=` 콜백이지만 세션 없음 → 기기 홈이 아니라 로그인 화면.
    3. 기기 저장 모드 새로고침(세션 없음) → 기기 모드·기기 기록 유지, 서버 조회 없음.
    4. 로그인 상태 새로고침 — `storage_mode='device'` 표시가 남아 있어도 유효한 세션 유지·서버 기록 로드, 한 번 더 새로고침해도 로그인 유지.
    5. `'로그인 없이 기기 저장으로 계속하기'` — 세션이 없으면 기기 모드 전환, 세션이 있으면 기기 모드로 덮어쓰지 않고 세션 유지.
    6. 기기 저장 모드에서 이메일 로그인(`SIGNED_IN` 이벤트) → `storage_mode` 정리 후 서버 기록·건강카드 재로드.
- `npx tsc --noEmit`: 기존 오류만 존재(새 오류 없음).

## 프로덕션 실브라우저 확인 (`https://health-record-app-three.vercel.app`)

- 반영 확인: 프로덕션 `/app.js`(약 3.19MB)에 `OAUTH_CALLBACK_PARAMS`·`hasOAuthCallbackParams`·`planAuthInit`·`resolveSessionRestore`·`canSwitchToDeviceMode` 문자열 확인, `Cache-Control: no-cache, no-store, must-revalidate`.
- ① `storage_mode='device'` 상태(기기 기록 `13 혈액 검사 +1개` 보유)에서 가짜 OAuth 해시 콜백 URL(`/?probe=oauth-hash#access_token=...&refresh_token=...&expires_in=3600&token_type=bearer`)로 진입:
  - 기기 홈이 아니라 `이메일 로그인` 화면으로 이동 → Auth init이 기기 모드로 건너뛰지 않고 OAuth 콜백을 처리했음을 확인.
  - 이때 Supabase `/auth/v1/user` 호출은 가짜 토큰이라 403(원격 브라우저 네트워크에서 약 40초 소요)으로 실패, 세션은 생기지 않음.
- 같은 기기 모드에서 `?probe=oauth-code&code=fake-pkce-code` 로 진입 → `이메일 로그인` 화면(쿼리 `code` 콜백도 감지).
- 로그인 화면에서 `로그인 없이 기기 저장으로 계속하기` → 기기 홈 복귀, 기존 기기 기록 유지.
- OAuth 파라미터 없는 깨끗한 URL로 새로고침 → 기기 모드·기기 기록(`13 혈액 검사 +1개`) 유지, 로드된 18개 리소스 중 4xx/5xx 상태 없음, 페이지 정상 렌더.
- 확인하지 못한 것:
  - 실제 구글 계정 OAuth 왕복(구글 동의 화면 → 유효한 토큰으로 복귀 → 서버 기록 표시)은 실제 계정 로그인이 필요해 수행하지 못함. 해당 경로는 모킹 기반 UI 통합 테스트로 검증.
  - 실제 로그인 세션으로의 새로고침 유지·`SIGNED_IN` 후 서버 기록 로드도 실브라우저에서는 미검증(같은 이유).
  - 브라우저 도구에서 콘솔 로그를 직접 수집할 수 없어, 콘솔 에러 유무는 화면 정상 렌더·리소스 상태·통합 테스트(콘솔 오류 없음)로 간접 확인.
