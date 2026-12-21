# healstory STEP 2 — 사용성·P1·아이폰 PWA (2026-12-21)

## 커밋 · 배포

| 항목 | 내용 |
|---|---|
| 기능 커밋 | `58ad891` feat: healstory STEP 2 사용성·P1·아이폰 PWA — 온보딩 카피·저장 선택 통합, 채팅 인라인 AI 동의, 카테고리·CSV·날짜미확인 정리, manifest·아이콘 |
| 배포 | `main` 푸시 → GitHub commit status `Vercel: success` — https://vercel.com/lena18/health-record-app/83T8jjtTcCZQFV8d9LiiRrKYZAhz , 프로덕션 https://health-record-app-three.vercel.app |
| 빌드 | `node build.cjs` 성공 → `dist/index.html`·`dist/app.js`·`dist/manifest.webmanifest`·`dist/assets/icons/*` |
| 테스트 | `npm test` 전체 PASS (기존 31개 + 신규 `step2Data`·`step2Ui`, `chatApi` 카테고리 정규화 케이스 추가) |

> 'AI 학습 미이용' 약관 문구는 무료 Gemini 키 상태이므로 이번 단계에서 변경하지 않고 그대로 두었다.

## 1) 온보딩 카피 개선 · 첫 진입 동선 정돈

- `src/App.tsx` `ONBOARDING_SLIDES`를 기능 나열에서 **문제 → 미래 → 진료실 순간** 순서로 교체
  1. `진료실 앞에서 / 기억이 안 날 때` — “지난번 무슨 약을 먹었는지, 어느 병원에 갔는지 떠오르지 않아 당황했던 적 있나요?”
  2. `한 줄만 말하면 / 내 몸의 기록이 완성돼요` — “어제 내과 다녀왔어요” 한마디면 AI가 진료 기록과 건강카드로 정리
  3. `진료실에서 / 바로 꺼내 보세요` — 복용약·알레르기·진료 기록을 한 장에 모아, **기기 또는 계정에 안전하게 보관해요**
- 과장·부정확했던 `기기에 암호화하여 저장` 문구 제거(실제 구조에 맞게 '안전하게 보관'으로 정정).
- 첫 진입 동선을 `스플래시 → 온보딩 3장 → 저장 방식 선택 화면`에서 **온보딩 마지막 장에 저장 방식 선택을 통합**해 화면 한 단계를 줄였다.
  - 마지막 장 CTA: `이 기기에 저장하고 시작하기`(바로 기기 모드 홈) / `계정으로 저장하기`(이메일 로그인) + “저장 방식은 나중에 MY에서 바꿀 수 있어요”.
  - `건너뛰기`는 별도 저장 화면 대신 마지막 장으로 바로 이동. 구글 신규 가입 직후 온보딩은 마지막 장 `시작하기`로 메인 진입.
  - 쓰이지 않게 된 `StorageSelectView` 제거.

## 2) 채팅 인라인 AI 동의 카드

- `ai_transfer_agreed=false`(로그인) 사용자가 `기록하기` 채팅을 열면 **채팅 화면 아래 인라인 동의 카드**가 바로 보인다.
  - 제목 `AI 기록 정리를 쓰려면 동의가 필요해요`, 안내 `보낸 내용은 AI 정리를 위해 국외 서버로 전송돼요. 동의하면 바로 정리해 드려요.` + `내용 보기`(국외 이전 약관).
  - 버튼 `지금 동의하고 바로 정리하기`.
- 동의 전 전송(기록·건강카드 AI 대화·스타터 칩)은 API 호출 없이 보내려던 내용을 보관하고 “보내려던 내용은 그대로 두었어요. 동의하고 바로 정리할게요.” 안내. 음성 입력은 카드에서 동의하라는 스낵바로 안내.
- 버튼을 누르면 `grantAiTransferConsent()`가 즉시
  - 로그인: `profiles` upsert(`ai_transfer_agreed: true`) + `auth.updateUser({data:{ai_transfer_agreed:true}})` + 로컬 profile 상태 반영 후, 보관한 내용이 있으면 바로 `/api/chat` 또는 `/api/health-card` 요청을 이어서 보낸다. 저장 실패 시 이전 상태로 롤백하고 스낵바 안내.
  - 게스트: `healstory.ai_transfer_agreed` 로컬 상태 저장(서버 프로필 없음).
