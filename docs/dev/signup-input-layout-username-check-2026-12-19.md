# 가입 입력칸 키보드 찌그러짐·하단 텍스트 버튼 정렬 수정 및 아이디 중복 확인 점검 (2026-12-19)

## 커밋

| 해시 | 내용 |
|---|---|
| `c406486` | fix: 가입 입력칸 키보드 높이에서 찌그러짐 수정 및 하단 안내·텍스트 버튼 수직 정렬 |
| `c125526` | fix: 아이디 중복 확인 RPC 미설치 시 RLS 빈 조회를 '사용 가능'으로 오판하지 않도록 보정 |
| `b50c432` | test: 구글 추가 가입 화면 FloatInput flexShrink·minHeight 스타일 검증 추가 |

`main` 푸시 → Vercel 자동 배포 성공(GitHub commit status `Vercel: success`, 2026-12-19 05:25:25Z, 배포 `https://vercel.com/lena18/health-record-app/CKb64RGeUkQVuVoEGgyh8yNtJBwi`).

## 1) 키보드 올라올 때 인풋창 찌그러짐

### 원인
- 안드로이드에서 키보드가 올라오면 화면 높이(`100vh`)가 줄어들고, `SignupView`·`GoogleSignupView`의 입력 영역(`flex:1; minHeight:0; overflowY:auto; display:flex; flexDirection:column`)이 스크롤되는 대신 자식들이 수축했다.
- `FloatInput` 바깥 `div`에 `height:56`만 있고 `flexShrink:0`이 없었다(`flex-shrink` 기본값 1). 같은 행에 있는 `중복 확인` 버튼만 `flexShrink:0`이라 아이디 칸만 56px을 유지하고 나머지 칸(닉네임·이메일·비밀번호·비밀번호 재입력)이 2px까지 눌렸다.
- `LoginView`는 `position:absolute` 배치 + `height:100vh; overflow:hidden` 구조라 작은 높이에서 하단 버튼·회원가입 줄로 스크롤할 수 없었다.
- `ForgotView`의 이메일 `<input style={authInput}>`도 flex column 자식이라 `flexShrink`가 없으면 56 → 44px(`input{min-height:44px}`)까지 줄 수 있었다.

### 수정 (`src/App.tsx`)
- `FloatInput` 바깥 `div`: `minHeight:56, flexShrink:0` 추가. (이메일 가입·구글 가입·로그인 공용)
- `authInput` 상수에 `minHeight:56, flexShrink:0` 추가. `ForgotView` 결과 버튼에도 `minHeight:44, flexShrink:0`.
- `UsernameField` 래퍼·가입 화면 안내/오류 문구, 구글 가입 화면 오류 문구에 `flexShrink:0`.
- `LoginView`: 바깥을 `height:100vh; maxHeight:100vh; overflowY:auto`로 바꾸고, 절대 배치 자식들은 `position:relative; minHeight:660` 내부 래퍼로 옮겨 작은 높이에서도 세로 스크롤 가능하게 했다(요소 위치 값은 그대로).

## 2) 하단 안내 문구 + 로그인/회원가입 텍스트 버튼 수직 정렬

### 원인
- `src/styles.css`의 모바일 전역 `button{min-height:36px; min-width:36px}` 때문에 우측 텍스트 버튼(`회원가입`/`로그인`)만 36px 높이가 됐고, 부모 줄은 `alignItems` 기본값(`normal`=stretch)이라 좌측 `<span>`은 36px 박스의 맨 위에, 버튼 글자는 36px 안 세로 중앙에 놓여 약 8px 어긋났다.

### 수정 (`src/App.tsx`)
- 공용 상수 `authInlineRow`(`display:flex; alignItems:center; justifyContent:center; gap:4`), `authInlineText`(`fontSize:14; lineHeight:22px`), `authInlineLinkBtn`(`minHeight:'auto'; minWidth:'auto'; lineHeight:'22px'; display:'inline-flex'; alignItems:'center'; padding:0`) 추가.
- `LoginView`의 `계정이 없으신가요? 회원가입`, `SignupView`의 `이미 계정이 있나요? 로그인` 줄에 적용 → 좌우 박스 높이·세로 중심이 정확히 같아짐.
- `TermsView`의 `전문 보기` 버튼도 전역 최소 크기를 풀고 `lineHeight:22px`로 맞춰 약관 항목 첫 줄과 같은 높이(22px)로 정렬.

## 3) 아이디 중복 확인 로직 점검

- `handleUsernameCheck` → `checkUsernameAvailable()`(RPC `check_username_available(target_username)`, 매개변수명·응답 boolean·안내 문구 매핑은 SQL 정의와 일치) 확인.
- `profiles` 테이블 fallback 조회는 RLS(`profiles_select_own`)로 비로그인(anon)에게 0건만 보이므로, 0건을 '사용 가능'으로 단정하면 RPC가 잠시 실패했을 때 이미 쓰는 아이디도 통과시키는 오판이 생긴다 → 행이 보이면 `사용 중`, 0건이면 `확인 불가(unknown)`로 반환하도록 보정(`src/lib/profiles.ts`, 커밋 `c125526`).

### 프로덕션 RPC 실측 결과 — **미설치(404)**, SQL 재실행 필요
- 프로덕션 앱이 쓰는 Supabase 프로젝트: `https://fozwnyxvmjaimdkydwzv.supabase.co` (프로덕션 `/app.js`의 `SUPABASE_URL`).
- 실브라우저에서 회원가입 → `jihyun_test01` 입력 → `중복 확인` 클릭 시 페이지가 실제로 호출한 요청:
  - `POST /rest/v1/rpc/check_username_available`
  - 이어서 fallback `GET /rest/v1/profiles?select=id&username=eq.jihyun_test01`
