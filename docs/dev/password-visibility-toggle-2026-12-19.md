# 비밀번호 입력칸 눈(보기/숨기기) 토글 추가 (2026-12-19)

## 커밋

| 해시 | 내용 |
|---|---|
| `6668518` | feat: 비밀번호 입력칸에 눈(보기/숨기기) 토글 추가 |

`main` 푸시 → Vercel 자동 배포 성공(`6668518` `Vercel: success`, 배포 `https://vercel.com/lena18/health-record-app/EP9BCUmknExCoB2GHq2K9g4SqoMq`, 프로덕션 `https://health-record-app-three.vercel.app`).

## 수정 (`src/App.tsx` — `FloatInput`)

- `type === 'password'`인 칸에만 내부 상태 `visible`(기본 `false`)를 두고 입력 타입을 `visible ? 'text' : 'password'`로 바꾼다. 기본은 점 가림(`type="password"`).
- 입력칸 오른쪽 안쪽에 눈 버튼 추가:
  - `type="button"`(폼 submit 방지), `data-password-toggle`(테스트용 식별자).
  - `aria-label="비밀번호 보기"` ↔ `"비밀번호 숨기기"`, `aria-pressed={visible}`.
  - 아이콘은 기존 `sym()`으로 Material Symbols Rounded `visibility` ↔ `visibility_off`(24px, `on-surface-variant`).
  - 터치 영역 48×54px(`minWidth/minHeight: 44`), 래퍼 안쪽 우측 `right: 2`, `top: 0`.
- 입력칸 `paddingRight`를 비밀번호 칸은 48px, 그 외는 16px로 둔다(입력값·플로팅 라벨과 눈 버튼이 겹치지 않게). `paddingLeft: 16`, 위/아래 패딩은 기존과 동일(값 있음 `22/6`, 비어 있음 `0/0`).
- `FloatInput` 래퍼의 `height: 56, minHeight: 56, flexShrink: 0`은 그대로 유지.
- 각 칸마다 상태가 독립적이고, 화면 전환으로 `FloatInput`이 다시 마운트되면 가림 상태로 시작한다.

### 비밀번호 입력칸 전수 확인

| 화면 | 칸 | 결과 |
|---|---|---|
| `LoginView` | 비밀번호(`current-password`) | `FloatInput type="password"` → 눈 토글 적용 |
| `SignupView` | 비밀번호 · 비밀번호 재입력(`new-password` 2개) | 각각 눈 토글 적용(독립) |
| `GoogleSignupView` | 비밀번호 · 비밀번호 재입력(`new-password` 2개) | 각각 눈 토글 적용(독립) |
| `ForgotView` | (비밀번호 입력칸 없음) | 이메일 입력만 받아 재설정 링크 전송 — 해당 없음 |

`src/` 전체에서 `type="password"`를 쓰는 곳은 `src/App.tsx`의 위 `FloatInput` 호출부 6곳이 전부다.

## 테스트 (`tests/authFlowUi.cjs`)

- 로그인 화면: 기본 `type="password"`, `paddingRight: 48px`/`paddingLeft: 16px`, 래퍼 `height 56px·minHeight 56px·flexShrink 0`, 눈 버튼 1개(`type="button"`, `aria-label="비밀번호 보기"`, `aria-pressed="false"`, 48×54px, `visibility`) → 클릭 시 `type="text"`·`visibility_off`·`aria-label="비밀번호 숨기기"`·`aria-pressed="true"` → 값 입력 후 재클릭 시 `type="password"`·값 유지·패딩/높이 유지. 이메일 칸에는 눈 버튼 없음.
- 회원가입 화면: 비밀번호·재입력 두 칸 기본 `password`, 각 `paddingRight 48px`·래퍼 `minHeight 56·flexShrink 0`, 눈 버튼 2개, 첫 칸 토글이 둘째 칸에 영향을 주지 않음(독립), 각각 재클릭 시 가림 복귀.
- 구글 추가 가입 화면: 눈 버튼 2개, 두 칸 기본 `password`, 각각 보기/숨기기 토글.
- `ForgotView`: 비밀번호 입력칸·눈 버튼 0개(비밀번호 찾기 탭 포함).

## 검증

- `node build.cjs`: 성공(`Built local browser preview`).
- `npm test`: 전체 PASS(12개 테스트 파일).
- `npx tsc --noEmit`: 기존 오류 57건 그대로(새 오류 없음).

### 프로덕션 실브라우저 확인 (1920 뷰포트, 앱 셸 390px 고정, `https://health-record-app-three.vercel.app`)

- **로그인 화면(이메일 로그인)**: 비밀번호 칸 `type="password"`, `paddingRight: 48px`, 래퍼 340×56px(`minHeight 56`, `flexShrink 0`), 눈 버튼 `aria-label="비밀번호 보기"`·`aria-pressed="false"`·`type="button"`·글리프 `visibility`·48×54px(우측 끝 1128px = 입력칸 끝 1130px 안쪽). 클릭 → `type="text"`·`visibility_off`·`"비밀번호 숨기기"`·`aria-pressed="true"`. `abc12345` 입력 시 글자로 보이고 라벨·아이콘과 겹치지 않음. 재클릭 → `type="password"`, 점으로 가려지고 값 `abc12345` 유지, 아이콘 `visibility` 복귀.
- **회원가입 화면(회원가입 → 약관 전체 동의 → 다음)**: 비밀번호·비밀번호 재입력 두 칸 모두 기본 `type="password"`, `paddingRight: 48px`, 래퍼 56px·`minHeight 56`·`flexShrink 0`, 눈 버튼 2개(48×54px, `비밀번호 보기`). 첫 칸 눈 클릭 → 첫 칸만 `type="text"`(글자 `signup123` 노출), 재입력 칸은 `password`(점) 유지. 첫 칸 재클릭 → 둘 다 `password`·값 유지. 재입력 칸 눈 클릭 → 재입력 칸만 `text`, 첫 칸은 `password` 유지. 재클릭 → 둘 다 `password` 복귀.
- **ForgotView(아이디 찾기·비밀번호 찾기)**: 아이디 찾기·비밀번호 찾기 탭 모두 이메일 입력칸만 있고 비밀번호 칸·눈 버튼 없음.
- 스크린샷: `downloads/healstory-password-toggle-verify/` (`healstory-login-pw-hidden-390-2026-12-19.png`, `healstory-login-pw-shown-390-2026-12-19.png`, `healstory-login-pw-hidden-typed-390-2026-12-19.png`, `healstory-signup-pw-mixed-390-2026-12-19.png`).

### 확인하지 못한 것 / 참고

- `GoogleSignupView`는 실제 구글 세션으로만 열려 프로덕션 실브라우저에서는 직접 열어 보지 못했고, 같은 `FloatInput`을 쓰는 코드 점검과 jsdom 테스트(눈 버튼 2개·토글)로 확인했다.
- 실브라우저는 1920px 뷰포트에서 앱 셸(최대 390px) 기준으로 측정했다.