- 기존에 마이페이지로 보내던 `AI 국외이전 동의가 필요한 기능이에요. 마이 > 약관 동의 설정…` 차단 문구는 제거.

## 3) P1 데이터 · 카테고리 · CSV 정리

### 카테고리 변경 + AI 6종↔앱 4종 통일
- `src/lib/categories.ts` 신규: `normalizeCategory` / `normalizeAiCategory` / `categoryOptions`.
  - `갑상선·내분비 → 검사·치료`, `피부·기타 → 일상·증상` (사용자가 같은 이름의 카테고리를 직접 만든 경우는 유지).
- 기록 상세 **수정하기** 시트와 채팅 미리보기 **수정하기**에 카테고리 `<select>` 추가(현재 값 + 사용자 카테고리 목록).
- 앱으로 불러온 기존 기록도 정규화(서버·기기에 예전 6종으로 저장돼 있어도 4종으로 표시·필터).
- `api/chat.js`: `SYSTEM`·`PAST_SYSTEM` 프롬프트 카테고리를 4종으로 통일하고, 응답 단계에서 `normalizeChatCategory`로 6종→4종 방어(extracted·batch items 공통). `APP_CATEGORIES`·`normalizeChatCategory` export.

### CSV 다중 줄 본문
- `src/lib/csv.ts` 신규: RFC 4180 기준 `toCsv` / `parseCsv`.
  - 내보내기: 모든 값을 `"..."`로 감싸고 내부 `"`→`""`, 행 구분 CRLF, UTF-8 BOM(`EF BB BF`) 포함.
  - 가져오기: 줄 단위 split 대신 문자 단위 상태 머신으로 파싱해 **따옴표 안의 줄바꿈(다중 줄 본문)·쉼표·큰따옴표**를 한 셀로 유지. BOM 제거, 빈 줄 무시, 헤더 별칭(date/날짜 …) 유지, 카테고리 정규화 적용.
- `App.tsx` `exportCsv` / `importCsv`가 새 함수 사용.

### 홈 '날짜 미확인 N건'
- 홈의 `직접 입력하기` 아래에 `날짜 미확인 N건 · 날짜 정하기` 버튼(`data-undated-home`)을 날짜 없는 기록이 있을 때만 표시.
- 누르면 `UndatedSheet` 바텀시트(`data-undated-sheet`): 미확인 기록마다 제목·카테고리·본문 미리보기 + 날짜 입력(`input[type=date]`) + `저장`. 행 제목을 누르면 기록 상세로 이동.
- 저장하면 `date`가 채워지고 `dateNote: '날짜 미확인'`이 정리되며 홈·캘린더 날짜로 이동, 마지막 건이면 시트가 닫힌다.

## 4) 아이폰 PWA 마감

- `manifest.webmanifest` 신규 → `build.cjs`가 `dist/manifest.webmanifest`로 복사.
  - `name`/`short_name: "힐스토리"`, `display: "standalone"`, `start_url: "/"`, `scope: "/"`, `orientation: "portrait"`, `theme_color: "#B5A0CF"`, `background_color: "#F7F5FB"`.
  - 아이콘: `icon-192.png`(192×192), `icon-512.png`(512×512), `icon-maskable-512.png`(512×512, purpose maskable), `apple-touch-icon.png`(180×180) — 기존 구르미 마스코트를 브랜드 배경 `#B5A0CF` 위에 합성.
- `index.html`: `<link rel="manifest" href="/manifest.webmanifest">`, `apple-mobile-web-app-capable=yes`, `apple-mobile-web-app-status-bar-style=default`, `apple-mobile-web-app-title=힐스토리`, `mobile-web-app-capable=yes`, `apple-touch-icon` 180, `icon` 192 링크 추가.
- MY 탭 저장 위치 카드 아래에 1줄 안내(`data-pwa-guide`): **“아이폰 사파리에서 공유 버튼 → 홈 화면에 추가를 누르면 앱처럼 열려요.”**