- 같은 요청을 anon 키로 직접 호출한 응답:
  - RPC: **HTTP 404** `{"code":"PGRST202","message":"Could not find the function public.check_username_available(target_username) in the schema cache"}`
  - 테이블: **HTTP 404** `{"code":"PGRST205","message":"Could not find the table 'public.profiles' in the schema cache"}`
  - `find_username_by_email` RPC도 동일하게 **404 PGRST202**.
  - 참고로 `records` 테이블은 200으로 정상 존재 → 다른 프로젝트가 아니라 이 프로덕션 프로젝트에 `docs/supabase-profiles.sql`이 반영되지 않은 상태.
- 따라서 현재 UI에는 `중복 확인 기능을 준비 중이에요. 가입할 때 중복 여부를 다시 확인해요.` 안내가 뜬다(방어 동작). SQL이 실행되면 코드 수정 없이 `사용할 수 있는 아이디예요.` / `이미 사용 중인 아이디예요.`가 뜨도록 로직·RPC 이름은 일치한다.
- 가능한 원인: 다른 Supabase 프로젝트(서울 이전 전 옛 프로젝트) SQL Editor에서 실행했거나, 스크립트 일부가 에러로 롤백(예: 7단계 기존 회원 백필의 `::timestamptz`/`::boolean` 캐스팅). **프로덕션 주소(`fozwnyxvmjaimdkydwzv`)의 SQL Editor**에서 1~6단계(테이블·RLS·RPC·권한)를 먼저 실행하고, 실패 시 에러 메시지를 확인해야 한다.

## 검증

- `node build.cjs`: 성공.
- `npm test`: 전체 PASS.
  - `tests/authFlowUi.cjs` 추가: 로그인 화면 스크롤 컨테이너·하단 줄 `alignItems:center`·버튼 `minHeight:auto`/`lineHeight:22px`, 이메일 가입 화면 FloatInput 5개 `flexShrink:0`·`height:56px`·`minHeight:56px`, 구글 추가 가입 화면 FloatInput 4개 동일 스타일과 스크롤 컨테이너.
  - `tests/authFlow.cjs` 추가: RPC 없음 + profiles 조회 0건 → `{available:null, checked:false, source:'none'}`.
- `npx tsc --noEmit`: 기존 오류만 존재(새 오류 없음).

### 프로덕션 실브라우저 (390px iframe, 높이 420px = 키보드 높이 시뮬레이션)

| 화면 | 수정 전 (390×420) | 수정 후 (390×420) |
|---|---|---|
| SignupView 입력칸 | 닉네임 2px, 이메일 2px, 비밀번호 2px, 재입력 2px (아이디만 56px) | 5개 모두 **56px**, `flexShrink:0` |
| SignupView 스크롤 | scrollHeight 194 (찌그러져 스크롤 불필요) | clientHeight 193 / scrollHeight 410, `overflowY:auto` → 스크롤 시 마지막 칸 표시, `다음` 버튼 고정 |
| SignupView 하단 줄 | `alignItems:normal`, 버튼 minHeight 36px | `alignItems:center`, 버튼 minHeight auto·22px — `이미 계정이 있나요?`와 `로그인` 모두 top 382·bottom 404·center 393 |
| LoginView | `overflow:hidden`, scrollHeight 632/화면 420 → 스크롤 불가 | `overflowY:auto`, scrollHeight 660/화면 420 → scrollTop 240에서 로그인 버튼 [136,184] 노출, 입력칸 2개 56px, `계정이 없으신가요?`·`회원가입` 모두 top 548·bottom 570·center 559 |
| ForgotView | 이메일 input flex-shrink 1 | 56px `flexShrink:0`, 가운데 영역 `overflowY:auto` |
| TermsView | — | 스크롤 영역 225/553, `전문 보기`와 약관 항목 첫 줄 모두 top 301·bottom 323·center 312 |

- 390×844(일반 모바일 높이)에서도 SignupView 입력칸 5개 56px, 스크롤 불필요(617=617), 하단 줄 center 817 일치 / LoginView 입력칸 56px, 하단 줄 center 559 일치.
- 390×420 SignupView에서 `jihyun_test01` 입력 후 `중복 확인` 클릭 → 네트워크 호출 확인(위 3번), UI 안내 `중복 확인 기능을 준비 중이에요...` 표시.
- 스크린샷: `downloads/healstory-auth-verify/healstory-before-390x420-signup-2026-12-19-141847.png`, `healstory-after-390x420-signup-2026-12-19-142226.png`, `healstory-after-390x420-signup-dupcheck-2026-12-19-142652.png`.

### 확인하지 못한 것
- `GoogleSignupView`는 실제 구글 OAuth 로그인(새 구글 계정)이 필요해 프로덕션 실브라우저에서는 진입하지 못했다. 같은 `FloatInput`·같은 스크롤 컨테이너 구조이며 jsdom 통합 테스트로 스타일을 확인했다.
- 실제 안드로이드 키보드 동작은 390×420 iframe(뷰포트 높이 축소)으로 시뮬레이션했다.
- Supabase SQL Editor 접근 권한이 없어 `docs/supabase-profiles.sql` 실행은 하지 못했다.