## 5) 테스트

- 신규 `tests/step2Data.cjs`: 카테고리 매핑(클라이언트·API 프롬프트/응답), CSV BOM·이스케이프·다중 줄 라운드트립, manifest·아이콘 PNG 크기·index.html 메타·build 복사 확인.
- 신규 `tests/step2Ui.cjs`: 온보딩 카피·암호화 표현 제거·마지막 장 저장 선택 통합, MY PWA 안내, 홈 날짜 미확인 N건→날짜 저장, 상세/미리보기 카테고리 변경, 예전 6종 기록 정규화, AI 6종→4종 미리보기·저장, 인라인 AI 동의 카드(노출·차단·즉시 저장·보내려던 내용 전송), CSV 내보내기(바이트 BOM 검증)·가져오기(다중 줄·따옴표·카테고리 매핑).
- 갱신: `tests/p0Ui.cjs`, `tests/consentSettingsUi.cjs`, `tests/chatAttachmentUi.cjs`(인라인 동의 카드 기대값), `tests/authFlowUi.cjs`, `tests/uiHintsUi.cjs`, `tests/uiPolishUi.cjs`(새 온보딩·저장 선택 통합), `tests/chatApi.cjs`(4종 프롬프트·응답 정규화).
- `package.json`에 `test:step2` 추가(전체 `npm test`에 포함).

## 6) 프로덕션 실브라우저 확인 (2026-12-21, Chrome 원격 브라우저 · 앱 셸 390px)

- `https://health-record-app-three.vercel.app/manifest.webmanifest` → **200 OK**, `application/manifest+json; charset=utf-8`(820B, 힐스토리·standalone·start_url `/`).
- `/assets/icons/icon-192.png`·`icon-512.png`·`icon-maskable-512.png`·`apple-touch-icon.png` 모두 200 `image/png`.
- 헤드 확인: manifest 링크·apple-mobile-web-app-capable=yes·apple-touch-icon 180 링크 적용, 앱 셸(width) 390px(`maxWidth:390`).
- **온보딩**: 테스트 계정 로그아웃 후 새로고침 → 1장 `진료실 앞에서 기억이 안 날 때` → 2장 `한 줄만 말하면 내 몸의 기록이 완성돼요` → 3장 `진료실에서 바로 꺼내 보세요` + `이 기기에 저장하고 시작하기` / `계정으로 저장하기` 버튼 확인, 별도 저장 화면 없음.
- **채팅 인라인 약관**: MY > 약관 동의 설정에서 `ai_transfer_agreed`를 OFF → 기록하기 채팅 열기 → 카드 `AI 기록 정리를 쓰려면 동의가 필요해요` + `지금 동의하고 바로 정리하기` 표시. 전송 시 차단되고 “보내려던 내용은 그대로 두었어요…” 표시 → 버튼 클릭 → 카드 사라지고 보관했던 메시지가 전송되어 AI 응답 도착. 새로고침 후 다시 채팅을 열어도 카드가 없어 **프로필 true 값이 서버에 저장됐음** 확인(테스트 계정은 원래 true로 복원). 저장 전 미리보기는 취소해 기록은 추가하지 않음.
- **MY PWA 안내**: 프로필 탭에서 `아이폰 사파리에서 공유 버튼 → 홈 화면에 추가를 누르면 앱처럼 열려요.` 확인.
- **홈 날짜 미확인**: 기기 모드 홈에서 `날짜 미확인 1건` 배지 → 바텀시트에 `편두통 및 타이레놀 복용 기록 보기`·날짜 입력·비활성 `저장` 버튼 확인(기존 게스트 기록, 저장은 하지 않음).
- 미검증: 실제 아이폰 사파리(iOS) 기기에서의 “홈 화면에 추가” 동작과 standalone 실행은 이 환경(Windows Chrome)에서 직접 확인 불가 — iOS 기기 확인 필요.
