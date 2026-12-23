# Healstory 디자인 시스템 마스터 문서

> **기준**: 현재 실제 프로덕션 코드 (`projects/healstory`, 기준 커밋 `2e30e9c`, 2026-12-23 갱신)
> **성격**: 기존 디자인 문서를 삭제·수정하지 않고 보존한 상태에서, 실제 코드에 구현된 최신 디자인 시스템을 한 곳에 통합한 기준서.
> **원칙**: 토큰명·HEX·컴포넌트명·수치는 코드에서 직접 확인한 값만 기록한다. 기존 문서와 코드가 다른 지점은 [11. 코드 vs 기존 문서 차이](#11-코드-vs-기존-문서-차이)에 분리했다.
> **아카이브 이관**: Step 2에서 `docs/archive/`로 이동 예정인 12월 날짜별 dev 기록과 구 디자인 명세(`responsive-readability.md` 포함)에 있던 **현재 유효한 규칙·수치·설정·SQL 상태·정책 고지**는 이 문서와 `docs/dev/decisions.md`·`docs/dev/vertical-slices.md`·`docs/release/privacy-and-release-actions.md`·`docs/history/project-timeline.md`로 이관했다.

---

## 목차

1. [한눈에 보기](#1-한눈에-보기)
2. [파일 지도와 스타일 로딩 구조](#2-파일-지도와-스타일-로딩-구조)
3. [디자인 토큰](#3-디자인-토큰)
   - 3.1 [컬러 — Semantic](#31-컬러--semantic)
   - 3.2 [상태(Status) 토큰과 `등록됨` 배지](#32-상태status-토큰과-등록됨-배지)
   - 3.3 [카테고리 컬러 6종과 매핑 규칙](#33-카테고리-컬러-6종과-매핑-규칙)
   - 3.4 [런타임 단축 별칭](#34-런타임-단축-별칭)
   - 3.5 [토큰 밖 하드코딩 색상](#35-토큰-밖-하드코딩-색상)
   - 3.6 [타이포그래피 토큰](#36-타이포그래피-토큰)
   - 3.7 [간격 토큰](#37-간격-토큰)
   - 3.8 [라운딩 토큰](#38-라운딩-토큰)
   - 3.9 [그림자·모션](#39-그림자모션)
   - 3.10 [뷰포트(`--app-vh`)·앱 최대 폭(`--app-max-w`)·안전영역·반응형 기준](#310-뷰포트--app-vh앱-최대-폭--app-max-w안전영역반응형-기준)
4. [규격 요약 — 타이포·간격·라운딩·터치 타깃](#4-규격-요약--타이포간격라운딩터치-타깃)
5. [공용 컴포넌트 명세](#5-공용-컴포넌트-명세)
6. [화면별 레이아웃·UX 원칙](#6-화면별-레이아웃ux-원칙)
7. [Z-index 위계](#7-z-index-위계)
8. [카테고리 6종 색상 규칙](#8-카테고리-6종-색상-규칙)
9. [최신 UI 결정 타임라인 (2026-12-16 ~ 2026-12-23)](#9-최신-ui-결정-타임라인-2026-12-16--2026-12-23)
10. [기존 문서 인덱스 — 어디에 무엇이 남아 있는가](#10-기존-문서-인덱스--어디에-무엇이-남아-있는가)
11. [코드 vs 기존 문서 차이](#11-코드-vs-기존-문서-차이)
12. [부록 — `data-*` 셀렉터와 localStorage 키](#12-부록--data--셀렉터와-localstorage-키)

---

## 1. 한눈에 보기

- **브랜드 컬러는 보라 테마**: `--color-primary: #845EB0`. 배경 `#F7F5FB`, 기본 텍스트 `#1A1220` (`src/app/globals.css`).
- **스타일 소스는 두 파일**: `src/styles.css`(레거시 데스크톱/미리보기 CSS + 모바일 퍼스트 베이스) 다음에 `src/app/globals.css`(디자인 토큰·Pretendard·Material Symbols·`--app-vh`)가 로드된다. `index.html`에서 이 순서로 `<link>`한다.
- **반응형 앱 셸 (`--app-max-w`)**: 메인 셸·고정 하단(GNB)·FAB·모든 풀스크린 오버레이·바텀시트가 `maxWidth: var(--app-max-w)`, `margin: 0 auto`. `--app-max-w`는 `100%`(600px 미만) / `640px`(600px 이상, 중앙 배치) — `src/app/globals.css` `@media (min-width: 600px)`. `index.html`은 `viewport-fit=cover`이고 상단바·GNB·채팅 입력창·하단 CTA·바텀시트가 `env(safe-area-inset-top/bottom)`을 더한다. 기준은 `docs/design-system/responsive-readability.md`([3.10](#310-뷰포트--app-vh앱-최대-폭--app-max-w안전영역반응형-기준)).
- **메인 탭 4개**: 홈(`Healstory`) · 캘린더(`캘린더`) · 건강카드(`건강카드`) · MY(`MY`, GNB 라벨은 `프로필`).
- **컴포넌트 이름**: 하단 탐색은 `GNB`(코드에 `BottomNav`라는 컴포넌트는 없다). 비밀번호 입력칸 `FloatInput`은 `src/components/`가 아니라 `src/App.tsx` 내부 함수(326행, 2026-12-23 기준)다.
- **터치 타깃 기본 48×48px**: 상단바 아이콘 버튼, GNB(전체 높이 80px), FAB(패딩 14/24), 필터 래퍼(외형 32px + 터치 48px), 칩·버튼 48px, 스낵바 액션 88×48px, 시트 닫기 48×48px 등. 예외는 [4장](#4-규격-요약--타이포간격라운딩터치-타깃) 표 참조.
- **상단바는 아이콘-only 액션을 원칙적으로 숨긴다**: 메인은 캘린더에만 `tune`(`카테고리 관리`)을 두고 홈·건강카드·MY는 `hideAction`. 모든 `Back` 서브화면도 `hideAction`이라 빈 `more_vert`(더 보기)가 없다. 기록 상세의 수정·삭제는 본문 카드 우측 상단 미트볼 메뉴(`기록 메뉴`)로 옮겼다.
- **건강카드 3단 구조**: ① 기본 건강카드(기존 4항목 + 과거 장기복용 약·영양제·예방접종) → ② 과별 건강카드 → ③ 내 진료 기록(과별 `N건` 요약 행 → 연도·월별 팝업).
- **배지 색 구분**: 기본 건강카드 `등록됨`은 `--color-success`(#1F6E5E)/`--color-success-container`(#DDF2EC). 복용약 `[루틴]`은 `--color-primary` 채움, `[간헐]`은 `--color-surface-container` + `--color-outline-variant` 테두리.
- **모바일 뷰포트**: `:root { --app-vh: 100vh }` + `@supports (height: 100dvh) { :root { --app-vh: 100dvh } }`. 온보딩(마지막 장에 저장 방식 선택 통합)·로그인·약관·가입 화면은 `height: var(--app-vh)` flex column + 내부 스크롤 + 하단 CTA 고정.
- **첫 진입 저장 선택 통합**: 별도 `StorageSelectView`는 제거됐다. 온보딩 3장 마지막 장 CTA가 `이 기기에 저장하고 시작하기`(`data-onboarding-device`) / `계정으로 저장하기`(`data-onboarding-account`) 두 버튼과 안내 `저장 방식은 나중에 MY에서 바꿀 수 있어요`를 함께 보여준다.
- **Android 하드웨어 뒤로가기 스택**: `history.pushState` 센티널 + `popstate`로 모달 > 시트 > 오버레이 > 인증 흐름 > 탭→홈 순으로 한 겹씩 닫는다([6.12](#612-android-뒤로가기-스택-historypushstate--popstate)).
- **UX 1차 개선**: 홈·캘린더 빈 날짜에는 채팅을 강제로 열지 않고 `YYYY년 M월 D일로 건강 기록할까요?` + 스타터 4개(`EmptyDatePrompt`)를 보여준다. 캘린더 하단은 최근 기록 5건 + `전체 기록 더보기 (N건)` → 전체 기록 오버레이(`AllRecordsOverlay`: 전체/과별/미분류 탭, 20건씩 더 보기). 홈의 떠 있던 `직접 입력하기` 버튼은 제거하고 채팅 안 칩(`AI 없이 직접 입력하기`)만 남겼다. 채팅에는 `처음 질문으로` 칩이 있다([6.13](#613-ux-1차-개선-빈-날짜-스타터--전체-기록-오버레이--처음-질문으로)).
- **Google Play Health 정책 고지**: 건강카드·기본 건강 정보·과별 카드 시트에 의료 면책(`data-disclaimer="healthcard"`), 채팅에 AI 참고용 고지(`data-disclaimer="chat"`), 사진·PDF 첨부 시 민감정보 가림 안내(`data-disclaimer="attachment"`), 첫 녹음 전 1회 마이크 사용 안내 모달(`healstory.mic_notice_seen`). 공개 개인정보처리방침 `/privacy.html`. 라벨 `기록한 증상·부작용` → **`기록한 증상·부작용`**(데이터 필드 `conditions`는 유지)([6.14](#614-정책-고지--면책--공개-개인정보처리방침)).
- **토큰 밖 구 테마 주의**: `src/design-system/figma-tokens.json`, `design.md` 초반 표, `docs/design-system/color-system.md`에는 과거 초록(#245c4f)/인디고(#5B6FA6) 값이 남아 있다. 프로덕션 웹은 `src/app/globals.css`의 `#845EB0` 토큰을 쓴다.

---

## 2. 파일 지도와 스타일 로딩 구조

### 2.1 스타일 로딩 순서

`projects/healstory/index.html`:

```html
<link rel="stylesheet" href="/styles.css">
<link rel="stylesheet" href="/app/globals.css">
```

| 순서 | 소스 | 빌드 출력 | 역할 |
|---|---|---|---|
| 1 | `src/styles.css` | `dist/styles.css` | ① 레거시 데스크톱/미리보기 CSS(`.sidebar`, `.topbar`, `.dashboard`, `.health-card`, `.overlay`, `.toast` 등 + 1200/1000/700px 미디어쿼리) ② 모바일 퍼스트 베이스(`html{font-size:14px}`, `button{min-height:36px;min-width:36px}` 등) + 700/1024px 미디어쿼리 ③ `:root` 단축 별칭(초기값) |
| 2 | `src/app/globals.css` | `dist/app/globals.css` | `@import` Pretendard Variable(jsDelivr v1.3.9) + Material Symbols Rounded(Google Fonts, `opsz,wght,FILL,GRAD@24,400,0,0`), `@theme static` + `:root` 디자인 토큰, `.type-*` 유틸리티, `--app-vh`, `body` 폰트/행간, `@keyframes spin·pulse` |

- `globals.css`가 나중에 로드되므로 같은 선택자·같은 명시도에서는 `globals.css` 규칙이 이긴다. 예: `styles.css`의 `:root{--primary:#845eb0;--surface:#fff}`, 모바일 블록의 `:root{--surface:#f7f5fb}`는 `globals.css`의 `:root{--primary:var(--color-primary); --surface:var(--color-elevated-surface)}`로 덮인다.
- 현재 화면(`src/App.tsx`)은 대부분 **인라인 스타일 + `var(--color-*)`/`var(--spacing-*)`/`var(--radius-*)` 토큰 참조**로 그려진다. `styles.css`의 클래스 기반 레거시 레이아웃(`.sidebar` 등)은 현재 반응형 앱 셸 화면에서는 쓰지 않는다.
- Android 네이티브(`src/native/theme.ts`, `app/design-system.tsx`)는 `src/design-system/figma-tokens.json`을 읽는다. 이 파일은 웹 토큰과 별개이며 구 값이 남아 있다([11장](#11-코드-vs-기존-문서-차이)).

### 2.2 핵심 소스 파일

| 경로 | 내용 |
|---|---|
| `src/app/globals.css` | **현재 토큰의 단일 기준**. Semantic 컬러 32종 + 카테고리 6종 + 상태 4종, 간격 13종, 라운딩 8종, 타이포 15종, `.type-*`, `--app-vh`, `--app-max-w`(`100%` / 600px 이상 `640px`), `body` 폰트/행간, `@keyframes spin·pulse` |
| `src/styles.css` | 레거시 CSS, 모바일 베이스(`html 14px`), 단축 별칭 초기값, `prefers-reduced-motion` 규칙 |
| `src/App.tsx` (5,413행) | 앱 셸, 4개 메인 탭, 모든 오버레이/시트/인증 화면, `FloatInput`, `HcHeader`, `CatSheet`, `AllRecordsOverlay`, `EmptyDatePrompt`, `AiMessageBody`(안전 마크다운), 뒤로가기 스택, `MedicalDisclaimerNote`, Z-index |
| `src/components/*.tsx` | 공용 컴포넌트 37개 파일(37개 export, `CategoryFilter`·`CategoryFilterBar` 두 이름 포함). `index.ts`에서 재export. `ChatComposerEmpty`·`ChatMessageUser`·`ChatMessageGuide`·`RecordPreview`·`GNB`·`TopAppBar`는 `--app-max-w`/safe-area 기준으로 반응형 |
| `src/components/index.ts` | 공용 컴포넌트 진입점(이름 → 파일) |
| `src/lib/chatSession.ts` | 채팅 세션 사용자별 localStorage 저장·복원, `/api/chat` 전송용 최근 6개 메시지 슬라이싱 |
| `src/lib/pendingDrafts.ts` | 방법 A 백그라운드 초안(`pending_chat_drafts`) 조회·상태 변경 |
| `src/lib/chatAttachments.ts` | 채팅 사진·PDF AI 첨부 준비(1280px JPEG 0.82, PDF 3MB, 최대 3개, 허용 MIME 6종) |
| `src/lib/categories.ts` | AI 6종 → 앱 4종 카테고리 정규화(`normalizeCategory`·`normalizeAiCategory`·`categoryOptions`) |
| `src/lib/csv.ts` | RFC 4180 CSV `toCsv`/`parseCsv`(UTF-8 BOM, CRLF, 따옴표·다줄 본문) |
| `src/lib/authInit.ts` | OAuth 콜백·recovery 파라미터 감지, `storage_mode` 복원 판단(`planAuthInit`·`resolveSessionRestore`·`canSwitchToDeviceMode`·`hasRecoveryParams`) |
| `src/lib/medication.ts` | 복용약 `[루틴]`/`[간헐]` 파싱·포맷·제안·`[복용약]` 줄 보강 |
| `src/lib/apiGuard.cjs` | 3개 AI API 공통 가드(토큰 401 · AI 동의 403 · rate limit 429 · 크기 413) |
| `src/design-system/tokens.ts` | `figma-tokens.json` 조회 + `componentTokens` 치수 상수(네이티브/카탈로그용) |
| `src/design-system/figma-tokens.json` | 2026-10-11 Figma Variables 추출본(구 테마). `tokens.ts`·`native/theme.ts`가 참조 |
| `src/TestPage.tsx` | `/test` 경로 브라우저 컴포넌트 카탈로그 |
| `app/design-system.tsx` | React Native `/design-system` 카탈로그 |
| `src/native/theme.ts` | React Native Paper 테마(`colorsFor()` = `figma-tokens.json`) |
| `index.html` | `theme-color` `#B5A0CF`, `viewport-fit=cover`, PWA manifest·아이콘·apple-mobile-web-app 메타, 카톡 OG(제목 `힐스토리, 내 몸을 알아가는 기록`, `og-thumbnail.png` 1200×630), `/styles.css` 다음 `/app/globals.css` 순서로 로드 |
| `manifest.webmanifest` | PWA manifest — `name`/`short_name` `힐스토리`, `display: standalone`, `start_url`/`scope` `/`, `orientation: portrait`, `theme_color` `#B5A0CF`, `background_color` `#F7F5FB`. `build.cjs`가 `dist/manifest.webmanifest`로 복사 |
| `privacy.html` | 로그인 없는 **공개 개인정보처리방침** 정적 페이지(스크립트·비밀번호 입력 없음, Pretendard, `#845EB0`/`#F7F5FB`, 420px 미디어쿼리). `src/lib/policies.ts`의 `privacy` 문서 문구와 동일. `build.cjs`가 `dist/privacy.html`로 복사하고 `server.cjs`·`vercel.json`이 `/privacy.html`로 서빙 |
| `src/assets/` | 온보딩 3장(`onboarding_1~3.png`), 스플래시(`splash_mascot.png`, `splash_logo.png`), 가입 완료(`signup_complete.png`), OG 썸네일(`og-thumbnail.png` 1200×630), PWA 아이콘(`icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` 180×180) |
| `landing/` | 독립 랜딩페이지 원본. `build.cjs`가 `dist/landing.html` + `dist/landing/*`로 출력 |

---

## 3. 디자인 토큰

> 모든 값은 `src/app/globals.css`의 `@theme static`과 `:root`에 동일하게 선언되어 있다(2026-12-23 `2e30e9c` 기준).

### 3.1 컬러 — Semantic

| 토큰 | HEX | 코드에서 확인되는 주요 사용처 |
|---|---|---|
| `--color-primary` | `#845EB0` | 주 버튼·FAB·활성 탭·링크·아이콘, 선택 카테고리 배경, `[루틴]` 배지, 포커스 링 |
| `--color-on-primary` | `#FFFFFF` | primary 위 텍스트·아이콘, 달력 이벤트 글자, 선택 필터 글자 |
| `--color-primary-container` | `#EDE8F5` | 복용약 칩 배경, `[루틴]` 제외 배지 배경, 후보/선택 칩 배경, 드래그 중 카테고리 행 배경, 과별 기록 건수 pill, 스낵바 없는 안내 배너 |
| `--color-on-primary-container` | `#2A1550` | Card Active 제목, 복용약 제안 박스 라벨 |
| `--color-primary-soft` | `#F3EFFB` | 오늘 날짜 셀 배경, 채팅 힌트 배경, `검사결과 기록하기` 버튼 배경, `기록하기` 확인 버튼 배경, 마이크 변환 중 pill 배경 |
| `--color-background` | `#F7F5FB` | 앱 셸 배경, 풀스크린 오버레이 배경, 약관/내 데이터 관리 배경 |
| `--color-surface` | `#FFFFFF` | 카드/입력 표면, 상세 본문 카드, 채팅 composer 외곽, 카테고리 시트 입력칸 |
| `--color-surface-variant` | `#EDE8F3` | 카드/섹션 구분선(`HcDivider`, 카드 내부 divider), `HcHeader` neutral 테두리 |
| `--color-surface-container` | `#EDE8F5` | Card Active 배경, RecordPreview 배경, 뱃지 Neutral 배경, 과별 건강카드 칩 배경, `[간헐]` 배지 배경, 달력 주 구분선 |
| `--color-elevated-surface` | `#FFFFFF` | TopAppBar·GNB·바텀시트 배경, 입력칸 배경, 메뉴 드롭다운 배경 |
| `--color-chat-reply` | `#F4F2F7` | AI 안내/답변 말풍선 배경 |
| `--color-on-surface` | `#1A1220` | 기본 텍스트, 제목, 입력값 |
| `--color-on-surface-variant` | `#5B516B` | 보조 텍스트, 라벨, 비활성 탭 아이콘(`--color-icon-muted`와 동일 값), `전체` 필터 색 |
| `--color-on-surface-muted` | `#908AA0` | 3차 텍스트, placeholder성 안내, 삭제 아이콘 |
| `--color-outline` | `#DDD5E9` | 카드/입력 테두리(상세 본문 카드, 건강카드 편집 input), 체크박스 테두리 |
| `--color-outline-variant` | `#EDE8F3` | 구분선(`Div`, 시트 행 divider, 카드 border), 필터 기본 테두리, 메뉴 테두리, 필터/과별 카드 dashed 테두리 |
| `--color-error` | `#E53935` | 오류 텍스트·아이콘, 파괴적 항목(`회원탈퇴`, 메뉴 `삭제하기`), 녹음 중 강조, 문의 폼 경고 |
| `--color-on-error` | `#FFFFFF` | error 위 텍스트 |
| `--color-error-container` | `#FFDAD6` | 오류 박스 배경, 녹음 중 마이크 배경, `다시 시도` 버튼 배경 |
| `--color-on-error-container` | `#410002` | 오류 박스 텍스트 |
| `--color-inverse-surface` | `#2E2535` | Snackbar 배경 |
| `--color-inverse-on-surface` | `#EDE8F5` | Snackbar 메시지·액션 텍스트 |
| `--color-scrim` | `#000000` | 선언만 있음(실제 오버레이 스크림은 `rgba(0,0,0,0.32~0.4)` 인라인 사용) |
| `--color-accent` | `#E8956D` | 선언 토큰. 홈/캘린더 선택 강조는 `--color-secondary` 사용 |
| `--color-on-accent` | `#FFFFFF` | — |
| `--color-accent-container` | `#FAE6DC` | — |
| `--color-on-accent-container` | `#3D1407` | — |
| `--color-disabled-container` | `#EDE8F3` | 비활성 보내기 버튼 배경, 버튼 Disabled 배경 |
| `--color-on-disabled` | `#DDD5E9` | 비활성 아이콘·텍스트 |
| `--color-icon-muted` | `#5B516B` | GNB 비활성 탭, Card 날짜 |
| `--color-secondary` | `#E8956D` | 홈/캘린더 선택일 강조(배경 `secondary-container`, 상단선·날짜·일요일), `Badge Secondary` |
| `--color-secondary-container` | `#FAE6DC` | 선택일 셀 배경, `Badge Secondary` 배경 |

### 3.2 상태(Status) 토큰과 `등록됨` 배지

| 토큰 | HEX | 사용처 |
|---|---|---|
| `--color-success` | `#1F6E5E` | `HcHeader tone="success"` 배지 글자 — 기본 건강카드 `등록됨` |
| `--color-on-success` | `#FFFFFF` | — |
| `--color-success-container` | `#DDF2EC` | `HcHeader tone="success"` 배지 배경 |
| `--color-on-success-container` | `#0D3B34` | — |

**배지 색 구분 규칙 (2026-12-20 확정)**

| 표시 | 배경 | 글자 | 형태 |
|---|---|---|---|
| 기본 건강카드 `등록됨` (`HcHeader tone="success"`) | `--color-success-container` `#DDF2EC` | `--color-success` `#1F6E5E` | `padding 4px 12px`, radius 9999, 14/20 500 |
| 복용약 `[루틴]` (`data-med-badge="routine"`) | `--color-primary` `#845EB0` | `#fff` | `padding 2px 8px`, radius 9999, 12/18 700, 채움 |
| 복용약 `[간헐]` (`data-med-badge="occasional"`) | `--color-surface-container` `#EDE8F5` | `--color-on-surface-variant` `#5B516B` | 같은 치수, `1px solid --color-outline-variant` 테두리 |
| `미등록`·기타 `HcHeader` `neutral` | `--color-surface-container` | `--color-on-surface-variant` | `padding 4px 12px`, radius 9999, 14/20 500 |
| 과별 건강카드 `${n}개 과` (`tone="primary"`) | `--color-primary-container` | `--color-primary` | 동일 |
| `HcHeader hi`(내 진료 기록, `records.length > 0`) | `--color-primary-container` | `--color-primary` | 동일 |
| `Badge color="Neutral"` `예정` | `--color-surface-container` | `--color-on-surface-variant` | 12/16 500, `3px 8px`, radius 9999 |
| `Badge color="Primary"` `동의함` | `--color-primary-container` | `--color-primary` | 동일 |
| `Badge color="Secondary"` | `--color-secondary-container` | `--color-secondary` | 동일 |

### 3.3 카테고리 컬러 6종과 매핑 규칙

`src/app/globals.css` 토큰 6종:

| 토큰 | HEX | 이름 |
|---|---|---|
| `--color-category-gynecology` | `#E8956D` | 부인과(여성 건강) |
| `--color-category-internal` | `#6E96D8` | 내과(일상·증상) |
| `--color-category-thyroid` | `#60BFCA` | 갑상선·내분비(검사·치료) |
| `--color-category-dental` | `#9E7CD6` | 치과(치과·교정) |
| `--color-category-dermatology` | `#E4AD5F` | 피부·기타 |
| `--color-category-body` | `#72C47A` | 기타/신체 |

**기본 카테고리 4종 매핑 (`src/App.tsx` `CAT_COLORS`, `DEFAULT_CAT_LIST`)**

| 카테고리명 | 연결 토큰 | HEX |
|---|---|---|
| `일상·증상` | `var(--color-category-internal)` | `#6E96D8` |
| `여성 건강` | `var(--color-category-gynecology)` | `#E8956D` |
| `치과·교정` | `var(--color-category-dental)` | `#9E7CD6` |
| `검사·치료` | `var(--color-category-thyroid)` | `#60BFCA` |

- 색 결정은 `catColor(cat)` = ① 사용자가 저장한 `catList`의 `color` → ② `CAT_COLORS[cat]` → ③ `var(--color-primary)`.
- `catList` 초기값은 `localStorage['healstory.categories']`에서 복원(`loadCatList()`, 깨진 값이면 기본 4종). 색·순서·추가는 CatSheet에서 바꾸고 `updateCatList()`가 상태 변경과 같은 시점에 저장한다.
- `CategoryFilterBar`는 `전체`(색 `var(--color-on-surface-variant)`) 다음에 `catList` 순서 그대로 렌더한다. 별도 고정 배열은 없다(구 `CAL_ROW1/CAL_ROW2` 제거됨, `calCatExpanded` 상태는 선언만 남아 미사용).
- **카테고리 추가/편집 팔레트**
  - `CatSheet`의 `CAT_PALETTE` 8색: `#E8956D`, `#D96B6B`, `#845EB0`, `#6E96D8`, `#60BFCA`, `#72C47A`, `#E4AD5F`, `#A0A0B0` (선택 시 36×36 원, 3px 테두리 + outline 2px)
  - `CategoryEditor`(카탈로그 컴포넌트)의 6색: `--color-category-gynecology`, `-internal`, `-dental`, `-dermatology`, `-thyroid`, `-body`
- 레거시 `styles.css`의 이벤트 클래스 `.sage`(#72c47a), `.rose`(#e8956d / `#c4623c`), `.blue`(#6e96d8 / `#5a7ec0`), `.ochre`(#e4ad5f / `#c4863e`)는 현재 `App.tsx`에서 쓰지 않는다.

### 3.4 런타임 단축 별칭

`src/styles.css`가 먼저 단축 변수를 선언하고, `src/app/globals.css` `:root` 마지막 블록이 토큰 별칭으로 덮는다(최종 적용값은 우측).

| 별칭 | `styles.css` 초기값 | `globals.css` 최종값 |
|---|---|---|
| `--primary` | `#845eb0` | `var(--color-primary)` → `#845EB0` |
| `--primary-soft` | `#ede8f5` (모바일 블록 재선언) | `var(--color-primary-soft)` → `#F3EFFB` |
| `--bg` | `#f7f5fb` | `var(--color-background)` → `#F7F5FB` |
| `--surface` | `#fff` → 모바일 블록 `#f7f5fb` | `var(--color-elevated-surface)` → `#FFFFFF` |
| `--text` | `#191c1a` | `var(--color-on-surface)` → `#1A1220` |
| `--muted` | `#5b5e6b` | `var(--color-on-surface-variant)` → `#5B516B` |
| `--border` | `#d9dfda` | `var(--color-outline)` → `#DDD5E9` (globals 주석에는 `#DDE0E9`로 적혀 있으나 실제 토큰 값은 `#DDD5E9`) |
| `--error` | `#a33838` | `var(--color-error)` → `#E53935` |
| `--sage` | `#72c47a` | `var(--color-category-body)` → `#72C47A` |
| `--rose` | `#e8956d` | `var(--color-category-gynecology)` → `#E8956D` |
| `--blue` | `#6e96d8` | `var(--color-category-thyroid)` → `#60BFCA` |
| `--ochre` | `#e4ad5f` | `var(--color-category-dermatology)` → `#E4AD5F` |

### 3.5 토큰 밖 하드코딩 색상

실제 `src/App.tsx`·`src/components/*.tsx`에 HEX/rgba로 직접 들어간 값들(토큰 미사용). 새 화면에서는 토큰을 우선하고, 아래는 코드 사실 확인용으로만 기록한다.

| 값 | 위치 | 용도 |
|---|---|---|
| `#B5A0CF` | `index.html` `theme-color`, 스플래시 배경 | 브라우저 상단색, 스플래시 |
| `#909090` | `FloatInput` 테두리, `authInput`·`authGhostBtn` 테두리 | 로그인/가입 입력칸 |
| `#c0b8cc` | 약관 체크박스 미체크 테두리 | `TermsView` |
| `#c9c4d0` | 약관 동의 설정 토글 OFF 트랙 | `ConsentSettingsScreen` |
| `#f3eff8`, `#64576e`, `#25232a`, `#514a59`, `#f7f7f7`, `#59575d`, `#d8d7da`, `#635f67`, `#ebebeb`, `#ffffff` | `ProfileScreen`(MY) | 프로필 요약 카드·저장 위치 카드·섹션 제목·PRow |
| `#5b6fa6`, `rgba(91,111,166,0.12)` | — | 구 `StorageSelectView` 제거(STEP 2 온보딩 마지막 장으로 통합)로 2026-12-21 코드에서 삭제됨 |
| `#141414` | 홈 FAB 첫 방문 힌트 말풍선 | `기억나는 내용을 남겨보세요` |
| `#BDBDBD` | `OnboardingView` 비활성 도트 | 인디케이터 |
| `#D96B6B`, `#A0A0B0` | `CAT_PALETTE`, `CONFETTI_ITEMS` | 카테고리 팔레트·가입 완료 색종이 |
| `#f0f0f0` | 홈 `SectionDivider` | 오늘의 기록 ↔ 다가오는 일정 구분선 |
| `rgba(0,0,0,0.32 / 0.4 / 0.45 / 0.9)` | Dialog·BottomSheet·시트 스크림, 오류 상세 모달, 사진 뷰어 | 스크림 |
| `rgba(255,255,255,0.72 / 0.5)` | 스플래시 태그라인·로딩 문구 | 스플래시 |

### 3.6 타이포그래피 토큰

**폰트**: `--font-sans: "Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`. `globals.css`가 jsDelivr Pretendard Variable과 Material Symbols Rounded를 `@import`한다. `body`는 `font-family: var(--font-sans)`, `font-feature-settings: "kern" 1`, `-webkit-font-smoothing: antialiased`, `line-height: 1.4`(= `*{line-height:inherit}`). `styles.css`가 `html{font-size:14px}`, `body{font-size:1rem;line-height:1.6}`를 정의하지만 `globals.css`의 `body` line-height 1.4가 나중에 적용된다. `styles.css` 상단 레거시 규칙: `h1{font-size:1.875rem;font-weight:650;letter-spacing:-1.25px;line-height:1.4}`, `h2{1.125rem;650;-.5px}`, `h3{1rem;600}`, `small{display:block}`.

| 토큰 그룹 | 크기 | 행간 | 굵기 | 유틸리티 클래스 |
|---|---|---|---|---|
| display-large | 32px | 40px | 700 | `.type-display-large` |
| display-medium | 28px | 36px | 700 | `.type-display-medium` |
| display-small | 24px | 32px | 700 | `.type-display-small` |
| headline-large | 24px | 32px | 700 | `.type-headline-large` |
| headline-medium | 20px | 28px | 700 | `.type-headline-medium` |
| headline-small | 18px | 26px | 700 | `.type-headline-small` |
| title-large | 18px | 26px | 500 | `.type-title-large` |
| title-medium | 16px | 24px | 500 | `.type-title-medium` |
| title-small | 14px | 20px | 500 | `.type-title-small` |
| body-large | 16px | 24px | 400 | `.type-body-large` |
| body-medium | 14px | 20px | 400 | `.type-body-medium` |
| body-small | 12px | 16px | 400 | `.type-body-small` |
| label-large | 14px | 20px | 500 | `.type-label-large` |
| label-medium | 12px | 16px | 500 | `.type-label-medium` |
| label-small | 11px | 16px | 500 | `.type-label-small` |

**화면 코드에서 실제로 쓰는 대표 조합** (인라인 스타일 기준)

| 용도 | 크기/행간 | 굵기 | 예시 |
|---|---|---|---|
| 온보딩/가입 완료 큰 제목 | 24 / 34 또는 32 | 700 | `OnboardingView` 24/34, `SignupCompleteView` 24/32 |
| MY 요약 이름 | 23 / — | 700 | `ProfileScreen` |
| 화면 큰 제목·시트 제목 | 20 / 28 | 700 | 캘린더 월, 건강카드 빈 상태 h2, `RecordGroupSheet`·`SpecialtyCardSheet` 제목, `chatStep` preview 제목 |
| 섹션 제목·날짜 헤더 | 18 / 26 | 700 또는 500 | 홈 `formatHeaderDate` 18/26 700, `SH` title-medium 16/24 500, 시트 행 이름 16/24 600 |
| 본문/입력 | 16 / 24 | 400~600 | 본문, `RecordEditField`, `FloatInput` input, `ChatComposer` input |
| 보조 정보·라벨 | 14 / 20 | 400~600 | 서브타이틀, 필터 라벨 16/24 500(외형 32), 메뉴 항목 14/20 500 |
| 작은 보조 | 13 / 18~22 | 400~600 | 시트 안내, secondary 버튼, 배지 캡션 |
| 최소 캡션 | 12 / 16~18 | 400~700 | `Badge`, `[루틴]`/`[간헐]` 배지, `[복용약]` 안내, 만료 안내 |

> 타이포 토큰 15종이 모든 인라인 크기를 대체하지는 않는다. 화면 코드는 위 조합을 직접 인라인으로 쓰는 곳이 많고, `RecordPreview`·`DetailOverlay` 등 일부는 `var(--text-*-size)` 토큰을 직접 참조한다.

### 3.7 간격 토큰

| 토큰 | 값 | 주 사용처(코드 기준) |
|---|---|---|
| `--spacing-none` | `0px` | — |
| `--spacing-2xs` | `2px` | `ListItem` 제목↔부제목 gap |
| `--spacing-xs` | `4px` | 필터 아이콘 gap, 미트볼 메뉴 위치(top/right), 메뉴 패딩, 첨부 간격 |
| `--spacing-sm` | `8px` | 카드 gap, 버튼 아이콘 gap, 채팅 actions gap, TopAppBar 좌우 패딩 |
| `--spacing-md` | `12px` | `RecordField` 라벨↔값, 입력 패딩, `Hc` 카드 내부 gap, 필터 pill 패딩 |
| `--spacing-lg` | `16px` | 화면 좌우 여백(인라인 `16`), 카드 패딩, `DetailOverlay` 본문 패딩, `Title` gap |
| `--spacing-xl` | `24px` | 버튼 좌우 패딩, `hcCard` 패딩, `Dialog` 패딩 |
| `--spacing-2xl` | `32px` | 바텀시트 핸들 폭 기준(컴포넌트 `BottomSheet` Category 32px) |
| `--spacing-3xl` | `48px` | 미트볼 겹침 방지 우측 여백(`RecordField` 날짜 행), 최소 터치 기준 |
| `--spacing-4xl` | `64px` | `TopAppBar` 최소 높이(64px) 기준 |
| `--spacing-inset-compact` | `3px` | `Badge` 상하 패딩 |
| `--spacing-inset-chip` | `7px` | 선언만 있음 |
| `--spacing-inset-control` | `14px` | `RecordFab` 상하 패딩, `ListItem` 상하 패딩 |

### 3.8 라운딩 토큰

| 토큰 | 값 | 주 사용처(코드 기준) |
|---|---|---|
| `--radius-none` | `0px` | — |
| `--radius-xs` | `4px` | `CalendarEvent` |
| `--radius-sm` | `8px` | `CategoryFilter` 외형(8px), `Snackbar`, 메뉴 항목 radius(8px) |
| `--radius-md` | `12px` | `RecordReviewActions` 버튼, `RecordEditField`, `RecordField` 입력, 미트볼 메뉴, `검사결과 기록하기` 버튼, 드래그 중 카테고리 행 |
| `--radius-lg` | `16px` | `RecordPreview`, `ListItem` 카드 컨테이너, `hcCard`, 상세 본문 카드, 약관 안내 카드 |
| `--radius-xl` | `28px` | `Dialog`(28px) |
| `--radius-2xl` | `32px` | 선언만 있음 |
| `--radius-full` | `9999px` | `Button`·`RecordFab`·`Chip`·`Badge`, 필터 pill(외형 제외), 달력 오늘 원, 스와치, FAB |

> 바텀시트는 토큰 대신 인라인 `24px 24px 0 0`(시트 상단), `RecordGroupSheet`·`SpecialtyCardSheet`·`CatSheet` 모두 24px. `BottomSheet` 컴포넌트도 24px. 카테고리 추가 모달 내부 버튼은 radius `14px`, 입력은 `12px`. `FloatInput`은 radius `4px`.

### 3.9 그림자·모션

**그림자** — 토큰화된 shadow 변수는 `globals.css`에 없다. 코드에 직접 쓰인 값:

| 값 | 위치 |
|---|---|
| `0 8px 24px rgba(0,0,0,0.18)` | `RecordGroupSheet`, `SpecialtyCardSheet` 바텀시트 |
| `0 6px 20px rgba(0,0,0,0.16)` | 기록 상세 미트볼 드롭다운 메뉴 |
| `0 6px 18px rgba(0,0,0,0.18)` | 카테고리 드래그 중 행 |
| `0 8px 32px rgba(0,0,0,0.2)` | 채팅 오류 상세 모달 |
| `0 1px 3px rgba(0,0,0,0.25)` | 동의 설정 토글 썸 |
| `0px 3px 4px rgba(0,0,0,0.14)` | `Snackbar` |
| `0px 8px 12px rgba(0,0,0,0.16)` | `BottomSheet`(Category 외) |
| `0 15px 60px #2a155014`, `0 8px 30px #2a155014` | 레거시 `styles.css` `.dialog`, `.toast` |

**모션** (`globals.css`):

- `@keyframes spin { to { transform: rotate(360deg); } }` — 로딩 스피너(`snackbar`/마이크 변환/`BottomSheet` Loading 등)
- `@keyframes pulse { 0%,100% {opacity:1; transform:scale(1)} 50% {opacity:.45; transform:scale(.8)} }` — 녹음 중 점(`data-mic-dot`, `1.1s ease-in-out infinite`)
- `SignupCompleteView` 인라인 키프레임: `confettiFall`, `mascotPop 0.7s cubic-bezier(0.34,1.56,0.64,1)`, `fadeUp 0.5s ...`
- `styles.css`: `button{transition:background .15s,color .15s,border-color .15s}`, `@media(prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}`

### 3.10 뷰포트(`--app-vh`)·앱 최대 폭(`--app-max-w`)·안전영역·반응형 기준

**`src/app/globals.css`(2026-12-23 `af7f3d1` 기준)**:

```css
:root { --app-vh: 100vh; }
@supports (height: 100dvh) { :root { --app-vh: 100dvh; } }

:root { --app-max-w: 100%; }
@media (min-width: 600px) { :root { --app-max-w: 640px; } }
```

- **앱 최대 폭 토큰 `--app-max-w`**: 600px 미만은 화면 꽉 찬 `100%`, 600px 이상(태블릿·PC)은 `640px` 중앙 배치. 390px 고정 셸·`maxWidth: 390`/`430` 인라인 값은 전부 `var(--app-max-w)`로 통일됐다. 기준은 `docs/design-system/responsive-readability.md`(아래 ‘반응형·가독성 기준’).
- `index.html` viewport: `width=device-width,initial-scale=1,viewport-fit=cover`.
- 앱 셸(`shell`): `width:100%; maxWidth:var(--app-max-w); margin:0 auto; minHeight:var(--app-vh); backgroundColor:var(--color-background); display:flex; flexDirection:column; fontFamily:var(--font-sans); position:relative`.
- 스크롤 영역(`scrollArea`): `flex:1; overflowY:auto; paddingBottom:160` (FAB·GNB 아래 여백 확보).
- 고정 하단(`fixedBottom`): `position:fixed; bottom:0; left:50%; transform:translateX(-50%); width:100%; maxWidth:var(--app-max-w); zIndex:40` → GNB.
- FAB 래퍼(`fabWrap`): `position:fixed; bottom:calc(96px + env(safe-area-inset-bottom)); right:max(16px, calc((100% - var(--app-max-w)) / 2 + 16px)); zIndex:41; display:flex; flexDirection:column; alignItems:flex-end`.
- 풀스크린 오버레이 공통(`AllRecordsOverlay`·`ChatOverlay`·`DetailOverlay`·`DataManagementScreen`·`SupportScreen`·`ConsentSettingsScreen`·`PolicyOverlay`·`ManualInputOverlay`·`CommonInfoOverlay` 등): `position:fixed; inset:0; maxWidth:var(--app-max-w); margin:0 auto; display:flex; flexDirection:column; fontFamily:var(--font-sans)`.
- 바텀시트(`RecordGroupSheet`·`SpecialtyCardSheet`·`UndatedSheet`·`CatSheet`·`CatSheet 추가 모달`): 루트 `position:fixed; inset:0; display:flex; justifyContent:center; alignItems:flex-end` + 본체 `position:relative; width:100%; maxWidth:var(--app-max-w); boxSizing:border-box`(좌우 꽉 차게 flex 중앙 정렬, `left:50%; translateX(-50%)` 오프셋 제거 — 2026-12-21 `cd9e894`). `CatSheet` 레이어는 `pointerEvents:'none'` 레이어 안 시트만 `pointerEvents:'auto'`.
- **안전영역**: `TopAppBar` `paddingTop: calc(var(--spacing-sm) + env(safe-area-inset-top))`, `GNB` `height: calc(80px + env(safe-area-inset-bottom))` + `paddingBottom: env(safe-area-inset-bottom)`, 채팅 `ChatComposerFilled` 래퍼 `paddingBottom: calc(var(--spacing-lg) + env(safe-area-inset-bottom))`, 하단 CTA·바텀시트(`paddingBottom:'env(safe-area-inset-bottom)'`)·스플래시·가입 완료 버튼·`AllRecordsOverlay` 목록 하단(`calc(24px + env(safe-area-inset-bottom))`)에서 사용. `60대`와 무관하게 항상 적용.
- 키보드 대응: `OnboardingView`·`TermsView`·`SignupView`·`GoogleSignupView`는 `height:var(--app-vh); maxHeight:var(--app-vh); minHeight:0; flexDirection:column; overflow:hidden` 루트 안에서 본문 `flex:1; minHeight:0; overflowY:auto`, CTA `flexShrink:0`. `LoginView`는 `height:var(--app-vh); maxHeight:var(--app-vh); overflowY:auto` + 내부 `position:relative; minHeight:700`. `FloatInput` 래퍼 `minHeight:56; flexShrink:0`.
- 320px 좁은 화면: 인증 버튼 좌우 16px 유연화(`left:16` 고정 폭 대신 `width:100%` 기반), 채팅 말풍선(`maxWidth:'80%'`)·미리보기 컴포넌트 고정폭 완화(`RecordPreview`·`ChatMessageGuide` `maxWidth:'100%'`, `ChatMessageUser` `width:'100%'; maxWidth:320`).

**반응형·가독성 기준 (`docs/design-system/responsive-readability.md`, 2026-10-03 — 현재 유효 규칙 이관분)**

| 가용 너비 | 설계 그리드 | 배치 |
|---|---|---|
| 600dp 미만 | 4열 / 좌우16 / gutter16 | 한 열 중심, 하단 탐색 |
| 600~839 | 8열 / 좌우24 / gutter16 | 읽기 영역 최대 640, 중앙 배치 |
| 840 이상 | 12열 / 좌우32 / gutter24 | 높이와 콘텐츠가 충분하면 목록+상세 |

- 기본 360, 검수 320/360/390/412. 분기 기준은 기기 이름·물리 해상도가 아니라 **현재 사용 가능한 창 너비**. 회전·분할 화면도 고려. 높이는 고정하지 않는다. 시스템 상태바·제스처 영역은 런타임 inset을 사용. 이전 390×844·안전영역 44/34 고정 스펙은 폐기.
- **글자·밀도**: 본문·입력 16/24, 주요 건강정보 18/28, 보조 14/20, 버튼 16/24, 섹션 제목 20/28, 화면 제목 24/32. 새 화면에 11~12 라벨을 도입하지 않는다. 약 이름·용량·검사 결과·날짜는 보조 크기로 낮추지 않는다. 사용자 글자 확대를 유지하고 자동 축소·고정 높이로 본문을 자르지 않는다.
- **캘린더**: 7열 날짜 터치영역 48을 확보하려면 가용 너비 **336px** 이상 필요. 달력 그리드는 본문 4열과 독립이며 필요할 때 수평 본문 여백을 벗어나 화면 폭을 쓴다. 336px 미만 또는 글자 확대 시 일정 목록을 기본으로 제공하고 월 탐색은 별도로 유지. 상세 제목은 선택일 목록에서 확인.
- **채팅**: 입력창은 키보드 위에 유지, 대화는 스크롤. 입력·전송·사진 첨부 접근 가능. 긴 메시지 줄바꿈.
- **건강카드**: 공통 병력·약·이번 질문부터 보여주고 상세 펼치기. 중요한 값을 말줄임하지 않는다.
- **검사 표**: 가용 폭이 부족하거나 큰 글씨이면 항목별 세로 목록 우선. 비교가 필요한 표는 가로 스크롤 허용. 글자 축소 금지.
- **버튼**: 최소 터치 48, **주요 동작 최소 높이 56 권장**. 긴 라벨과 확대 시 줄바꿈·세로 쌓기. 최솟값을 고정 높이로 사용하지 않는다.
- **탭**: 글자 확대에 따라 높이가 늘어날 수 있게 한다. 아이콘만 남기는 방식으로 라벨을 제거하지 않는다.
- **검수**: 320/360/390/412 너비 × 글자 **100/150/200%**, 밝은/어두운 테마, 긴 한국어·약 이름·날짜 기간·키보드·회전 확인. 사용자 실기기 검수는 별도. (근거: Android 그리드/단위, 최소 48dp 터치, Android 14 글자 확대 200%, 창 너비 분류 — 원문 출처는 `responsive-readability.md` 2026-10-03 확인분)

---

## 4. 규격 요약 — 타이포·간격·라운딩·터치 타깃

### 4.1 터치 타깃·높이 (코드 실측값)

| 요소 | 크기/높이 | 비고 |
|---|---|---|
| `TopAppBar` 아이콘 버튼 (`IconBtn`) | 48×48 | `aria-label` 필수(뒤로가기/닫기/설정/더 보기/actionLabel) |
| `TopAppBar` 텍스트 액션(`trailingLabel`) | 높이 48, 좌우 패딩 24 | 16/24 500 primary |
| `TopAppBar` Root 최소 높이 | 64 | 좌 패딩 16 / 우 패딩 8 / 상하 8 |
| `GNB` | 전체 높이 80, 탭 항목 `height:100%` | 아이콘 24, 라벨 14/20 500, gap 4 |
| `RecordFab` | 패딩 14(상하)·24(좌우), 텍스트 16/24 500 | 기본 높이 52(토큰 `componentTokens` 기준), `radius-full` |
| `CategoryFilter` | 터치 래퍼 48, 시각 외형 32 | 외형 `padding 4px 8px`, `radius-sm` 8, 라벨 16/24 500 |
| `Button` | 높이 48, 좌우 패딩 24 | `radius-full`, 14/20 500 |
| `Chip` | 높이 48, 패딩 12/16 | `radius-full`, 14/20 500 |
| `RecordReviewActions` | 높이 48 | 취소 minWidth 64 / 수정하기·기록하기 minWidth 96, 패딩 0 12, `radius-md` 12 |
| `Picker 필터(캘린더 상단)` | `CategoryFilter` 48 래퍼 | 한 줄 가로 스크롤(`CategoryFilterBar`) |
| `Dialog` 액션 | 높이 48, 패딩 0 12 | 우측 정렬, gap 8 |
| `Snackbar` 액션 | 88×48 | 14/20 500 |
| `ListItem` | `minHeight:52`, 패딩 14×16 | ※ `design.md` 표(74)·`tokens.ts`(74)와 다름 → [11장](#11-코드-vs-기존-문서-차이) |
| `RecordGroupSheet` 행·닫기 | 행 `minHeight:48`, 닫기 48×48 | 월 그룹은 텍스트 헤더 |
| `SpecialtyCardSheet` | 닫기 48×48, 과 선택 pill `minHeight:44`, 추천 칩 `minHeight:40`, 입력/추가 44 | 바텀시트 `maxHeight:88vh` |
| `CommonInfoOverlay` 입력/추가 | 44 | 편집 행은 `padding 8px 12px` |
| `CatSheet` 행 버튼 | 삭제 44×48, 드래그 핸들 44×48 | 시트 닫기 버튼 40×40(예외) |
| `FloatInput` | 래퍼 56 (height/minHeight 56, `flexShrink:0`) | 비밀번호 눈 버튼 48×54(`minWidth/minHeight:44`) |
| 채팅 `Composer` 버튼 | add / mic / send 각 48×48 | 마이크·보내기 래퍼 `data-composer-actions` `gap:8` |
| 채팅 힌트 닫기 | 48×48 | `aria-label="힌트 닫기"` |
| 채팅 `AI 없이 직접 입력하기` 칩 | `minHeight:36`, 패딩 0 12, pill | 입력창 바로 위 우측 정렬, `greeting` 단계에서만 (`data-manual-entry-chat`). 홈의 떠 있던 `직접 입력하기` 버튼은 2026-12-23 제거(채팅 안 칩만 유지) |
| 채팅 `처음 질문으로` 칩 | `minHeight:36`, 패딩 0 12, pill | 대화 메시지 보존한 챁 스타터 4개 복귀(`data-chat-back-starters`, `restart_alt` 16px, `primary-container` + `primary` 1px) |
| 빈 날짜 스타터 버튼 (`EmptyDatePrompt`) | `minHeight:48`, 패딩 8 12, radius 12 | `data-empty-starter={chip}` 4개 세로 배치, 폭 100%, 15/22 500 primary |
| 전체 기록 오버레이 탭 / 카테고리 칩 / 더 보기 | 탭 `minHeight:44`, 카테고리 칩 `minHeight:36`, 더 보기 `minHeight:48` | `AllRecordsOverlay` (`data-all-records-tab` 등) |
| 전체 기록 행 (`data-all-records-item`) | `minHeight:56`, 패딩 12 14, radius 12 | 제목 16/24 500 + 메타 14/20 |
| 캘린더 `전체 기록 더보기 (N건)` | `minHeight:48`, radius 12 | `data-all-records-open`, 15/600 primary |
| 홈 `날짜 미확인 N건 · 날짜 정하기` | `minHeight` — 캘린더/홈 `data-undated-home` 버튼 (미확인 기록 있을 때만) | 누르면 `UndatedSheet` |
| 마이크 사용 안내 모달 버튼 | 확인 `height:44`, 취소 `height:36` | `data-mic-notice-confirm` / `data-mic-notice-dismiss`, z 95 |
| 인라인 AI 동의 카드 버튼 | `height:44`, pill | `data-inline-consent-agree` (`지금 동의하고 바로 정리하기`) |
| 백그라운드 초안 배너 버튼 | `height:40`, 패딩 0 14 | `data-pending-draft-open` (`등록할까요?`) |
| 홈 `검사결과 기록하기` | 높이 48, `radius-md` 12 | `primary-soft` + `primary` 1px |
| 상세 미트볼 | 48×48 | 카드 `top/right:4` |
| 상세 메뉴 항목 | 높이 48 | `role="menuitem"` |
| 약관 동의 토글 | 56×48 | 트랙 48×28, 썸 22×22 |
| 약관 `보기` 버튼 | `minWidth/minHeight:48` | |
| 온보딩 `건너뛰기` | `minHeight:44` | |
| 온보딩 마지막 장 저장 선택 CTA | 높이 48 (`이 기기에 저장하고 시작하기` primary pill / `계정으로 저장하기` 1px #909090 outline pill) | `data-onboarding-device` / `data-onboarding-account`, 안내 13/18 |
| 약관/가입 하단 CTA | 52(`Terms`·`Signup` 계열), 온보딩 `다음`/`시작하기` 48 | 폭 100%, pill |
| `CatSheet` 추가 모달 버튼 | 높이 52, radius 14 | |
| `SupportScreen` 버튼 | 메인 52, 제출 56, 완료 56 | 폭 100%, pill |
| 모바일 전역 규칙(`styles.css`) | `button{min-height:36px;min-width:36px}`, `input,select,textarea{min-height:44px;font-size:1rem!important}`, `.primary,.outline{min-height:44px}`, `.filter,...{min-height:32px;min-width:32px}` | 인라인 스타일이 우선 적용되어 실제 컴포넌트는 위 표 값 사용 |

### 4.2 화면 여백

- 앱 셸 좌우 기본 16px(인라인 `padding: '16px'` / `paddingLeft:16, paddingRight:16`), 상세·채팅·시트 내부도 16px.
- 카드 간격 8~16px: 홈 오늘의 기록 카드 stack `gap:8`, 건강카드 섹션 `gap:16`, `hcCard` 내부 `gap:16`.
- 바텀시트 헤더: 핸들 영역 `padding '12px 0 0'`, 헤더 `padding '8px 16px 0'`, 부제 `padding '2px 16px 8px'`.

### 4.3 텍스트 규칙

- 라벨·버튼은 중앙 정렬, 본문·설명은 좌측 정렬(코드 전반).
- 긴 제목은 `overflow:hidden; textOverflow:ellipsis; whiteSpace:nowrap` 또는 `wordBreak:'break-word'`/`whiteSpace:'pre-wrap'`.
- `input`/`textarea`는 `font:inherit`, `:focus-visible` 레거시 아웃라인 2px primary(`styles.css`), 인라인 입력은 `outline:'none'`으로 자체 포커스 스타일.

---

## 5. 공용 컴포넌트 명세

### 5.0 전체 목록 (`src/components/`, `index.ts` export 기준)

| 컴포넌트(파일) | App.tsx에서 사용 | 요약 |
|---|---|---|
| `TopAppBar` (`TopAppBar.tsx`) | ✅ | Root/Back/Close 상단바, `hideAction`·`actionIcon`·`actionLabel`·`trailingLabel` |
| `GNB` (`GNB.tsx`) | ✅ | 하단 탭 4개 (`Home`/`Calendar`/`HealthCard`/`Profile`) |
| `RecordFab` (`RecordFab.tsx`) | ✅ | `기록하기` pill FAB |
| `CategoryFilter`, `CategoryFilterBar` (`CategoryFilter.tsx`) | ✅ (`CategoryFilterBar`) | 카테고리 필터 칩 / 카테고리 목록 렌더 바 |
| `Badge` (`Badge.tsx`) | ✅ | Primary/Secondary/Neutral pill 배지 |
| `Snackbar` (`Snackbar.tsx`) | ✅ | 하단 토스트(z 95) |
| `Dialog` (`Dialog.tsx`) | ✅ | Confirm/Destructive 다이얼로그(z 60) |
| `Card` (`Card.tsx`) | ✅ | 홈 기록 카드(Default/Active/Empty) |
| `ListItem` (`ListItem.tsx`) | ✅ | 행 목록(트레일링 Chevron/Badge) |
| `RecordPreview` (`RecordPreview.tsx`) | ✅ | 저장 전 AI 정리 카드 |
| `RecordReviewActions` (`RecordReviewActions.tsx`) | ✅ | 취소·수정하기·기록하기 3버튼 |
| `RecordField` (`RecordField.tsx`) | ✅ | 라벨–값 행(상세 보기) |
| `RecordEditField` (`RecordEditField.tsx`) | ✅ | 라벨+입력/텍스트영역(수정·수동 입력) |
| `ChatComposerFilled` (`ChatComposerFilled.tsx`) | ✅ | 채팅 입력바(값 있음/마이크/보내기/힌트) |
| `ChatComposerEmpty` (`ChatComposerEmpty.tsx`) | 카탈로그 | 빈 채팅바(placeholder + 비활성 보내기) |
| `ChatIconControl` (`ChatIconControl.tsx`) | 카탈로그 | 48×48 아이콘 버튼 |
| `ChatMessageUser` (`ChatMessageUser.tsx`) | 카탈로그 | 사용자 말풍선 |
| `ChatMessageGuide` (`ChatMessageGuide.tsx`) | 카탈로그 | 안내 텍스트 블록 |
| `RecordAttachment` (`RecordAttachment.tsx`) | 카탈로그 | 첨부 파일 행 |
| `Chip` (`Chip.tsx`) | 카탈로그 | Default/Selected/Disabled 칩 |
| `Button` (`Button.tsx`) | 카탈로그 | primary/outlined/text 버튼 |
| `InputField` (`InputField.tsx`) | 카탈로그 | Filled/Outlined 입력 필드 |
| `BottomSheet` (`BottomSheet.tsx`) | 카탈로그 | 기본/Loading/Error/Category 바텀시트(z 50) |
| `Table` (`Table.tsx`) | 카탈로그 | 검사 결과 표(Default/Empty/Loading/Error) |
| `CategoryEditor` (`CategoryEditor.tsx`) | 카탈로그 | 카테고리 추가 편집기(Empty/Ready/Duplicate) |
| `CategoryManagementAddedExample` (`CategoryManagementAddedExample.tsx`) | 카탈로그 | 카테고리 관리 예시 |
| `CalendarCell` (`CalendarCell.tsx`) | 카탈로그 | 48×52 날짜 셀 |
| `CalendarEvent` (`CalendarEvent.tsx`) | 카탈로그 | 56×24 일정 pill |
| `CalendarDaySolarAndLunar` (`CalendarDaySolarAndLunar.tsx`) | 카탈로그 | 양력·음력 날짜 |
| `HealthCardShell` (`HealthCardShell.tsx`) | 카탈로그 | 건강카드 헤더+본문+자세히 보기 틀 |
| `HealthMenstrualPeriod` (`HealthMenstrualPeriod.tsx`) | 카탈로그 | 생리 기간 컴포넌트 |
| `HealthLabResult` (`HealthLabResult.tsx`) | 카탈로그 | 검사 수치 |
| `HealthMedication` (`HealthMedication.tsx`) | 카탈로그 | 복용약 |
| `HealthConditionHistory` (`HealthConditionHistory.tsx`) | 카탈로그 | 병력 흐름 |
| `HealthSymptomChanges` (`HealthSymptomChanges.tsx`) | 카탈로그 | 증상 변화 |
| `HealthMedicationReaction` (`HealthMedicationReaction.tsx`) | 카탈로그 | 약 반응 |
| `Icon` (`_Icon.tsx`) | — | 아이콘 래퍼 |

> 현재 프로덕션 화면(`src/App.tsx`)은 위 표에서 ✅한 컴포넌트 + `App.tsx` 내부에서 직접 구현한 `HcHeader`, `HcBtn`, `HcDivider`, `RecordRow`, `SH`, `Empty`, `FloatInput`, `PRow`, `ToggleSwitch`, `ViewDocBtn`, 시트/오버레이 JSX를 사용한다. `BottomSheet` 컴포넌트는 카탈로그용이고, 실제 `RecordGroupSheet`·`SpecialtyCardSheet`·`CatSheet`는 App 내부 JSX다.

### 5.1 TopAppBar — `src/components/TopAppBar.tsx`

- 타입: `type?: 'Root' | 'Back' | 'Close'`.
- 컨테이너: `minHeight:64`, `paddingLeft`: Root `var(--spacing-lg)` 16 / Back·Close `var(--spacing-sm)` 8, `paddingRight:8`, `paddingTop: calc(var(--spacing-sm) + env(safe-area-inset-top))`, `paddingBottom: var(--spacing-sm)`, `gap:8`, `backgroundColor:var(--color-elevated-surface)`.
- 좌측 아이콘(`!isRoot`): `IconBtn` 48×48, `arrow_back`(aria `뒤로가기`) / `close`(aria `닫기`), `onNavigate` 없으면 `cursor:default`.
- 제목: `flex:1`, 18/26 500 `--color-on-surface`, 말줄임 1줄.
- 우측:
  - `hideAction === true` → 아무것도 렌더하지 않음.
  - `trailingLabel` → 높이 48, 좌우 패딩 24, 16/24 500 primary 텍스트 버튼.
  - 기본값 → `IconBtn` 48×48, 아이콘/라벨은 `actionIcon ?? (isRoot ? 'settings' : 'more_vert')`, `actionLabel ?? (isRoot ? '설정' : '더 보기')`.
- **현재 앱 적용 원칙**
  - 메인 `TopAppBar type="Root"`: `hideAction={screen !== 'calendar'}`. 타이틀 `{home:'Healstory', calendar:'캘린더', healthcard:'건강카드', profile:'MY'}`. 캘린더만 `actionIcon="tune"`, `actionLabel="카테고리 관리"`, `onAction` → CatSheet.
  - 모든 `type="Back"` 서브화면(`CommonInfoOverlay`, `DataManagementScreen`, `SupportScreen` 3단계, `ChatOverlay`, `PolicyOverlay`, `DetailOverlay`, `ManualInputOverlay`, `ConsentSettingsScreen`)은 `hideAction`을 넘겨 헤더 빈 미트볼이 없다.
  - 헤더 액션 대신 기록 수정·삭제는 `DetailOverlay` 본문 카드 안 미트볼 메뉴로 이동([6.7](#67-기록-상세수정--미트볼-메뉴)).
- 접근성: `aria-label` 있는 `IconBtn`만 액션을 가진다. `TopAppBar.displayName = 'Top App Bar'`.

### 5.2 GNB — `src/components/GNB.tsx` (하단 탐색)

> 코드에 `BottomNav`라는 이름의 컴포넌트는 없다. 하단 탭은 `GNB`다. (계획서의 `BottomNav` 표기는 실제 코드명으로는 `GNB`.)

- Props: `active?: 'Home' | 'HealthCard' | 'Calendar' | 'Profile'`, `onTabPress?: (tab) => void`.
- 컨테이너: `role="tablist"`, `width:100%`, `height: calc(80px + env(safe-area-inset-bottom))`, `paddingBottom: env(safe-area-inset-bottom)`, `boxSizing: border-box`, `backgroundColor:var(--color-elevated-surface)`, 상단 1px hairline `--color-surface-container`.
- 탭 순서(렌더 순서): `Home`(홈) → `Calendar`(캘린더) → `HealthCard`(건강카드) → `Profile`(프로필).
- 각 탭: `role="tab"`, `aria-label=한글 라벨`, `aria-selected`, 아이콘 Material Symbols Rounded 24px(코드포인트: Home ``, Calendar ``, HealthCard `badge`, Profile ``), 라벨 14/20 500, `gap:4`, `flex:1`.
- 색: active `var(--color-primary)`, inactive `var(--color-icon-muted)`.
- 앱 사용: `fixedBottom`(z 40, maxWidth `var(--app-max-w)`) 안에서 화면 매핑 `home→Home`, `calendar→Calendar`, `healthcard→HealthCard`, `profile→Profile`.
- `styles.css` 레거시 `.mobile-nav`는 현재 App.tsx가 쓰지 않는다.

### 5.3 RecordFab — `src/components/RecordFab.tsx` (+ 첫 방문 힌트)

- 기본 라벨 `기록하기`(`aria-label` 동일). `display:inline-flex`, `gap:8`, `padding: var(--spacing-inset-control) var(--spacing-xl)` (14px 24px), `borderRadius:var(--radius-full)`, `backgroundColor:var(--color-primary)`, `color:var(--color-on-primary)`.
- 아이콘 Material Symbols Rounded ``(FAB 펜) 24px, 라벨 16/24 500.
- 배치: `fabWrap` (`bottom:96`, `right:max(16px, calc(50% - 195px + 16px))`, `zIndex:41`).
- 표시 화면: `showFab = screen==='home' || screen==='calendar' || screen==='healthcard'` (MY에서는 숨김).
- 동작: 홈은 `homeDate`, 캘린더는 `calDate`를 기준으로 채팅 오버레이 열기.
- **첫 방문 힌트 말풍선**:
  - 표시 조건: 메인 진입(`inMain`) 시점에 `records.length === 0` 그리고 `localStorage['healstory.fab_hint.seen']` 없음. 표시 시작과 동시에 키를 `'1'`로 저장.
  - 첫 로드 때 이미 기록이 있던 사용자는 나중에 기록을 모두 삭제해도 다시 표시하지 않는다.
  - 말풍선: `background:#141414`, `borderRadius:12`, `padding:'10px 14px'`, `color:#fff`, 14/20 400, 문구 `기억나는 내용을 남겨보세요`, 하단 꼬리(6px/8px 삼각형, `right:68`).
  - 페이드: 3.2초 뒤 `fabHintPhase='fading'` → `opacity:0; transition:'opacity 0.6s ease'`; 3.8초 뒤 `'gone'`(렌더 제거). `data-fab-hint-phase`.
  - 온보딩·저장 방식 선택·약관 등 인증 게이트에서는 타이머가 시작되지 않는다(`inMain` 조건).

### 5.4 CategoryFilter / CategoryFilterBar — `src/components/CategoryFilter.tsx`

**CategoryFilter**

- Props: `state?: 'Default' | 'Selected'`, `label`, `categoryColor`.
- 바깥 `button`: 터치 래퍼 **48px**(`height/minHeight:48`, `padding:0`, `background:none`, `aria-pressed`).
- 안쪽 `span`(시각 외형): **32px**, `padding:4px 8px`, `gap:4`, `borderRadius:var(--radius-sm)`(8px), 16/24 500.
  - Default: `bg var(--color-elevated-surface)`, `border:1px solid var(--color-outline-variant)`, 글자 `--color-on-surface`, 아이콘 `circle` 16px(카테고리 색).
  - Selected: `bg categoryColor`, 테두리 없음, 글자 `--color-on-primary`, 아이콘 `check` 16px(`on-primary`).
- `transition: all .15s`.

**CategoryFilterBar**

- Props: `categories: {name, color?}[]`, `selected='전체'`, `onSelect`, `allLabel='전체'`.
- `전체`를 항상 맨 앞에 추가(색 `var(--color-on-surface-variant)`), 그 뒤 받은 `categories` 순서 그대로 렌더.
- 컨테이너: `backgroundColor:var(--color-elevated-surface)`, `padding:'0 16px'`, `overflowX:'auto'`, `display:'flex'`, `gap:4`, 스크롤바 숨김, `data-category-filter-bar`, 각 칩 `data-category-tab={name}`.
- 현재 캘린더 상단에서 `catList`를 그대로 전달. 접기/펼치기 없이 한 줄 가로 스크롤(`calCatExpanded`는 미사용).

### 5.5 Badge / Chip / Button

**Badge — `Badge.tsx`**

- `color?: 'Primary' | 'Secondary' | 'Neutral'`, `label` 또는 `children`.
- 공통: `padding: var(--spacing-inset-compact) var(--spacing-sm)`(3px 8px), `borderRadius: var(--radius-full)`, 12/16 500, `whiteSpace:nowrap`.
- 색: Primary `--color-primary-container` / `--color-primary`; Secondary `--color-secondary-container` / `--color-secondary`; Neutral `--color-surface-container` / `--color-on-surface-variant`.
- 기본 라벨: Primary `완료`, Secondary `진행중`, Neutral `대기`.

**Chip — `Chip.tsx`**

- `state?: 'Default' | 'Selected' | 'Disabled'`.
- `height:48`, `padding:12px 16px`, `borderRadius:var(--radius-full)`, 14/20 500, `aria-pressed`.
- 색: Default `surface-container` / `on-surface`; Selected `primary-container` / `primary`; Disabled 글자 `on-disabled`.
- `transition: background-color .15s, color .15s`.

**Button — `Button.tsx`**

- `variant?: 'primary' | 'outlined' | 'text'`, `loading`, `disabled`, `destructive`, `neutral`.
- `height:48`, `padding:0 24px`, `borderRadius:var(--radius-full)`, 14/20 500, `gap:8`.
- Primary: `bg primary` / `color on-primary`; Destructive Primary: `bg error` / `on-error`; Disabled Primary: `bg disabled-container`, 글자 `on-surface-variant`, `opacity:0.38`.
- Outlined: `1px` 테두리(기본 primary, destructive error, blocked outline), 투명 배경, 텍스트 primary/destructive/neutral(on-surface-variant).
- Text: 테두리·배경 없음, 텍스트 primary/error/neutral, 누른 순간 `bg primary-container`.
- Loading: `Spinner` 20×20 SVG(`spin .8s linear infinite`), `aria-busy`, 버튼 차단.
- `active` 상태 `opacity:0.88`, `transition: opacity .15s, background-color .1s`.

### 5.6 Card / ListItem

**Card — `Card.tsx`**

- `state?: 'Default' | 'Active' | 'Empty'`, `category`, `date`, `title`, `summary`, `onClick`.
- 컨테이너: `width:100%`, `maxWidth:328`, `padding:16`, `gap:8`, `borderRadius:var(--radius-lg)` 16px, `display:flex; flexDirection:column`.
- Default: `bg surface`, `border 1px outline-variant`; Active: `bg surface-container`, 테두리 없음; Empty: Default와 동일.
- 헤더 행: 높이 28, 카테고리 칩(`padding 4px 8px`, `radius-full`, 14/20 400) + 날짜 14/20.
  - Active 칩 `bg primary` / `on-primary`; Default·Empty 칩 `bg surface-container`, 글자 primary(Empty는 on-surface-variant).
  - 날짜 색: Active `on-primary-container`, 그 외 `icon-muted`.
- 제목: 18/26 500(Active `on-primary-container`, Empty `on-surface-variant`, Default `on-surface`).
- 요약: 14/20 400(Active `on-primary-container`, Empty `primary`, Default `on-surface-variant`).
- `role="button"`, `tabIndex=0`, Enter/Space 클릭 지원.
- 홈 사용: 기록 있으면 `state="Active"`, 카테고리명·`오늘`/`M월 D일`·제목·병원/본문; 기록 없으면 `state="Empty"`, `미기록`, `기록이 없어요`, `기록하기`.

**ListItem — `ListItem.tsx`**

- Props: `leading`, `title`, `titleColor`, `subtitle`, `trailing?: 'None' | 'Badge' | 'Chevron'`, `badgeLabel`, `onClick`.
- 컨테이너: `width:100%`, `minHeight:52`, `padding:14px 16px`, `gap:12`, `backgroundColor:var(--color-elevated-surface)`.
- 제목: 16/24 500 `on-surface`(또는 `titleColor`), 말줄임 1줄. 부제목: 14/20 400 `on-surface-variant`, 말줄임 1줄, `gap:2`.
- Trailing Badge: `3px 8px`, `radius-full`, 12/16 500, `primary-container` / `on-primary-container`.
- Trailing Chevron: SVG 20×20 `stroke:var(--color-outline-variant)`, `strokeWidth:2`.
- `role="button"`, Enter/Space 클릭 지원.

### 5.7 Snackbar — `src/components/Snackbar.tsx`

- Props: `visible=true`, `state?: 'Success' | 'Error'`, `message`, `onAction`, `onDismiss`, `duration=4500`.
- 위치·표면: `position:fixed`, `bottom: calc(var(--spacing-xl) + 80px)`(= 104px), `left:50%`, `translateX(-50%)`, **`zIndex:95`**, `width:360`, `maxWidth:'calc(100vw - 32px)'`, `padding:'0 16px'`, `borderRadius:var(--radius-sm)` 8px, `backgroundColor:var(--color-inverse-surface)` `#2E2535`, `boxShadow:'0px 3px 4px rgba(0,0,0,0.14)'`.
- 메시지: `flex:1`, `padding:'14px 0'`, 14/20 400, `--color-inverse-on-surface`.
- 액션: `width:88`, `height:48`, 14/20 500, `inverse-on-surface`. Success면 `닫기`(onDismiss), Error면 `다시 시도`(onAction).
- 기본 문구: Success `기록을 저장했어요.`, Error `저장하지 못했어요. 입력은 유지돼요.`.
- `role="status" aria-live="polite"`. `duration > 0`이면 자동 dismiss. (App의 `snackbar` 상태는 별도로 4,000ms 뒤 비운다.)
- z-index 95는 바텀시트(z 51~55)·채팅(z 50) 위에서도 보이게 2026-12-19 상향된 값.

### 5.8 Dialog / BottomSheet

**Dialog — `Dialog.tsx`**

- `visible`, `type?: 'Confirm' | 'Destructive'`, `title`, `body`, `confirmLabel`, `onCancel`, `onConfirm`, `submitting`.
- 루트: `position:fixed; inset:0; zIndex:60; display:flex; alignItems:center; justifyContent:center; padding:24`. 스크림 `rgba(0,0,0,0.32)` 클릭 시 취소(제출 중 아닐 때).
- 패널: `maxWidth:328`, `padding:24`, `borderRadius:var(--radius-xl)` 28px, `backgroundColor:var(--color-elevated-surface)`, `gap:16`.
- 제목 18/26 500; 본문 16/24 400 `on-surface-variant`; 액션 우측 정렬 `gap:8`, 각 `height:48`, `padding:'0 12px'`, `radius-full`, 14/20 500. 취소 `on-surface-variant`, 확인 Destructive `error` / Confirm `primary`.
- `role="dialog" aria-modal="true"`, 패널 포커스, Escape 취소, `submitting`이면 버튼 비활성·취소 차단·`처리 중`.
- 앱 사용: `모든 기록을 삭제할까요?`(Destructive), `기기 기록을 계정으로 옮길까요?`(Confirm), `이 기록을 삭제할까요?`(Destructive).

**BottomSheet — `BottomSheet.tsx`** (카탈로그용 공용 컴포넌트)

- `state?: 'Default' | 'Loading' | 'Error' | 'Category'`.
- 루트: `position:fixed; inset:0; zIndex:50; display:flex; flexDirection:column; justifyContent:flex-end`. 스크림 `rgba(0,0,0,0.32)`.
- 패널: `backgroundColor:var(--color-elevated-surface)`, `borderRadius:'24px 24px 0 0'`, `maxHeight:90vh`, `overflowY:auto`, `gap:16`, `padding:24` (Category: `padding:'12px 16px 24px'`, `gap:8`, `overflow:'hidden'`).
- 그림자: Category 외 `0px 8px 12px rgba(0,0,0,0.16)`.
- 핸들: 기본 40×4 `#e0e0e0` radius 9999; Category 32×4 `--color-outline-variant` in `height:12` 컨테이너.
- 헤더 닫기 버튼 48×48 `close`.
- 상태 문구: Default 제목 `기록에 무엇을 더할까요?` + 사진 첨부/메모 추가 행(높이 48); Loading `첨부 내용을 준비하고 있어요.` + 24px 스피너; Error `사진을 불러오지 못했어요.` + 우측 `다시 시도`.
- Category 헤더: 제목 20/28 700 `카테고리`, 부제 14/20 400 `분류와 순서를 관리해요`(현재 CatSheet는 `카테고리를 추가하고 순서를 바꿀 수 있어요` 문구 사용).

### 5.9 채팅 컴포넌트

**ChatComposerEmpty — `ChatComposerEmpty.tsx`**

- 외곽: `bg var(--color-surface)`, `padding:16`, `gap:8`, `width:100%`, `maxWidth:var(--app-max-w)`, `boxSizing:border-box`.
- `showFirstRecordHint`: `bg var(--color-primary-soft)`, `padding:12`, `borderRadius:var(--radius-lg)` 16px, 문구 `오늘의 첫 기록을 해보세요` 16/24 400 `--color-primary`.
- 채팅바: `bg var(--color-elevated-surface)`, `border:1px solid var(--color-outline-variant)`, `radius-full`, `padding:8`, `cursor:text`.
  - `add` 48×48(`aria-label="첨부"`), placeholder 16/24 400 `on-surface-variant`, `data-composer-actions`(`gap:8`) 안에 `mic` 48×48(`aria-label="음성 입력"`, `data-mic-button`) + `arrow_upward` 48×48(`aria-label="전송"`, `aria-disabled="true"`, `disabled`, `data-send-button`, `data-can-send="false"`, 배경 `--color-disabled-container`, 아이콘 `--color-on-disabled`).

**ChatComposerFilled — `ChatComposerFilled.tsx`** (앱에서 실제 사용)

- Props: `value`, `onChange`, `onSend`, `onAdd`, `onMic`, `hint`, `onDismissHint`, `isListening`, `isTranscribing`, `hasAttachments`.
- 외곽: `bg var(--color-surface)`, `padding:16`, `gap:8`, `boxSizing:border-box`.
- 힌트: `bg var(--color-primary-soft)`, `borderRadius:16`, `padding:12` (닫기 버튼 있으면 `4px 4px 4px 12px`), 16/24 400 primary + 닫기 48×48(`close`, `aria-label="힌트 닫기"`).
- 마이크 상태 pill (녹음 중/변환 중): `padding:'6px 12px'`, `radius-full`, 13/18 500.
  - 녹음 중: `bg error-container`, 글자 `error`, 8px 점 `pulse 1.1s ease-in-out infinite`, 문구 `녹음 중… 다시 누르면 중지` (`data-mic-status="recording"`).
  - 변환 중: `bg primary-soft`, 글자 `primary`, 14px 스피너 `spin .8s linear infinite`, 문구 `음성을 글로 바꾸는 중…` (`data-mic-status="transcribing"`).
- 입력바: `bg var(--color-elevated-surface)`, `border:1px solid var(--color-outline-variant)`, `borderRadius:28`, `padding:8`, `alignItems:flex-end`.
  - `add` 48×48(`aria-label="첨부"`), textarea `flex:1`, 16/24 400, `padding:'12px 4px'`, `maxHeight:120`, 높이 자동(최대 120), Enter 전송/Shift+Enter 줄바꿈, placeholder `건강 기록 남기기`.
  - `data-composer-actions`: `display:flex; alignItems:center; gap:8; flexShrink:0`.
  - 마이크 48×48: `aria-label` `음성 입력`/`녹음 중지`/`음성 인식 중`, `aria-pressed`, `data-mic-button`, `data-recording`, `data-transcribing`. 녹음 중 `bg error-container`, `color error`, `boxShadow:'0 0 0 2px var(--color-error)'`, 아이콘 `FILL 1`; 변환 중 20px 스피너; 그 외 `mic` on-surface.
  - 보내기 48×48: `aria-label="전송"`, `aria-disabled`, `data-send-button`, `data-can-send`; 활성 `bg primary` + `arrow_upward` white, 비활성 `bg disabled-container` + `on-disabled`. `canSend = hasText || hasAttachments`.
- 앱 사용: `hint`는 `chatMode==='healthcard' ? '복용 중인 약, 알레르기, 기록한 증상·부작용' : showFirstRecordHint ? '오늘의 첫 기록을 해보세요' : undefined`. 첫 기록 힌트는 `chatMode!=='healthcard' && chatStep==='greeting' && records.length===0 && !chatHintDismissed`. 닫으면 `localStorage['healstory.chat_hint.dismissed']='1'`.

**ChatIconControl** — 48×48, `radius-full`, 24px 글리프, `aria-label`.  
**ChatMessageUser** — `bg var(--color-primary-soft)`, `radius-lg` 16, `padding:16`, `width:320`, 16/24 400 `on-surface`. (앱 채팅의 실제 사용자 말풍선은 `bg primary`, 흰 글자, `maxWidth:80%`, `padding:10px 14px`, radius 16, 15/22.)  
**ChatMessageGuide** — 배경 없는 텍스트 블록, 제목 18/26 500, 본문 16/24 400.

### 5.10 기록 컴포넌트

**RecordPreview — `RecordPreview.tsx`**

- `bg var(--color-surface-container)` `#EDE8F5`, `padding:16`, `gap:16`, `borderRadius:var(--radius-lg)` 16px, `maxWidth:'100%'`(2026-12-23 고정폭 완화).
- 제목 18/26 500 `on-surface`; 상태 14/20 400 `on-surface-variant`; 필드 `RecordField`; 안내 14/20 400 `on-surface-variant`. `aria-label="저장 전 기록 제안"`.

**RecordReviewActions — `RecordReviewActions.tsx`**

- 가로 `display:flex; justifyContent:flex-end; gap:8; height:48`.
- 공통 버튼: `height:48`, `padding:'0 12px'`, `borderRadius:var(--radius-md)` 12px, 16/24 500, `whiteSpace:nowrap`.
  - `취소`: `minWidth:64`, `bg elevated-surface`, `border 1px outline-variant`, 글자 `on-surface-variant`.
  - `수정하기`: `minWidth:96`, 같은 배경·테두리, 글자 `primary`.
  - `기록하기`: `minWidth:96`, `bg primary-soft`, `border 1px primary`, 글자 `primary`(제출 중 `처리 중`).
- `submitting`이면 `opacity:0.38`, 클릭 차단.

**RecordField — `RecordField.tsx`**

- `display:flex; gap:12; width:100%`. 라벨 `width:64`, 14/20 400 `on-surface-variant`; 값 `flex:1`, 16/24 400 `on-surface`, `wordBreak:break-word`(빈 값은 `미기록`).

**RecordEditField — `RecordEditField.tsx`**

- `flexDirection:column; gap:8`. 라벨 16/24 500 `on-surface`.
- 입력 표면: `bg elevated-surface`, `border 1px outline-variant`, `radius-md` 12px, `padding:12`, 16/24 400 `on-surface`, `width:100%`, `outline:none`. `multiline`은 `textarea rows=3`.

**RecordAttachment — `RecordAttachment.tsx`**

- 첨부 행: `bg surface-container`, `padding:12`, `radius-md` 12px, `gap:12`, `maxWidth:358`, 아이콘 `image` 24px primary, 파일명 16/24 500, 부제 14/20 400 variant. `onAdd` 시 높이 48 dashed 테두리 버튼 `사진 추가`.

### 5.11 FloatInput — `src/App.tsx` 내부 함수 (326행)

> `FloatInput`은 `src/components/`에 있는 공용 컴포넌트가 아니라 `App.tsx` 상단에 선언된 함수다.

- Props: `label`, `hint?`, `type`, `value`, `onChange`, `autoComplete?`.
- 래퍼: `position:relative; width:100%; height:56; minHeight:56; flexShrink:0; borderRadius:4; border:1px solid #909090; boxSizing:border-box`.
- 플로팅 라벨: `left:16`, 값 있으면 `top:7` 12px/16px, 비면 `top:18` 16px/20px, 색 `#909090`, `transition: all .15s`, `pointerEvents:none`.
- `<input>`: 절대 배치 `inset:0`, `paddingLeft:16`, `paddingRight: isPassword ? 48 : 16`, 값 있으면 `paddingTop:22; paddingBottom:6`, 없으면 0, `fontSize:16`, `color:var(--color-on-surface)`, `outline:none`.
- **비밀번호 눈 토글**:
  - `type === 'password'`일 때만. 내부 상태 `visible`(기본 `false`).
  - 버튼: `type="button"`, `data-password-toggle`, `aria-label` `비밀번호 보기` ↔ `비밀번호 숨기기`, `aria-pressed={visible}`, `position:absolute; right:2; top:0; width:48; height:54; minWidth:44; minHeight:44`, 배경 없음.
  - 아이콘: Material Symbols Rounded `visibility`(가림) ↔ `visibility_off`(보임) 24px, 색 `var(--color-on-surface-variant)`.
  - 칸마다 상태 독립, 화면 전환(재마운트) 시 다시 가림.
  - 실제 `type="password"` 호출부 7곳: `LoginView` 1개, `ResetPasswordView` 2개, `SignupView` 2개, `GoogleSignupView` 2개. `ForgotView`는 이메일만 받는다.

### 5.12 InputField / CategoryEditor / Table (카탈로그)

**InputField — `InputField.tsx`**

- `fieldStyle?: 'Filled' | 'Outlined'`, `fieldState?: 'Default' | 'Focused' | 'Error' | 'Disabled'`, `label`, `helperText`, `errorMessage`.
- 컨테이너 높이 56. Filled: `bg var(--color-surface-variant)`, `borderRadius:'4px 4px 0 0'`, 하단 인디케이터 1px(포커스/오류 2px; error/primary/on-surface-variant). Outlined: 테두리 1px(포커스/오류 2px), `radius 4`.
- 라벨: 12/16, `top:8`, `left:16`(Filled) / `15`(Outlined); 색 disabled `on-surface`, error `error`, focused `primary`, 기본 `on-surface-variant`.
- 값: 16/24, `top:26`; 도움말/오류: 12/16, `marginTop:4`.

**CategoryEditor — `CategoryEditor.tsx`**

- 컨테이너 `maxWidth:360`, `padding:24`, `radius:var(--radius-xl)` 28px, `gap:16`; 제목 `카테고리 추가` 20/28 700.
- 이름 입력 56px outlined, 도움말 14/400(error=error, default=on-surface-variant).
- 6색 스와치 48×48 원(카테고리 6토큰), 선택 시 흰색 체크.
- 액션 우측 정렬, `height:48`, 패딩 0 24, `radius-full`, 16/24 500 텍스트 버튼.
- 상태: `Empty` / `Ready` / `Duplicate`(중복 시 액션 비활성 `opacity .38`).

**Table — `Table.tsx`**

- `maxWidth:360`, `padding:16`, `gap:16`, `radius:var(--radius-lg)` 16px, `bg elevated-surface`, `border 1px outline-variant`.
- 제목 18/26 500. 헤더 행 높이 48, `bg surface-container`, `radius-sm` 8, 12/16 500 variant. 데이터 행 `height:56`, 하단 1px `outline-variant`, 셀 좌우 12. 열 폭 96/88/104(날짜/항목/결과), 결과 우측 정렬 16/24 500.
- 상태: `Default` / `Empty`(`아직 등록한 검사 결과가 없어요.`) / `Loading`(`검사 결과를 불러오고 있어요.`) / `Error`(`검사 결과를 불러오지 못했어요.` + 우측 `다시 시도` 높이 48).

### 5.13 CalendarCell / CalendarEvent / CalendarDaySolarAndLunar (카탈로그)

- **CalendarCell**: 48×52, `aria-label`(날짜·오늘·선택됨·기록 있음), `aria-pressed`. Today/Selected 34×34 원(Selected `primary` + `on-primary`; Today `primary-container`), 날짜 16/24 500/400, HasRecord 5×5 점 하단 중앙, Disabled `on-disabled`.
- **CalendarEvent**: `height:24`, `width:56`, `padding:'0 4px'`, `radius:var(--radius-xs)` 4px, `bg categoryColor`, 글자 14/20 500 `on-primary`, 1줄 말줄임.
- **CalendarDaySolarAndLunar**: 양력/음력 날짜 표시용(상세는 파일 참조).

> 현재 홈·캘린더 화면의 날짜 셀/이벤트는 `App.tsx` 인라인 구현이다(아래 6.2·6.3).

### 5.14 HealthCardShell 및 Health* (v0.2 카탈로그)

- `HealthCardShell`: `maxWidth:358`, `padding:var(--spacing-xl)` 24, `gap:16`, `bg elevated-surface`, `border 1px outline-variant`, `radius:var(--radius-lg)` 16px. 헤더 `minHeight:48`(아이콘 24 primary + 섹션명 title-medium + `Badge Neutral` 상태), 본문 gap 16, 1px 구분선, 하단 `Button variant="text"`(`자세히 보기`).
- `HealthMenstrualPeriod`, `HealthLabResult`, `HealthMedication`, `HealthConditionHistory`, `HealthSymptomChanges`, `HealthMedicationReaction`: Figma v0.2 건강카드 화면 명세(`docs/design-system/health-card-screen-spec.md`)용 컴포넌트. 현재 프로덕션 건강카드 탭은 `App.tsx`의 3단 구조(`hcCard`·`HcHeader`)를 사용한다.

---

## 6. 화면별 레이아웃·UX 원칙

### 6.1 앱 셸과 4개 메인 탭

- 렌더 루트: `<div style={shell}>` → ① `position:sticky; top:0; zIndex:30` 안 `TopAppBar type="Root"` ② 현재 화면 콘텐츠(`HomeScreen`/`CalendarScreen`/`HealthCardScreen`/`ProfileScreen`) ③ FAB + 힌트(`fabWrap`, z 41) ④ `fixedBottom`(z 40) 안 `GNB` ⑤ 오버레이/시트/다이얼로그/스낵바.
- 탭별 탑바 제목: `home:'Healstory'`, `calendar:'캘린더'`, `healthcard:'건강카드'`, `profile:'MY'`.
- FAB 표시: 홈·캘린더·건강카드. MY에서는 숨김.
- 게이트 순서: 스플래시(`data-splash-view`, 1,500ms 타이머, 배경 `#b5a0cf`, 마스코트 190×176, 워드마크 264×88, 태그라인 16/30 500 `rgba(255,255,255,0.72)`, 로딩 14/24 400 `rgba(255,255,255,0.5)` 하단 `calc(32px + env(safe-area-inset-bottom))`) → 세션 확인(`session===undefined`) → 비밀번호 재설정(`resetPasswordMode`, URL `type=recovery` 또는 `PASSWORD_RECOVERY`) → 인증 플로우(`OnboardingView`(3장 마지막 장에 저장 선택 통합) → `LoginView` → `TermsView` → `SignupView`(닉네임·아이디·이메일·비밀번호·재입력 → 6자리 OTP) → `SignupCompleteView` / `ForgotView`) → 구글 첫 가입(`TermsView(true)` → `GoogleSignupView`) → `OnboardingView`(신규 구글) → 메인. 별도 `StorageSelectView`는 없다(2026-12-21 제거).
- 하드웨어 뒤로가기: 렌더된 레이어를 `backLayers` 배열(모달 > 시트 > 오버레이 > 인증 흐름 > 탭→홈)로 모아 `history.pushState` 센티널 1개를 유지하고 `popstate`에서 한 겹씩 닫는다([6.12](#612-android-뒤로가기-스택-historypushstate--popstate)).

### 6.2 홈 (`HomeScreen`)

0. **방법 A 백그라운드 초안 배너** — `pendingDraft`가 있으면 최상단(`padding:'10px 16px 0'`) `PendingDraftNotice` (`data-pending-draft-banner={status}`, `role="status"`, `primary-container` + `primary` 1px, radius 16, padding 12 14). `processing`: `아까 보내신 기록을 정리하고 있어요. 끝나면 알려드릴게요.` / `ready`: `아까 보내신 기록 정리가 끝났어요! 등록할까요?` + 버튼 `등록할까요?`(`data-pending-draft-open`, 높이 40, pill, primary) + 닫기 `data-pending-draft-dismiss`(`aria-label="알림 닫기"`).
1. **주간 월/주 이동 바** — 높이 44, 좌우 16, `bg var(--color-surface)`; `이전 주`/`다음 주` 버튼 40×40(`chevron_left/right` 20px), 가운데 `weekMonthLabel` 16/22 500.
2. **요일 라벨** — 높이 24, 7열, 14/20 400 `on-surface-variant`.
3. **주간 달력** — 높이 112, 7열(`flex:1`), `bg surface`. 셀 배경: 선택일 `secondary-container`, 오늘(비선택) `primary-soft`, 기본 투명. 상단 2px 보더: 선택일 `secondary`, 오늘 `primary`, 그 외 transparent.
   - 양력 날짜 영역 높이 48, 16/24, 오늘/선택일 700, 그 외 500. 색: 선택일 `secondary`, 오늘 `primary`, 일요일 `secondary`, 토요일 `category-thyroid`, 기타 `on-surface`.
   - 일정 스택: `gap:2`, `padding:'0 2px'`; 첫 기록 pill `height:24`, `padding:'0 4px'`, `radius:4`, `bg catColor(category)`, 글자 14/20 500 `on-primary` 1줄 말줄임; 2건 이상이면 `+{n-1}개` 14/20 400 `on-surface-variant` 중앙.
4. **선택 날짜 헤더** — 높이 28, `paddingLeft/Right:16`, `marginTop:8`, 18/26 700 `formatHeaderDate`(`M월 D일 · X요일`).
5. **오늘의 기록** — 라벨 14/20 500 `on-surface-muted` (`padding:10px 16px 8px`); 카드 목록 `padding:0 16px`, `gap:8`. 기록 있으면 `Card state="Active"`(클릭 시 `DetailOverlay`), 없으면 **`EmptyDatePrompt`**(아래 [6.13](#613-ux-1차-개선-빈-날짜-스타터--전체-기록-오버레이--처음-질문으로)): `data-empty-date-title` `{YYYY년 M월 D일}로 건강 기록할까요?` 18/26 700 + `기록하고 싶은 내용을 말해 보세요.` 14/20 variant + 스타터 버튼 4개(`data-empty-starter={chip}`, `minHeight:48`, 15/22 500 primary, radius 12, 세로 배치). 스타터 탭 시 해당 날짜로 채팅을 열고 그 문구를 바로 전송(`past`는 `예전에 다녀온 진료 추가하기` → `past` 모드).
6. **날짜 미확인 N건** — 홈에 날짜 없는 기록(`!r.date`)이 1건 이상일 때만 카드 아래에 버튼(`data-undated-home`, `minHeight:48`, `padding:'10px 14px'`, radius 12, `border 1px outline-variant`, `bg elevated-surface`, `event_busy` 20 primary + `날짜 미확인 N건` 14/600 + `날짜 정하기` 13/600 primary + `chevron_right`). 누르면 `UndatedSheet`(z 55, `data-undated-sheet-root`·`data-undated-sheet`, `role="dialog" aria-label="날짜 미확인 기록"`, `maxHeight:85vh`, `borderRadius:'24px 24px 0 0'`, 하단 `env(safe-area-inset-bottom)`): 제목 `날짜 미확인 N건` 20/28 700, 안내 `날짜를 넣으면 캘린더와 홈에 바로 보여요. 날짜를 모르면 그대로 두어도 돼요.`, 기록마다 `data-undated-row={id}` 카드(`surface`, radius 14, `border 1px outline-variant`) — 제목 클릭 시 기록 상세(`aria-label="{제목} 기록 보기"`), `input[type=date]`(`data-undated-date`, 44px) + `저장`(`data-undated-save`, 44px, 날짜 미입력 시 disabled). 저장하면 `date`를 채우고 `dateNote: '날짜 미확인'`을 지우며 홈·캘린더 날짜를 이동, 마지막 건이면 시트 닫힘.
7. **검사결과 기록하기** — 조건: `homeDate === today`이고 그날 기록 중 `isExamPlanned`(예정 + `category==='검사·치료'` 또는 제목·본문에 `검사`/`검진`)가 1건 이상. `width:100%`, `height:48`, `bg primary-soft`, `border 1px primary`, `radius-md` 12px, 16/24 500 primary, `biotech` 20px, `data-exam-result-button`, `aria-label="검사결과 기록하기"`. 클릭 시 해당 예정 기록을 `examContext`로 채팅을 열고 첫 안내에 `검사 결과를 기록할게요` + `오늘 예정된 [검사명] 검사 결과는 어땠나요? 결과나 의사 선생님 말씀을 편하게 적어주세요.` 표시, 스타터 칩 숨김. 결과 저장 시 기존 예정 기록(`id` 유지)을 `planned:false`로 업데이트(`mergeExamResult` — 기존 메모+결과 내용 병합·제목 보완·병원·비용 추출값 우선·원문 유지), 토스트 `검사 결과를 기록했어요!`. 채팅에서 검사·검진을 말했는데 구체적 검사 종류가 없으면 `검사 종류`를 되묻는다(`어떤 검사인지도 알려주시겠어요? (예: 피검사, 초음파, 건강검진)`).
8. **SectionDivider** — 1px `#f0f0f0`, `marginTop:16`.
9. **다가오는 일정** — 라벨 14/20 500 `on-surface-muted`; `upcoming`(예정 + 오늘~+3개월) 상위 3건을 `ListItem`(`trailing="Arrow"`)으로, 사이 1px `outline-variant` 구분선(`marginLeft:16`). 없으면 `다가오는 예정 일정이 없어요` 14/20 `on-surface-variant`.

> 홈의 떠 있던 `직접 입력하기` 버튼(`data-manual-entry`)은 2026-12-23 UX 1차 개선(`62dd682`)에서 **제거**됐다. 직접 입력은 채팅 안 칩 `AI 없이 직접 입력하기`(`data-manual-entry-chat`)로만 진입한다.

### 6.3 캘린더 (`CalendarScreen`) + 카테고리 관리 시트 (`CatSheet`)

**캘린더**

1. **카테고리 필터** — `CategoryFilterBar categories={catList} selected={calCat} onSelect={setCalCat}`. `전체` + catList 순서, 한 줄 가로 스크롤.
2. **월 이동 바** — 높이 44, `padding:'0 16px'`, `bg elevated-surface`; `chevron_left/right` 40×40(24px); 월 제목 20/28 700; 오늘이 아니거나 다른 달이면 `오늘` pill(높이 24, `padding:'0 8px'`, radius 9999, `border 1px outline-variant`, 12/500 primary) 노출.
3. **요일 헤더** — 높이 20, 12/20 400; 일요일 `secondary`, 토요일 `category-thyroid`, 나머지 `on-surface-variant`.
4. **월간 그리드** — 주 1행 `height:112`, `borderTop:1px solid var(--color-surface-container)`, 7열. 셀: 당월 외 `opacity:0.45`; 배경·상단 2px 보더·날짜 색은 홈과 동일 규칙(선택일 `secondary-container`/`secondary`, 오늘 `primary-soft`/`primary`). 날짜 영역 높이 48 중앙 정렬(16/24, 오늘·선택일 700, 그 외 400). 이벤트 pill `height:24`, `radius:4`, `bg catColor`, 글자 14/500 `#fff` 1줄 말줄임, 2건 이상 `+{n-1}개`.
   - 날짜 셀 클릭: `calDate` 선택(+다른 달이면 월 이동), 해당 날짜에 필터된 기록이 있으면 **첫 기록의 `DetailOverlay`를 바로 연다**.
5. **선택일 상세** — `padding:16`, `gap:12`; 날짜 18/26 700 + 오늘 표시 14/20 500 primary; 부제 `{전체 카테고리|카테고리명} · 기록 N개` 14/20 400 variant.
   - 기록 행: `padding:'14px 16px'`, `bg elevated-surface`, radius 12, 제목 18/26 500, 부제(병원 또는 카테고리) 16/24 400 `catColor`, `chevron_right` 20 `outline-variant`. 기록이 없으면 `EmptyDatePrompt`([6.13](#613-ux-1차-개선-빈-날짜-스타터--전체-기록-오버레이--처음-질문으로)).
   - `기록 추가`: 높이 48, `border 1px outline-variant`, pill, 14/500 `on-surface-variant`, `add` 16px → `openChat(calDate)`(기록이 있을 때만).
6. **다가오는 일정** — `calUpcoming`(예정 + 오늘~+3개월 + 선택 카테고리) 최대 5건. 제목 18/26 700, 부제 `앞으로 3개월 · {카테고리}`; 카드 `padding:'14px 16px'`, radius 12, `bg elevated-surface`, 상단 `M월 D일 · 예정` 14/500 `catColor`, 제목 18/26 500, 병원 16/24 400 variant.
7. **최근 기록 5건 + 전체 기록 더보기** (2026-12-23 `62dd682`) — `records.length>0`이면 `data-cal-recent`: 제목 `최근 기록` 18/26 700, 부제 `전체 {records.length}건 · 최신 5건까지 보여드려요` 14/20 variant, 필터된 기록 최신순 상위 5건(`data-cal-recent-item={id}`, `minHeight` 56, 표시: `날짜 라벨 · 병원` 14/500 `catColor` + 제목 16/500 + `chevron_right`; 날짜 없음은 `날짜 미확인 (눌러서 날짜 입력)`). 필터 결과가 없으면 `선택한 카테고리에는 아직 기록이 없어요`. 그 아래 `전체 기록 더보기 ({records.length}건)` 버튼(`data-all-records-open`, `minHeight:48`, radius 12, `border 1px outline-variant`, 15/600 primary) → **`AllRecordsOverlay`**.
   - **`AllRecordsOverlay`** (`data-all-records-overlay`, `role="dialog" aria-modal="true" aria-label="전체 기록"`, z 50, `bg var(--color-background)`, `maxWidth:var(--app-max-w)`): `TopAppBar type="Back" title="전체 기록" hideAction`. 탭 `전체`/`과별`/`미분류`(`data-all-records-tab={all|category|undated}`, 건수 `data-all-records-tab-count`, `minHeight:44`, pill, 활성 시 `primary` 배경 #fff). `과별` 탭이면 카테고리 칩(`data-all-records-cats`/`data-all-records-cat`, `minHeight:36`, 실제 기록이 있는 `catList`만). `미분류` = 날짜 없음 또는 카테고리 없음/`catList`에 없는 기록(안내 `날짜가 미확인이거나 분류되지 않은 기록이에요`). 건수 표시(`data-all-records-count`). 목록은 20건씩(`PAGE=20`) `data-all-records-item` 카드(`minHeight:56`, radius 12, `border 1px outline-variant`, 메타 `날짜 · 카테고리/미분류 · 병원` + 제목), 항목 클릭 시 그 날짜로 `calDate`·월을 맞추고 `DetailOverlay`. 하단 `더 보기 (남은 N건)`(`data-all-records-more`, `minHeight:48`), 목록 하단 `calc(24px + env(safe-area-inset-bottom))`. 뒤로가기 스택에 `allRecords`로 등록.

**카테고리 관리 시트 (`CatSheet`, `showCatSheet`)** — z 50/51/52

- 스크림 `position:fixed; inset:0; zIndex:50; backgroundColor:'rgba(0,0,0,0.4)'` 클릭 시 닫기.
- 시트: 스크림 `z 50` 아래 `zIndex:51`의 `position:fixed; inset:0; display:flex; justifyContent:center; alignItems:flex-end; pointerEvents:'none'` 레이어 안에 `position:relative; width:100%; maxWidth:var(--app-max-w); boxSizing:border-box; pointerEvents:'auto'` 패널(`data-cat-sheet`). `bg elevated-surface`, `borderRadius:'24px 24px 0 0'`, `paddingBottom:'env(safe-area-inset-bottom)'`. 추가 모달도 같은 폭.
- 핸들 36×4 radius 2 `outline-variant`; 헤더 `height:56`, 제목 `카테고리` 18/700, 닫기 버튼 40×40(`aria-label="카테고리 닫기"`, note: 48px 아님); 안내 `카테고리를 추가하고 순서를 바꿀 수 있어요` 13px `on-surface-muted`.
- 행: `display:flex; alignItems:center; gap:6; padding:'4px 4px 4px 16px'`, `borderTop:1px solid var(--color-surface-container)`, `data-cat-row`, `data-cat-index`, `data-dragging`.
  - 색 점 10px `cat.color`, 이름 16/500, 삭제 버튼 44×48 `delete_outline` 20px(`aria-label="{이름} 삭제"`, `data-cat-delete`), 드래그 핸들 44×48 `drag_indicator` 24px(`aria-label="{이름} 순서 이동"`, `data-drag-handle`).
  - 삭제 규칙: 최소 1개 유지(마지막이면 스낵바 `카테고리는 최소 1개는 남겨 두어야 해요.`), 삭제 시 스낵바 `"{이름}" 카테고리를 삭제했어요.`, 선택 필터였으면 `전체`로 리셋.
  - 순서 이동: 포인터 이벤트(`onPointerDown/Move/Up/Cancel`)로 마우스·터치 공통. 핸들은 즉시 드래그, 행은 250ms 롱프레스 후 시작. 이웃 행 중심선을 넘을 때마다 한 칸 이동. 드래그 중 `bg primary-container`, `boxShadow:'0 6px 18px rgba(0,0,0,0.18)'`, `transform:'scale(1.02) translateY(-2px)'`, `borderRadius:12`, `zIndex:2`, `touchAction:'none'`, `cursor:'grabbing'`.
  - 저장: `updateCatList`가 상태 변경과 같은 시점에 `localStorage['healstory.categories']` 저장.
- 하단 `카테고리 추가` 행(`padding:'14px 16px'`, `add` 20px primary, 15/600 primary) → 추가 모달(z 52): 입력 `padding:'14px 16px'`, `radius:12`, `border 1.5px solid outline-variant/error`, 16px; 도움말/오류 12px; `표시 색상` 14/600 + 8색 스와치 36×36 원; 하단 `취소`(52, radius 14, outlined)/`추가`(52, radius 14, primary, 비활성 시 surface-container + on-surface-muted).

### 6.4 건강카드 (`HealthCardScreen`) — 3단 구조

빈 상태: `records.length === 0 && isEmptyCard(healthCard)`이면 별도 빈 화면을 보여준다.
- 타이틀 `처음부터 전부 기억하지 않아도 돼요` 20/28 700, 본문 16/24 400, `첫 건강 기록 남기기` 버튼 높이 48 pill `border 1px primary` 16/500 primary, 안내 `아직 기록이 없어요. 질환이나 복용약이 없다는 뜻은 아니에요.` 14/20 variant. 비로그인·배너 미닫힘이면 `로그인하면 기록을 안전하게 저장할 수 있어요` 배너(`bg primary-container`, radius 12, padding 12 14, `로그인` + 닫기 `close` 18px).

카드 공통(`hcCard`): `bg elevated-surface`, `border 1px solid var(--color-surface-variant)`, `borderRadius:var(--radius-lg)` 16px, `padding:24`, `gap:16`, `flexDirection:column`.

컨테이너: `padding:'16px 16px 32px'`, `gap:16`, 스크롤 영역 `paddingBottom:160`.

**의료 면책 고지 (`data-disclaimer="healthcard"`, 2026-12-23)**: 건강카드 화면(빈 상태 포함·본문 하단 `paddingTop:4`), `CommonInfoOverlay`, `SpecialtyCardSheet`에 `MedicalDisclaimerNote kind="healthcard"` — `이 화면은 본인이 기록한 개인 메모이며, 의학적 진단·치료를 대체하지 않아요. 의료 상담은 전문 의료진과 상의하세요.` 12/18 muted.

**AI 온보딩 2단계 유도(`/api/health-card`)**: 1차 답변으로 알레르기 세부·가족력을 못 췄으면 `done:false` + 유도 질문을 먼저 보여주고, 2차 답변을 `previous`와 합쳐 최종 카드로 넘어간다. `없어요/됐어요/이대로 저장/그냥 저장`이면 1차 내용 그대로 최종. 알레르기 유형 칩은 `급성`·`지연성`·`피부·성분`·`약물·음식`(`ALLERGY_TYPES`)이고 저장 표기는 `[급성]`·`[지연성]`·`[피부]`·`[약물·음식]`. 가족력은 `familyHistory` 필드(`healstory.health_card.family_history.<userId>`)에 항상 백업하고 컬럼 미존재(`42703`/`PGRST204`) 시 기본 3컬럼으로 fallback한다.

**1단계 — 기본 건강카드 `data-hc-section="basic"`**

- `HcHeader`: `id_card` 아이콘(24 primary) + `기본 건강카드` 16/24 500 variant + 상태 배지 `등록됨`(tone `success`) / `미등록`(tone `neutral`). 배지 `padding:'4px 12px'`, radius 9999, 14/20 500.
- 4개 그룹: `현재 복용 중인 약`(`medication`), `알레르기`(`warning`), `기록한 증상·부작용`(`clinical_notes`), `가족력`(`family_restroom`). 그룹 제목 14/500 variant + 아이콘 18px, 그룹 사이 1px `--color-surface-variant`.
- 칩: `padding:'6px 12px'`, radius 9999, `bg primary-container`, 글자 `primary`, 14/500, `flexWrap:wrap`, `gap:8`. 빈 그룹은 `등록된 항목 없음` 14px `on-surface-muted`.
  - 복용약 칩(`data-med-chip`)은 `parseMedicationEntry()`로 `[루틴]`/`[간헐]` 배지(`data-med-badge`)를 표시. `[루틴]` primary 채움/#fff, `[간헐]` surface-container + outline-variant 테두리. 접두사 없는 기존 항목은 일반 칩.
  - 알레르기는 `[태그]` 굵게 접두 표시.
- 확장 3그룹(`data-hc-ext`): `과거 장기복용 약`(`history`), `자주 먹는 영양제`(`nutrition`), `예방접종 이력`(`vaccines`). 값 있는 항목만 렌더.
  - 값이 하나도 없으면 컴팩트 버튼 `과거 장기복용 약 · 영양제 · 예방접종 이력 추가`(`data-hc-ext-empty`, `minHeight:44`, `border:1px dashed outline-variant`, radius 12, 14/20 500 variant, `add` 18px primary) → `CommonInfoOverlay` 바로 열기.
  - 일부만 있으면 `+ 과거 복용약·영양제·예방접종 더 추가`(`data-hc-ext-more`, `minHeight:36`, pill, dashed, 13/500 primary).
- 하단 1px 구분선(`HcDivider`) + `HcBtn` `기본 건강 정보 수정하기`(또는 빈 카드면 `기본 건강 정보 입력하기`). `HcBtn`: `height:48`, `border:none`, `background:none`, `color:primary`, 16/24 500, `radius:9999`.
- 카드 없음 문구: `아직 등록된 기본 건강카드가 없어요. 복용 중인 약, 알레르기, 기록한 증상·부작용, 가족력을 추가해 보세요.` 14/20 variant.

**2단계 — 과별 건강카드 `data-hc-section="specialty"`**

- `HcHeader`: `medical_services` + `과별 건강카드` + 상태 `${n}개 과`(tone `primary`) 또는 `미등록`(tone `neutral`).
- 빈 문구: `치과(임플란트·교정·사랑니), 여성 건강(가다실·피임약)처럼 진료과마다 늘 알려 둘 이력을 모아 둬요.`
- 과별 행(`data-specialty-card={name}`): 10px 색 점(`catColor(name)`) + 과 이름 15/22 600 + `편집` pill(`minHeight:36`, `padding:'0 12px'`, radius 9999, `border 1px outline-variant`, `bg surface`, 13/600 primary, `data-specialty-edit`) + 칩 목록(`bg surface-container`, 글자 `on-surface`, 14/500, `padding:'6px 12px'`, radius 9999).
- 하단 `HcBtn`: `+ 과별 카드 추가·편집`(비어 있으면 `+ 과별 카드 추가하기`).

**3단계 — 내 진료 기록 `data-hc-section="records"`**

- `HcHeader`: `timeline` + `내 진료 기록` + 상태 `기록 ${records.length}건`(`hi={records.length>0}` → primary-container/primary).
- 과별 요약 행(`data-record-group={category}`): `minHeight:48`, `padding:'12px 0'`, 위 구분선 `1px surface-variant`, 10px 색 점(`data-record-group-dot`), 과 이름 16/24 600, `${n}건` 14/20 500 variant(`data-record-group-count`), `chevron_right` 20 `outline-variant`. 정렬은 가장 최근 기록이 있는 과 순서(같으면 이름순), 과 안은 최신순.
- 기존 상위 5건 제한 없음. 개별 기록을 이 카드에 직접 펼치지 않는다.
- 비어 있으면 `아직 등록된 진료 기록이 없어요. 아래 + 버튼으로 첫 기록을 남겨 보세요.`

**과별 기록 팝업 `RecordGroupSheet` (z 45)**

- 루트 `position:fixed; inset:0; zIndex:45; data-record-sheet-root`; 스크림 `rgba(0,0,0,0.4)` (`data-record-sheet-scrim`) 클릭 닫힘.
- 루트 `position:fixed; inset:0; zIndex:45; display:flex; justifyContent:center; alignItems:flex-end` 안 패널 `data-record-sheet={cat}`, `role="dialog" aria-modal="true" aria-label="{cat} 진료 기록"`, `position:relative; width:100%; maxWidth:var(--app-max-w); boxSizing:border-box; maxHeight:82vh`, `bg elevated-surface`, `borderRadius:'24px 24px 0 0'`, `boxShadow:'0 8px 24px rgba(0,0,0,0.18)'`, `paddingBottom:'env(safe-area-inset-bottom)'`.
- 핸들 36×4 radius 2 `outline-variant`; 헤더: 10px 과 색 점 + 과 이름 20/28 700 + `${n}건` pill(`bg primary-container`, `primary`, `padding:'4px 10px'`, radius 9999, 14/20 600, `data-record-sheet-count`) + 닫기 48×48(`aria-label="기록 팝업 닫기"`).
- 부제 `연도·월별로 모아봤어요` 14/20 variant.
- 월 그룹(`data-record-month-group={label}`): 라벨 `YYYY년 M월` 또는 `날짜 미확인`(`recordMonthLabel`), 14/20 600 variant. 그룹 안 기록 행 `data-record-item={r.id}`: `minHeight:48`, `padding:'10px 0'`, 상단 1px `surface-variant`; 제목 16/24 500; 메타 14/20 variant(`M월 D일 · 병원 · 예정`); `chevron_right` 20.
- 기록 행 클릭 → `DetailOverlay`(z 50)가 위에 열리고 뒤로가기 시 이 팝업이 그대로 남는다.
- 기록 0건 문구: `이 과에 등록된 기록이 없어요.`.

**기본 건강 정보 오버레이 `CommonInfoOverlay` (z 50)**

- `TopAppBar type="Back" title="기본 건강 정보" hideAction`.
- 안내 `어느 진료과를 가더라도 의사에게 알려야 할 정보예요.`(+ 저장 중 표시) 14/20 variant.
- 편집 섹션 7개(`renderHcEditSection`): `현재 복용약`, `알레르기`, `기록한 증상·부작용`, `가족력`, `과거 장기복용 약`, `자주 먹는 영양제`, `예방접종 이력`. 각 섹션은 `HcHeader`(항목 수 `${n}개` 또는 `없음`) + 기존 항목 행(`bg surface-container`, radius 10, `padding:'8px 12px'`, 복용약 배지, 삭제 `close` 18px, `aria-label="{항목} 삭제"`) + 입력(`height:44`, `padding:'0 12px'`, radius 10, `border 1px outline`, 15px) + `추가` 버튼(`height:44`, `padding:'0 16px'`, radius 10, `bg primary`, `#fff`, 15/500).
- 알레르기 유형 선택 칩(`ALLERGY_TYPES`) `minHeight:44`, pill, 선택 시 `1.5px solid primary` + `bg primary-container` + 글자 primary; 비선택 `1px outline-variant` + `bg surface`.
- 최하단 `HcBtn` `저장하기`(저장 중 `저장 중…`): 입력칸에 남은 값까지 병합(`mergeHcPendingInputs`)해 `upsertHealthCard` 저장 → 성공 시 `저장이 완료됐어요` 스낵바 + 건강카드 메인(`setScreen('healthcard')`) 복귀. 헤더 `arrow_back`도 같은 복귀.

**과별 건강카드 바텀시트 `SpecialtyCardSheet` (z 55)**

- 루트 `data-specialty-sheet-root`, `zIndex:55`; 스크림 `rgba(0,0,0,0.4)`(`data-specialty-scrim`).
- 루트 `position:fixed; inset:0; zIndex:55; display:flex; justifyContent:center; alignItems:flex-end` 안 패널 `data-specialty-sheet`, `role="dialog" aria-modal="true" aria-label="과별 건강카드 편집"`, `position:relative; width:100%; maxWidth:var(--app-max-w); boxSizing:border-box; maxHeight:88vh`, `bg elevated-surface`, `borderRadius:'24px 24px 0 0'`, `boxShadow:'0 8px 24px rgba(0,0,0,0.18)'`, `paddingBottom:'env(safe-area-inset-bottom)'`.
- 핸들 36×4; 헤더 `medical_services` 24 primary + `과별 건강카드` 20/28 700 + 닫기 48×48(`aria-label="과별 건강카드 닫기"`); 부제 `진료과를 고르고, 그 과에서 늘 알려 둘 이력을 적어 두세요.` 14/20 variant.
- 과 선택 옵션(`data-specialty-option`): 이미 저장된 과 + `SPECIALTY_HINTS` 추천 진료과 + `catList`(단 `일상·증상` 제외, 이미 specialtyDraft에 있으면 포함) 순. pill `minHeight:44`, `padding:'0 14px'`, radius 9999, 선택 시 `1.5px solid primary` + `bg primary-container` + 글자 primary/700, 비선택 `1px outline-variant` + `bg surface` + variant/500.
- `다른 과 직접 입력` input(44, radius 10, border 1px outline) + `과 추가` 버튼(44, radius 10, border 1px outline-variant, 14/500).
- 현재 과 편집(`data-specialty-editor={current}`): 10px 점 + 과 이름 16/24 700 + `${n}개` pill(`bg surface-container`, 13/600) → 추천 항목(`data-specialty-hint`) `minHeight:40`, pill, `1px dashed outline-variant`, 13/500 variant + `{hint}` → 추가된 항목 행(`bg surface-container`, radius 10, `padding:'8px 12px'`, 삭제 `close` 18px) → 직접 입력 input(44) + `추가` 버튼(44, primary, #fff, 15/500).
- 최하단 `HcBtn` `저장하기`/`저장 중…`: 대기 입력값까지 합쳐 정규화 저장 → `저장이 완료됐어요`.

### 6.5 MY(프로필)와 MY 하위 화면

**ProfileScreen (`screen==='profile'`, 탑바 타이틀 `MY`, GNB 라벨 `프로필`)**

- 스크롤 영역 `backgroundColor:'#ffffff'`, `padding:'0 16px 32px'`.
- 프로필 요약 카드: `bg #f3eff8`, radius 20, `padding:20`, `marginTop/Bottom:16`. 라벨 `내 계정` 14/500 `#64576e`; 이름 23/700 `#25232a`(미로그인 `나의 건강 기록장`); 아이디·이메일 14px `#514a59`; 우측 마스코트 `/assets/splash_mascot.png` 99×92; 비로그인 시 `로그인 / 회원가입` 버튼(높이 36, pill, primary).
- 저장 위치 카드: `bg #f7f7f7`, radius 16, `padding:'14px 18px'`, `marginBottom:24`; 좌 `새로 쓰는 기록`(`클라우드 저장`/`이 기기에 저장`), 우 `옮기지 않은 기록`(`이 기기에 저장`/`-`); 1px `#d8d7da` 구분선.
- **아이폰 PWA 안내** (`data-pwa-guide`): 저장 위치 카드 바로 아래 `bg #f7f7f7`, radius 16, `padding:'14px 18px'`, `marginTop:-12; marginBottom:24`; `ios_share` 20 `#59575d` + `아이폰 사파리에서 **공유 버튼 → 홈 화면에 추가**를 누르면 앱처럼 열려요.` 14/20 `#59575d`(강조 `#25232a`).
- 섹션 제목 18/700 `#25232a`, `marginBottom:12`. `PRow`: 패딩 `0 8px`, 제목 16/24 500 `#25232a`(danger `--color-error`), 부제 13/20 `#635f67`, 우측 `›` 22px, 하단 1px `#ebebeb`.
- `기록 관리`: `기기 기록 옮기기`, `내 데이터 관리`.
- `고객지원 및 정책`: `고객센터`, (로그인 시) `약관 동의 설정`, `개인정보처리방침`, `이용약관`, `오픈소스 라이선스`.
- 로그인 상태: `로그아웃`, `회원탈퇴`(danger, `window.confirm` 후 `delete_user` RPC). 비로그인: `로그인 / 회원가입`.

**ConsentSettingsScreen (`약관 동의 설정`, z 50)**

- `data-consent-screen`, `role="dialog" aria-label="약관 동의 설정"`, `position:fixed; inset:0; zIndex:50; bg background; maxWidth:var(--app-max-w); margin:0 auto`; `TopAppBar type="Back" title="약관 동의 설정" hideAction`.
- `필수 동의` 섹션: 설명 `서비스 이용을 위해 꼭 필요한 항목이에요.`; 카드(`bg surface`, `radius-lg` 16, `border 1px outline-variant`, `padding:'4px 12px'`) 안 4개 행(`data-consent-required`): `만 14세 이상`, `서비스 이용약관`, `개인정보 수집·이용`, `민감정보(건강정보) 수집·이용`; 각 행 `minHeight:56`, 라벨 15/22, `Badge color="Primary" label="동의함"`, 문서가 있으면 `보기` 버튼(`minWidth/minHeight:48`, 13/20 500 primary, 밑줄, `aria-label="{라벨} 보기"`).
- `선택 동의` 섹션: 설명 `동의하지 않아도 서비스를 이용할 수 있어요. 언제든지 바꿀 수 있어요.`; 카드 안 2개 행(`data-consent-optional`):
  - `AI 기록 정리·음성 입력 국외 이전 동의`(`ai_transfer_agreed`): 제목 15/22 500 + `보기`(→ `ai_transfer` 문서) + 설명 12/18 variant `동의하면 AI 채팅 정리, 음성 입력, 사진·PDF 자동 읽기를 쓸 수 있어요.` + 토글.
  - `서비스 소식·업데이트 알림(마케팅) 수신 동의`(`marketing_agreed`): 제목 15/22 500 + 토글.
- `ToggleSwitch`: 버튼 56×48(`role="switch"`, `aria-checked`, `aria-label`, `data-consent-switch`), 트랙 48×28 radius 9999(`checked` → `primary`, OFF `#c9c4d0`), 썸 22×22 흰 원(`top:3; left: checked ? 23 : 3`, `boxShadow:'0 1px 3px rgba(0,0,0,0.25)'`), `transition` 0.15s, 저장 중 비활성 `opacity:0.6`.
- 동작: 토글 시 `profiles`(부분 프로필이면 동의 컬럼만 upsert) + `auth.updateUser` 메타데이터 동기화, 성공 `설정을 저장했어요`, 실패 시 롤백 + `설정을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.`.

**DataManagementScreen (`내 데이터 관리`, z 50)**

- `TopAppBar type="Back" title="내 데이터 관리" hideAction`. 본문 패딩 `16px 16px 24px`, `gap:24`.
- 헤딩 24/32 700 두 줄: `내가 남긴 기록,` / `내가 관리해요`; 설명 `건강 기록과 사진은 이 기기에 보관해요. 계정이나 클라우드에 백업하지 않아요.` 16/24 variant.
- `저장되는 내용` 카드: `bg elevated-surface`, `radius-lg` 16, `padding:24`, `gap:16`; 제목 20/28 700; 항목 16/24.
- `일괄 가져오기 · 내보내기`: `ListItem` 2개(CSV 가져오기 `date,category,title,hospital,body,cost,planned 형식`, 현재 기록 CSV 내보내기), 카드 `radius-lg`, `overflow:hidden`, 행 사이 1px `outline-variant`(`marginLeft:16`).
- `기록 삭제`: 안내 16/24 variant + `이 기기의 기록 모두 삭제` `ListItem`(`titleColor="var(--color-error)"`) → `Dialog Destructive`.
- 하단 안내 14/20 variant: `전체 삭제 후에는 되돌릴 수 없어요.` / `삭제 전에 대상 내용을 다시 확인해 주세요.`.

**SupportScreen (`고객센터`, z 50, step `main`/`form`/`done`)**

- 공통: `TopAppBar type="Back" hideAction` + 풀스크린 `bg background maxWidth var(--app-max-w)`. 문의 접수 완료 화면(`done`)은 `padding:'0 16px calc(32px + env(safe-area-inset-bottom))'`.
- `main`: 안내 14/21 variant; 운영자 문의 이메일 카드(`data-support-email`, `bg elevated-surface`, `radius-lg`, `padding:'16px 20px'`) + `mailto:` 링크 16/600 primary; `자주 묻는 질문` 18/700 + 아코디언 `ListItem`(`aria-expanded`, 열리면 답변 14/21 variant, `data-faq-answer`); `직접 문의하기` 18/700 + 카드(`padding:20`, `gap:12`) 안 `문의 작성` 버튼(`height:52`, pill, primary, 15/600); 하단 건강정보 첨부 금지 안내 12/18 muted.
- `form` (`문의 작성`): 안내 14/21 variant; `문의 유형` select(`height:52`, radius 12, `border 1.5px outline-variant`, `bg surface-container`, 15px, 우측 chevron SVG); `답변 받을 이메일` input(52, radius 12, 동일 스타일); `문의 내용` textarea(`minHeight:140`, `padding:16`, radius 12); 경고 `건강 기록이나 진료 자료는 입력하지 마세요.` 13/500 error; 오류 `data-support-error` `role="alert"`; 동의 체크(20×20 radius 4, 체크 시 primary) + 문구 13/20; 하단 고정 `문의 보내기`(`height:56`, pill, primary, 16/600, 미완성/전송 중 `opacity:0.45`, 문구 `전송 중…`).
- `done` (`문의가 접수됐어요`): 중앙 정렬, 80×80 `primary-container` 원 + `check` 36 primary, 제목 22/700, 설명 14/21 variant, 안내 카드(`bg surface-container`, radius 16, `padding:20`), `프로필로 돌아가기`(`height:56`, pill, primary, 16/600), 하단 13 muted.

**PolicyOverlay (`개인정보처리방침`·`이용약관`·`오픈소스 라이선스`·민감정보·AI 이전 등, z 70)**

- `zIndex:70`, `bg background`, `maxWidth:var(--app-max-w); margin:0 auto`; `TopAppBar type="Back" title={doc.title} hideAction`.
- 본문 `padding:'16px 20px 40px'`, `gap:20`; 각 섹션 제목 16/24 700, 본문 14/22 400 variant `whiteSpace:'pre-line'`.
- `POLICY_DOCS`는 `src/lib/policies.ts`. `privacy` 문서 맨 아래에 새 창 링크 `개인정보처리방침 웹페이지로 새 창에서 보기`(`href="/privacy.html"`, `target="_blank"`, `data-privacy-page-link`, 13/19 600 primary 밑줄).
- 법무 문구: 시행일 `2026년 12월 20일`, 운영자(성명/상호) `김지현`, 문의 이메일 `jgim53722@gmail.com`, AI 이전 사업자 `Google LLC (미국) — Gemini API`, 무료 티어 단계라 모델 학습·품질 개선에 활용될 수 있음 고지 + 스토어 정식 출시 시 유료 모델 전환 예정.
- `SupportScreen` `main` 상단 문의 이메일도 `jgim53722@gmail.com` 표시(운영자 문의 이메일). FAQ 4개 아코디언.

### 6.6 기록 채팅 오버레이 (`ChatOverlay`, z 50)

- 루트: `position:fixed; inset:0; zIndex:50; bg var(--color-elevated-surface)`(다른 오버레이의 `background`와 달리 흰색 표면), `maxWidth:var(--app-max-w); margin:0 auto`; `TopAppBar type="Back" title="기록하기" hideAction`.
- 스크롤: `flex:1; overflowY:auto; padding:16; gap:16`.
- `chatMode`: `'record' | 'healthcard' | 'past'`; `chatStep`: `'greeting' | 'preview' | 'edit'`.
- **세션 유지 (`src/lib/chatSession.ts`)**: 사용자별 키 `healstory.chat_session.<userId|guest>`에 `chatMessages`·`draft`·`batchDrafts`·`newMedSuggestion`·`chatStep`·`chatMode`·`chatQuestion`·`chatExtracted`를 저장·복원. 계정 전환 시 이전 사용자 대화가 새 키로 넘어가지 않게 복원이 끝난 뒤 같은 키일 때만 저장. 채팅을 닫거나 앱을 다시 열어도 대화·미리보기 초안 복원(`openChat(..., {fresh:true})`인 검사 결과 기록만 새 주제로 초기화). 저장 완료 시 `saved:true` 말풍선 `✅ 기록을 저장했어요! 다음 기록은 새로 말씀해 주세요.`(검사 결과는 `✅ 검사 결과를 기록했어요! …`)가 남고, `/api/chat`에는 **마지막 `saved` 표시 이후의 최근 6개 메시지**(`CHAT_API_MAX_MESSAGES=6`)만 전송·앞의 assistant 말풍선 제거·`saved` 표시는 전송 안 함.
- **메시지 렌더링**: 말풍선 `data-chat-message={role}`, 사용자 `bg primary`/`#fff`, AI `bg chat-reply`/`on-surface`, `maxWidth:80%`, `padding:'10px 14px'`, radius 16, 15/22 400. AI 말풍선만 `AiMessageBody` 안전 마크다운 렌더러: `#`~`######` 소제목 → 굵은 소제목(`data-ai-heading`, `fontWeight:700`, `marginTop:8`), `**강조**` → `<strong>`, 줄 시작 `-`/`*`/`•` → `•` 불릿(`data-ai-bullet`), 빈 줄 → 8px 여백. `dangerouslySetInnerHTML` 미사용 — HTML·스크립트 문자열은 일반 텍스트로만 표시.
- **greeting (AI 대화)**
  - AI 첫 안내 말풍선: `bg var(--color-chat-reply)` `#F4F2F7`, `borderRadius:16`, `padding:16`, `gap:8`, 좌측 꼬리(14×14 같은 색, `left:0; top:12`, `rotate(-45deg)`).
    - 일반: 제목 18/26 500 `진료 내용을 편하게 말해줘요`, 본문 14/21 400 variant `진료, 증상, 지난 기억 모두 괜찮아요.\n날짜를 몰라도 기록할 수 있어요.`
    - `healthcard`: `기본 건강카드를 먼저 만들어요` / `복용 중인 약, 알레르기, 기록한 증상·부작용 중\n생각나는 것만 편하게 말해줘요.\n생각나는 것만 말해도 괜찮아요.`
    - `examContext`: `검사 결과를 기록할게요` / `data-exam-result-guide` 문구(6.2 참조).
  - **스타터 칩 표시 조건**: `chatStep==='greeting' && chatMode==='record' && !examContext`이고 진행 중 대화가 없거나(`hasActiveConversation`), 미리보기 취소로 `chatStartersForced`가 켜졌거나, 마지막 말풍선이 `saved`일 때.
  - 스타터 칩: `STARTERS = ['진료를 다녀왔어요', '예전에 다녀온 진료 추가하기', '검사 예약이 있어요', '저장된 내 기록 요약해줘']`. `height:48`, `padding:'0 16px'`, `bg surface`, `border 1px outline-variant`, radius 12, 16/500 primary, `data-chat-starter`. `예전에 다녀온 진료 추가하기`는 `setChatMode('past')` + `handleSend('예전에 다녀온 진료를 추가로 기록하고 싶어요. 질문해줘.','past')`.
  - **`처음 질문으로` 칩** (`data-chat-back-starters`, 2026-12-23): 대화 중(스타터 숨김 · `chatBusy` 아님 · `healthcard` 아님)일 때 입력창 바로 위 우측 영역에 표시. `minHeight:36`, `padding:'0 12px'`, pill, `bg primary-container`, `border 1px primary`, 13/18 600 primary, `restart_alt` 16px. 누르면 대화 메시지는 보존하고 초안·오류만 정리해 스타터 4개로 복귀(`chatStartersForced=true`, `past`→`record`).
  - 로딩: 8×8 `primary` 원 `spin 1s linear infinite` + `data-chat-progress` 문구(`정리하는 중...`, 또는 `past` 다줄 `이전 기록을 하나씩 정리하고 있어요 (10~20초 정도 걸려요)`, 사진 2장 이상 `사진을 하나씩 읽고 정리하고 있어요 (10~20초 정도 걸려요)`).
  - 오류 박스: `bg error-container`, radius 12, `padding:14`, `gap:10`; 텍스트 14/20 `on-error-container`; `다시 시도`(높이 32, `padding:'0 14px'`, pill, `bg on-error-container`, `color error-container`, 13/600); 상세가 있으면 `오류 내용 보기` 12 밑줄 → 오류 상세 모달(z 90, `rgba(0,0,0,0.45)`, maxWidth 340, radius 16, `padding:20`, `gap:12`).
  - `friendlyChatError()` 문구: high demand/503/429 → `지금 이용자가 많아 AI 정리가 잠시 지연되고 있어요. 잠시 후 다시 시도해 보시겠어요?`; network/timeout → `인터넷 연결이 잠시 불안정해요. 연결을 확인한 뒤 다시 시도해 주세요.`; 기타 → `잠시 오류가 생겨 정리를 완료하지 못했어요. 다시 시도해 보시겠어요?`.
  - **인라인 AI 동의 카드** (`data-inline-consent-card`, `role="region" aria-label="AI 전송 동의"`, 2026-12-21): 로그인 사용자의 `ai_transfer_agreed===false`일 때 채팅 아래(`margin:'0 16px 10px'`, `padding:'14px 16px'`, radius 16, `bg primary-container`, `border 1px primary`)에 바로 보인다. 제목 `AI 기록 정리를 쓰려면 동의가 필요해요` 14/700 `on-primary-container`; 안내 `보낸 내용은 AI 정리를 위해 국외 서버로 전송돼요. 동의하면 바로 정리해 드려요.` 13/19 variant + `내용 보기`(`data-inline-consent-doc`, `ai_transfer` 문서); 보내려던 내용이 있으면 `data-inline-consent-pending` `보내려던 내용은 그대로 두었어요. 동의하고 바로 정리할게요.` 13/18; 버튼 `지금 동의하고 바로 정리하기`(`data-inline-consent-agree`, 높이 44, pill, primary, 저장 중 `동의 저장 중…`). 동의 시 로그인은 `profiles` upsert(`ai_transfer_agreed:true`) + `auth.updateUser` + 로컬반영 후 보관한 내용으로 바로 `/api/chat`·`/api/health-card` 이어 전송, 게스트는 `healstory.ai_transfer_agreed` 저장. 동의 전 전송은 API 호출 없이 보관하고 안내, 음성 입력은 카드에서 동의하라는 스낵바.
- **preview/edit (record 모드)**
  - 제목 `이렇게 기록할까요?` 20/28 700; `RecordPreview`(제목, 상태 `{카테고리} · 예정 기록|다녀온 진료`, 날짜·병원·비용 필드, 안내); `edit` 단계면 `RecordEditField` 제목·날짜·병원·금액·내용 + 카테고리 `<select>`(`data-draft-category`, `categoryOptions(draft.category, catList 이름)` 옵션)을 `bg surface`, radius 16, `padding:16`, `gap:8`에 배치.
  - 복용약 제안 박스(`data-med-suggestion-box`): `bg primary-container`, radius 12, `padding:16`, `gap:10`; 라벨 `복용약 카드에 추가할까요?` 14/500 `on-primary-container`; 각 약 행 `data-med-suggestion` `bg surface`, radius 12, `padding:'6px 8px 6px 12px'`; 빈도 버튼 `data-med-freq` `[루틴]`/`[간헐]` 13/700, 루틴 `bg primary`/#fff, 간헐 `bg surface-container`/variant, radius 8, `padding:'4px 8px'`(누르면 토글); 이름 14; `추가` 버튼 14/600 primary + `add` 16px; `괜찮아요` 13 muted. 이미 건강카드에 있는 약은 숨김. 추가 시 스낵바 `[루틴] 약이름을(를) 복용약에 추가했어요.`.
  - `RecordReviewActions` (편집 단계에서는 `취소`가 preview로 복귀).
  - `작성한 원문 보기/닫기`: `height:48`, `padding:'0 24px'`, 16/500 primary, 배경 없음; 펼치면 `bg surface`, radius 12, `padding:16`, 16/24 400 `pre-wrap`.
- **일괄 등록 미리보기(`batchDrafts`)**: 카드 `bg surface`, radius 16, `padding:16`, `border 1px outline-variant`; 제목 `총 N건의 기록을 찾았어요` 16/700; 행 `bg surface-container`, radius 12, `padding:'10px 12px'` + 제외 버튼 `close` 18; 하단 `취소`(flex 1, 44, pill, outline)/`N건 모두 저장`(flex 2, 44, pill, primary, #fff, 14/600).
- **첨부**: 썸네일 72×72 radius 8, PDF 칩 `height:72`, `padding:'0 12px'`, `bg surface-container`, radius 8, `picture_as_pdf` 20 primary, 12px 파일명; 삭제 버튼 20×20 원(`top:-4; right:-4`, `aria-label="첨부 삭제 {파일명}"`); 안내 `첨부한 사진·PDF는 전송하면 AI가 읽어 건강 기록으로 정리해요. (한 번에 최대 3개, PDF는 3MB까지)` 13/18 variant(`data-chat-attachment-hint`). 첨부가 있을 때(`chatMode!=='healthcard'`) 그 아래 `MedicalDisclaimerNote kind="attachment"`(`data-disclaimer="attachment"`) `선택한 사진·PDF만 글자 정리에 사용해요. 주민등록번호 등 민감한 정보는 가리고 올려 주세요.` 12/18 muted.
- **비로그인 배너**: `bg primary-container`, `padding:'10px 16px'`, 상단 1px `outline-variant`; 문구 `로그인하면 기록을 저장할 수 있어요` 13/18 + `로그인` 13/600 primary + 닫기 18px; 닫으면 `healstory.guest_chat_banner_dismissed='1'`.
- **`AI 없이 직접 입력하기` 칩**: composer 바로 위 우측 정렬, `padding:'0 16px 6px'`; `minHeight:36`, `padding:'0 12px'`, pill, `bg surface`, `border 1px outline-variant`, 13/18 500 variant, `edit_note` 16px, `data-manual-entry-chat`, `aria-label="직접 입력하기"`; `chatStep==='greeting' && chatMode!=='healthcard'`일 때만.
- **AI 참고용 고지(상시)**: composer 바로 위 `MedicalDisclaimerNote kind="chat"`(`data-disclaimer="chat"`, 12/18 muted, 가운데 정렬) `AI 정리 결과는 참고용이며 오류가 있을 수 있어요. 진단·처방 판단은 의사와 상의하세요.` — 인사·미리보기·요약 등 모든 채팅 상태에서 항상 보인다.
- **Composer**: `ChatComposerFilled` (`borderTop:'1px solid var(--color-outline-variant)', flexShrink:0, paddingBottom:'calc(var(--spacing-lg) + env(safe-area-inset-bottom))'`).
- **첫 녹음 전 1회 마이크 사용 안내 모달** (`data-mic-notice-root`, z 95, `rgba(0,0,0,0.45)` 스크림, 2026-12-23): 마이크 버튼을 처음 누를 때 `healstory.mic_notice_seen==='1'`이 아니면 녹음을 시작하지 않고 모달을 띄운다. `data-mic-notice` (`role="dialog" aria-modal="true" aria-label="마이크 사용 안내"`, `maxWidth:340`, radius 16, `padding:20`, `gap:12`, `boxShadow:'0 8px 32px rgba(0,0,0,0.2)'`): `mic` 22 primary + `마이크 사용 안내` 16/700, 본문 `음성을 텍스트로 바꾸기 위해 마이크 권한을 사용해요. 변환된 텍스트 외의 음성은 따로 저장하지 않아요.` 14/21 variant, `확인하고 말하기`(`data-mic-notice-confirm`, 높이 44, pill, primary), `취소`(`data-mic-notice-dismiss`, 높이 36, 텍스트). 확인 시 `healstory.mic_notice_seen='1'` 저장 후 녹음 시작.
- **마이크 녹음 상수**: `MIC_MIN_RECORDING_MS=600`, `MIC_MIN_AUDIO_BYTES=1024`, `MIC_PEAK_THRESHOLD=0.01`, `MIC_AUDIO_BITS_PER_SECOND=32000`, `MIC_TIMESLICE_MS=250`, 무음 안내 `음성이 들리지 않았어요. 다시 말씀해 주세요.`. 권한/장치 오류 스낵바 문구는 코드 참조.
- **즉답 처리 중 진행/검사 결과**: `openChat(..., {fresh:true})`는 검사 결과 기록 문맥에서만 새 주제 초기화.

### 6.7 기록 상세·수정 + 미트볼 메뉴 (`DetailOverlay`, z 50)

- 루트: `position:fixed; inset:0; zIndex:50; bg var(--color-background)`, `maxWidth:var(--app-max-w); margin:0 auto`; `TopAppBar type="Back" title={isEditing ? '기록 수정' : '기록 상세'} hideAction`. 뒤로가기는 수정 중이면 보기 모드로, 아니면 닫기.
- 본문 `padding:16`:
  - 메타 행: `CatDot` 8px + 카테고리 12px `on-surface-muted` + 예정이면 `Badge Neutral '예정'`.
  - 제목 `h1`: `--text-headline-small` 18/26 700.
  - **본문 카드**(`position:relative`, `bg var(--color-surface)`, `borderRadius:var(--radius-lg)` 16, `border:1px solid var(--color-outline)`, `padding:16`, `gap:12`, `marginBottom:12`):
    - 보기 모드: 우측 상단 **미트볼 버튼** `data-record-menu` (`top/right: var(--spacing-xs)` 4px, 48×48, `aria-label="기록 메뉴"`, `aria-haspopup="menu"`, `aria-expanded`, 아이콘 `more_vert` 24 `on-surface-variant`). 첫 `RecordField`(`날짜`)에 `paddingRight:'var(--spacing-3xl)'`(48px)로 겹침 방지.
    - 미트볼 메뉴(열림 시): `role="menu" aria-label="기록 메뉴"`, `top:'calc(100% + 4px)'`, `right:0`, `minWidth:160`, `bg elevated-surface`, `border 1px outline-variant`, `borderRadius:var(--radius-md)` 12, `boxShadow:'0 6px 20px rgba(0,0,0,0.16)'`, `padding:4`, `zIndex:20`(카드 로컬). 항목 `role="menuitem"` 높이 48, `padding:'0 16px'`, radius 8, 14/20 500: `수정하기`(on-surface) → 수정 모드, `삭제하기`(`--color-error`) → `이 기록을 삭제할까요?` Dialog. 토글·바깥 클릭·Escape로 닫힘, 대상 변경·수정 모드 진입 시 닫힘.
    - 보기 필드: `RecordField` 날짜·병원(있으면)·비용(있으면)·내용. 날짜 미확인은 `날짜 미확인`.
    - 수정 모드: 미트볼·메뉴 숨김, `RecordEditField` 제목·날짜·병원·비용·내용(multiline) + 카테고리 `<select>`(`data-detail-category`, `categoryOptions(detailEdit.category, catList 이름)`) + `저장하기`(`padding:12`, pill, primary, `on-primary`, 14/500).
  - 첨부 카드(있으면): `bg surface`, radius 16, `border 1px outline`, `padding:16`, `marginBottom:12`; 제목 `첨부 파일` 14/20 500; 이미지 80×80(클릭 시 사진 뷰어 z 80), PDF 버튼 `bg surface-container`, radius 8, `picture_as_pdf` 20 primary.
  - 보기 모드 하단: 테두리형 `수정하기` 버튼만(`padding:12`, radius 16, `border 1px outline`, 배경 없음, 14/500 on-surface). 빨간 삭제 버튼 없음(2026-12-19 제거).

### 6.8 직접 입력 오버레이 (`ManualInputOverlay`, z 55)

- `zIndex:55`, `bg background`, `maxWidth:var(--app-max-w); margin:0 auto`; `TopAppBar type="Back" title="직접 입력하기" hideAction`.
- 안내 `AI 없이 직접 적어서 저장해요. 제목만 있으면 날짜를 몰라도 저장할 수 있어요.` 14/21 variant.
- `RecordEditField` 제목·날짜·병원·비용·내용 + 날짜 미확인 체크(`data-manual-date-unknown`, 20×20 체크박스) + 카테고리 select(`catList` 옵션, 높이 52, radius 12) + `예정된 일정이에요` 체크(`aria-pressed`). 입력 표면은 `RecordEditField` 기본: `radius-md` 12, `padding:12`, `border 1px outline-variant`, 16/24.
- 오류 `data-manual-error` `role="alert"` 13px error.
- 하단 고정 바: `padding:'12px 16px 24px'`, `borderTop 1px outline-variant`, `bg background`; `저장하기`(`data-manual-save`, `width:100%`, `height:52`, pill, `bg primary`, #fff, 16/600).

### 6.9 온보딩·인증 화면

**OnboardingView (`data-onboarding-view`)** (2026-12-21 STEP 2에서 카피·동선 교체)

- 루트: `height:var(--app-vh); maxHeight:var(--app-vh); minHeight:0; display:flex; flexDirection:column; overflow:hidden; bg background`.
- 상단 `건너뛰기` 영역: `flexShrink:0; padding:'4px 8px 0'` 우측 정렬; 버튼 `minHeight:44`, 14px variant. 마지막 장에서는 미표시. 건너뛰기는 별도 저장 화면 대신 **마지막 장으로 바로 이동**한다.
- 본문(`data-onboarding-content`): `flex:1; minHeight:0; overflowY:auto; alignItems:center; padding:'8px 24px 12px'`. 일러스트 `maxWidth:342; aspectRatio:'390 / 400'; height:auto`; 제목 24/34 700 `letterSpacing:-0.5`; 설명 15/22 variant `whiteSpace:pre-line`; 도트(활성 8px primary, 비활성 6px `#BDBDBD`, `gap:8`, `marginTop:auto`).
- 슬라이드 3장(문제 → 미래 → 진료실 순간):
  1. `진료실 앞에서\n기억이 안 날 때` — `지난번 무슨 약을 먹었는지, 어느 병원에 갔는지\n떠오르지 않아 당황했던 적 있나요?` (`다음`)
  2. `한 줄만 말하면\n내 몸의 기록이 완성돼요` — `“어제 내과 다녀왔어요” 한마디면\nAI가 진료 기록과 건강카드로 정리해요` (`다음`)
  3. `진료실에서\n바로 꺼내 보세요` — `복용약·알레르기·진료 기록을 한 장에 모아,\n기기 또는 계정에 안전하게 보관해요` (`시작하기`)
  - 과장·부정확했던 `기기에 암호화하여 저장` 문구는 제거("실제 구조에 맞게 `안전하게 보관`으로 정정").
- 하단 CTA(`data-onboarding-cta`): `flexShrink:0; padding:'12px 16px calc(16px + env(safe-area-inset-bottom))'; bg background; flexDirection:column; gap:8`.
  - 1·2번째 장: `다음`(`data-onboarding-next`, `width:100%; height:48`, pill, primary, 16/600 #fff).
  - **마지막 장 — 저장 방식 선택 통합**(구 `StorageSelectView` 제거): `이 기기에 저장하고 시작하기`(`data-onboarding-device`, primary pill, 높이 48, `storage_mode='device'` 저장 후 기기 모드 홈) / `계정으로 저장하기`(`data-onboarding-account`, `border 1px #909090` outline pill, 높이 48 → `LoginView`) / 공통 안내 `저장 방식은 나중에 MY에서 바꿀 수 있어요` 13/18 variant. 신규 구글 사용자(`newUserOnboarding`)는 `시작하기`(`data-onboarding-next`)로 메인 진입.

**LoginView**

- `height:var(--app-vh); maxHeight:var(--app-vh); overflowY:auto; bg background`; 내부 `position:relative; minHeight:700`.
- 좌상단 뒤로가기(기기 저장 모드 복귀, `aria-label="기기 저장 모드로 돌아가기"`, 14px + `arrow_back` 20), 제목 `이메일 로그인` 22/32 700, 부제 14/22 variant, 선택적 공지 `data-auth-notice` 13/19 500 primary.
- `FloatInput` 이메일(email) + 비밀번호(password, 눈 토글), `아이디 찾기 · 비밀번호 찾기` 13px `#909090`, 오류 13px error.
- `이메일로 로그인하기` 버튼(`authPrimaryBtn`): `position:absolute; left:16; right:16; width:'auto'; height:48`, `borderRadius:100`, primary, 16/600, 로딩 시 `opacity:0.6` (320px에서도 좌우 16px 유지).
- `또는` 구분선(1px `outline-variant` + 13 muted), `Google로 계속하기`(`authGhostBtn`: 같은 크기, border 1px #909090, 투명, Google 로고 18px, 16/600 on-surface), `계정이 없으신가요? 회원가입` 인라인 링크(`authInlineRow`/`authInlineText`/`authInlineLinkBtn` — 글자 줄 높이 22px와 버튼 세로 중심 일치), `로그인 없이 기기 저장으로 계속하기` 밑줄 14 variant.

**TermsView (`이용 약관 동의`)**

- `height:var(--app-vh)` flex column; 본문 `flex:1; minHeight:0; overflowY:auto; padding:'16px 16px 24px'`.
- 제목 24/34 700 `이용 약관 동의`, 부제 14/22 variant.
- `전체 동의` 카드(`bg surface-container`, radius 16, `padding:'16px 20px'`, 16/600) + 체크박스 24×24 radius 6(체크 primary, 미체크 테두리 `#c0b8cc`, 체크 SVG 14px).
- 개별 6항목: `[필수]` 4개(`만 14세 이상입니다`, `서비스 이용약관 동의`, `개인정보 수집·이용 동의`, `민감정보(건강정보) 수집·이용 동의`) + `[선택]` 2개(`AI 기록 정리·음성 입력 국외 이전 동의`, `서비스 소식·업데이트 알림(마케팅) 수신 동의`). `[필수]` 태그 primary/600, `[선택]` on-surface-muted/400. 항목 문구 15/22; `전문 보기` 13/22 `#909090` 밑줄(버튼 최소 크기 해제·줄높이 22px 정렬).
- 하단 고정 바(`borderTop 1px outline-variant`): `다음`(`height:52`, pill, primary, 16/600; 필수 4개 미체크 시 `opacity:0.38`, disabled).
- 동의 시각(`terms_agreed_at`, `sensitive_agreed_at`)·플래그(`ai_transfer_agreed`, `marketing_agreed`, `age14_agreed`, `service_terms_agreed`, `privacy_agreed`)를 가입 metadata + `profiles`에 저장.

**SignupView / GoogleSignupView / ResetPasswordView / ForgotView / SignupCompleteView**

- `SignupView`: `height:var(--app-vh)` flex column + 스크롤 본문; `FloatInput` 5개(닉네임·아이디(+`중복 확인` 버튼)·이메일·비밀번호·비밀번호 재입력, 모두 `minHeight:56; flexShrink:0`). 검증 규칙은 `src/lib/profiles.ts`(`validateNickname` 2~20자, `validateUsername` `^[a-z0-9_]{4,20}$`, `validateEmail`, `validatePassword` 8자 이상, 재입력 일치). **이메일 사전 중복 차단**: `signUp` 전에 `check_email_available(p_email)` RPC 호출 → 이미 가입된 이메일이면 `signUp` 없이 스낵바 `이미 가입한 적이 있어요. 로그인으로 이동할게요.` + 이메일 유지한 채 `LoginView`로 이동(비밀번호 칸 비움). RPC 미설치 환경에선 `signUp` 응답 `identities: []`로 같은 fallback. 가입 후 6자리 OTP(재전송 60초 쿨다운). 가입에 이름·전화번호·생년월일·성별을 요구하지 않는다(닉네임·아이디·이메일·비밀번호만). 로그인은 이메일이 기본이고 추가 소셜은 Google만 둔다(카카오 등 없음).
- `GoogleSignupView`: `FloatInput` 닉네임·아이디·비밀번호·비밀번호 재입력 (구글 이름·이메일 프리필). 이미 가입 완료된 구글 회원 및 2026-12-16 22:30 KST 이전 기존 구글 회원은 바로 메인 진입.
- `ResetPasswordView`: `새 비밀번호`·`새 비밀번호 재입력` (`FloatInput type="password"`, `autoComplete="new-password"`). URL `type=recovery` 또는 `PASSWORD_RECOVERY` 이벤트에서 진입, 성공 시 `signOut()` 후 `비밀번호를 변경했어요. 새 비밀번호로 로그인해 주세요` 안내.
- `ForgotView`: `아이디 찾기`/`비밀번호 찾기` 탭, 이메일 입력만(비밀번호 칸·눈 버튼 없음). 아이디 찾기는 `find_username_by_email` RPC → 마스킹된 아이디(`ji*****01`), 미설치 시 `준비 중` 안내. 비밀번호 찾기는 `resetPasswordForEmail`.
- `SignupCompleteView` (`zIndex:120`, `bg var(--color-surface)`): 색종이 12개(`confettiFall`), 마스코트 `/assets/signup_complete.png` 220×220(`mascotPop 0.7s`), 제목 `가입이 완료됐어요` 24/32 700, `반가워요, {닉네임}님!` 15/22(닉네임 primary 굵게), 하단 `홈으로`(`left/right:16`, `bottom:calc(32px + env(safe-area-inset-bottom))`, `height:52`, pill, primary, 16/600).
- **게스트 이관 확인 모달**: 클라우드 모드 진입 시 기기 저장 기록(`onrecord.entries.v1`)·건강카드(`healstory.health_card`)가 있으면 사용자당 앱 실행 1회 `기기에 저장된 기록 N건과 건강카드를 계정으로 옮길까요?`(`옮기기` 시 모두 성공 후 로컬 정리, 실패 시 유지). MY `기기 기록 옮기기`도 같은 이관 함수.
- **OAuth/세션 복원 (`src/lib/authInit.ts`)**: OAuth 콜백(`access_token`·`refresh_token`·`code`)이 있으면 `storage_mode='device'`를 무시·제거하고 세션 복구. `isCloud = !!session && !deviceMode`. '로그인 없이 기기 저장으로 계속하기'는 세션이 없을 때만 기기 모드 전환.

### 6.10 첫 방문/닫기 힌트와 저장 키

| 힌트/상태 | 표시 조건 | 닫힘·저장 | localStorage 키 |
|---|---|---|---|
| 홈 FAB 말풍선 `기억나는 내용을 남겨보세요` | 메인 진입(`inMain`) + `records.length===0` + 키 없음 | 3.2초 `fading`(0.6s opacity), 3.8초 제거. 표시 시작 시 키 `'1'` 저장 | `healstory.fab_hint.seen` |
| 채팅 첫 기록 힌트 `오늘의 첫 기록을 해보세요` | `chatMode!=='healthcard' && chatStep==='greeting' && records.length===0 && !dismissed` | 48×48 닫기 버튼 → 즉시 숨김 + `'1'` 저장 | `healstory.chat_hint.dismissed` |
| 채팅 건강카드 모드 힌트 `복용 중인 약, 알레르기, 기록한 증상·부작용` | `chatMode==='healthcard'` | 닫기 버튼 없음 | — |
| 채팅 비로그인 배너 | `!session && !dismissed` | `close` 18px 닫기 → `'1'` | `healstory.guest_chat_banner_dismissed` |
| 건강카드 비로그인 배너 | `!session && !dismissed` | `close` 18px 닫기 → `'1'` | `healstory.guest_hc_banner_dismissed` |
| 카테고리 목록 | — | CatSheet 편집 시 즉시 저장 | `healstory.categories` |
| 저장 방식 | 저장 방식 선택 | `'device'` 저장 시 기기 모드 | `storage_mode` |
| 첫 실행 완료 | 온보딩 완료 | `'1'` | `healstory.first_run.done` |
| 마이크 사용 안내 | 첫 녹음 시 1회 모달 | `확인하고 말하기` → `'1'` | `healstory.mic_notice_seen` |
| AI 국외이전 동의(게스트) | 인라인 동의 카드에서 동의 | `'1'`/`true` | `healstory.ai_transfer_agreed` |
| 채팅 세션 | 사용자별 대화·미리보기 초안 | 단순한 대화 복원 | `healstory.chat_session.{userId|guest}` |
| 건강카드 확장 백업 | 서버 컬럼 미반영 시 백업 | 사용자별/게스트 | `healstory.health_card.ext.{userId}` / `healstory.health_card.ext` |
| 가족력 백업 | 서버 컬럼 미반영 시 | 사용자별/게스트 | `healstory.health_card.family_history.{userId}` / `healstory.health_card.family_history` |
| 프로필 캐시 | profiles 미설치 시 fallback | — | `healstory.profile_cache` (`writeCachedProfile`) |

### 6.11 빈 상태·오류·피드백 규칙 (코드 기준)

- 빈 상태는 에러 색을 쓰지 않는다. 예: 홈·캘린더 빈 날짜 `EmptyDatePrompt`(`{날짜}로 건강 기록할까요?` + 스타터 4개), 캘린더 필터 결과 없음 `선택한 카테고리에는 아직 기록이 없어요`, 건강카드 첫 화면 h2/본문(`처음부터 전부 기억하지 않아도 돼요`), 과별 기록 `이 과에 등록된 기록이 없어요.`, 전체 기록 오버레이 `아직 기록이 없어요`/`미분류 기록이 없어요`, 채팅 첫 기록 힌트.
- 미기록과 `없음`을 구분: 빈 그룹 `등록된 항목 없음`, 미기록 필드 `미기록`, 날짜 없음 `날짜 미확인`.
- 저장/실패 피드백은 스낵바: `저장이 완료됐어요`, `기록을 저장했어요!`, `검사 결과를 기록했어요!`, `저장 중 오류가 생겼어요.`, `삭제 중 오류가 생겼어요.`, `이미 있는 항목이에요.`, `기록을 삭제했어요.`, `수정했어요.`, `설정을 저장했어요`, `설정을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.`, `회원탈퇴에 실패했어요. 잠시 후 다시 시도해 주세요.`, `파일을 읽지 못했어요.`, `마이크 권한이 필요해요...`, `이미 가입한 적이 있어요. 로그인으로 이동할게요.`, `옮길 기기 기록이 없어요` 등.
- 파괴적 동작은 `Dialog Destructive`(모든 기록 삭제, 기록 1건 삭제, 회원탈퇴는 `window.confirm` 후 `delete_user` RPC — error 시 `signOut()` 없이 즉시 중단). 삭제 확인 다이얼로그 문구: `이 기록을 삭제할까요?` / `내용과 첨부 사진이 함께 삭제됩니다. 삭제한 기록은 되돌릴 수 없어요.` / `삭제`.
- 로딩 상태: 채팅 `정리하는 중...`(또는 `이전 기록을 하나씩 정리하고 있어요 (10~20초 정도 걸려요)` / `사진을 하나씩 읽고 정리하고 있어요 (10~20초 정도 걸려요)`), 마이크 변환 스피너, `저장 중…`, `전송 중…`, 스플래시 `잠시만 기다려 주세요`.
- 입력 오류: `aria-invalid`(InputField), `role="alert"`(`data-support-error`, `data-manual-error`), 빨간 테두리(`addCatError` 시 `1.5px solid var(--color-error)`).
- 되돌리기 없는 삭제 안내: 내 데이터 관리 하단 문구, 다이얼로그 본문.

### 6.12 Android 뒤로가기 스택 (`history.pushState` / `popstate`)

2026-12-23 `af7f3d1`에서 추가. Android 하드웨어·제스처 뒤로가기(브라우저 history)를 앱 계층처럼 한 겹씩 닫힌다.

- `backLayers: BackLayer[]`를 렌더 시점에 **안쪽부터** 쌓는다(같은 상태에서 안쪽 레이어가 뒤에 push되어 먼저 pop된다). 레이어가 1개 이상인 동안 `history.pushState({__healstoryBack:true, depth:len}, '')` 센티널 엔트리 1개를 유지한다.
- `popstate`에서 `history.state.__healstoryBack`의 depth를 보고, 현재 `backLayersRef.current`의 마지막 레이어(`close()`)를 한 겹 실행한다. UI 버튼으로 마지막 레이어를 닫으면 `backIgnorePopRef`를 올리고 `history.back()`으로 센티널을 직접 소비한다.
- **레이어 순서(안쪽 → 바깥)**: 다이얼로그(`recordDeleteConfirm`, `deleteDialog`, `migrationPrompt`) · `errorDetail` · `photoSrc` · `signupComplete` · `policy:{doc}` · `detail:{id}` → `detailEdit:{id}` · `micNotice` · `chat` · `manual` · `recordCat:{cat}` · `specialty` · `undated` · `commonInfo` · `consentSettings` · `dataManagement` · `support:{step}` · `catSheet` → `catSheet:add` · `allRecords` · `tab:{screen}`(탭 → 홈) · 인증 흐름(`onboarding:{idx}` → `auth:login`/`auth:terms`/`auth:signup`/`auth:signup-otp`/`auth:forgot`, `google:profile`).
- 실제 체감: 카테고리 추가 모달 → 카테고리 시트 → 캘린더 → 홈; 전체 기록 안의 기록 상세 → `AllRecordsOverlay` → 캘린더 → 홈; 기록 상세 수정 모드 → 상세 보기 → 이전 화면.
- `tests/backStackUi.cjs`가 회귀 검증.

### 6.13 UX 1차 개선: 빈 날짜 스타터 · 전체 기록 오버레이 · 처음 질문으로

2026-12-23 `62dd682`.

- **빈 날짜 스타터 카드(`EmptyDatePrompt`)**: 홈·캘린더에서 기록이 없는 날짜를 골랐을 때 채팅을 강제로 열지 않고 그 자리에서 보여준다. `data-empty-date-prompt` 카드(`padding:'20px 16px'`, radius 16, `bg surface`, `border 1px outline-variant`, `gap:12`): 제목(`data-empty-date-title`) `{YYYY년 M월 D일}로 건강 기록할까요?` 18/26 700, 부제 `기록하고 싶은 내용을 말해 보세요.` 14/20 variant, 스타터 버튼 4개(`data-empty-starter={chip}`, `minHeight:48`, `width:100%`, `padding:'8px 12px'`, radius 12, `bg elevated-surface`, `border 1px outline-variant`, 15/22 500 primary). 탭하면 해당 날짜로 채팅을 열고 그 문구를 바로 전송한다(`record`), `예전에 다녀온 진료 추가하기`는 `past` 모드 + `예전에 다녀온 진료를 추가로 기록하고 싶어요. 질문해줘.`.
- **캘린더 최근 5건 + 전체 기록 오버레이**: 6.3 ⑦ 참조.
- **홈 `직접 입력하기` 제거**: 홈의 떠 있던 pill(`data-manual-entry`)이 사라지고, 직접 입력은 채팅의 `AI 없이 직접 입력하기` 칩(`data-manual-entry-chat`)으로만 들어간다.
- **채팅 `처음 질문으로` 칩**: 6.6 참조.

### 6.14 정책 고지 · 면책 · 공개 개인정보처리방침

2026-12-23 `2e30e9c` (Google Play Health 정책 대응).

- **공통 컴포넌트**: `MedicalDisclaimerNote({kind})` — `data-disclaimer={healthcard|chat|attachment}`, 12px/18px, `--color-on-surface-muted`, `wordBreak:'keep-all'`, `overflowWrap:'anywhere'`. 문구 상수 `MEDICAL_DISCLAIMER_TEXT`:
  - `healthcard`: `이 화면은 본인이 기록한 개인 메모이며, 의학적 진단·치료를 대체하지 않아요. 의료 상담은 전문 의료진과 상의하세요.` — 건강카드 화면(빈 상태 포함)·`CommonInfoOverlay`·`SpecialtyCardSheet`.
  - `chat`: `AI 정리 결과는 참고용이며 오류가 있을 수 있어요. 진단·처방 판단은 의사와 상의하세요.` — 채팅 모든 상태 상시.
  - `attachment`: `선택한 사진·PDF만 글자 정리에 사용해요. 주민등록번호 등 민감한 정보는 가리고 올려 주세요.` — 사진·PDF 첨부 시.
- **라벨 교체**: 앱 UI의 `진단·부작용` → **`기록한 증상·부작용`** (기본 건강카드 그룹·기본 건강 정보 편집 섹션·플레이스홀더 `증상, 메모 또는 부작용 입력`·채팅 건강카드 힌트·온보딩 등). 데이터 필드명(`conditions`)과 저장 값은 유지.
- **첫 녹음 전 1회 마이크 사용 안내 모달** ([6.6](#66-기록-채팅-오버레이-chatoverlay-z-50)), `healstory.mic_notice_seen`.
- **공개 개인정보처리방침 `/privacy.html`**: 로그인 없는 정적 페이지(`privacy.html` 루트 → `build.cjs`가 `dist/privacy.html` 복사, `server.cjs` 정적 라우트, `vercel.json` `Cache-Control: no-cache, no-store, must-revalidate`). `src/lib/policies.ts` `privacy` 문서와 같은 내용(시행일 2026-12-20, 운영자 김지현, 문의 `jgim53722@gmail.com`, 저장 위치 서울 리전 `ap-northeast-2`, AI 국외 이전 Google LLC(미국) Gemini API, 무료 티어 학습 가능 고지). `PolicyOverlay`의 privacy 문서에 새 창 링크 `개인정보처리방침 웹페이지로 새 창에서 보기`(`data-privacy-page-link`).
- **회귀 테스트**: `tests/policyComplianceUi.cjs`.

### 6.15 PWA · OG · 랜딩

- **PWA**(2026-12-21 `58ad891`): `manifest.webmanifest` — `name`/`short_name` `힐스토리`, `display: standalone`, `start_url`/`scope` `/`, `orientation: portrait`, `theme_color` `#B5A0CF`, `background_color` `#F7F5FB`. 아이콘 `icon-192.png`·`icon-512.png`·`icon-maskable-512.png`(purpose maskable)·`apple-touch-icon.png` 180×180(`src/assets/icons/`, 구르미 마스코트를 `#B5A0CF` 배경에 합성). `index.html`: manifest 링크, `apple-mobile-web-app-capable=yes`, `apple-mobile-web-app-status-bar-style=default`, `apple-mobile-web-app-title=힐스토리`, `mobile-web-app-capable=yes`, `apple-touch-icon` 180, `icon` 192. MY의 PWA 안내는 6.5 참조.
- **OG/카톡 미리보기**(`2e98905`, `cd9e894`): 제목 `힐스토리, 내 몸을 알아가는 기록`, `og:image` `/assets/og-thumbnail.png` 1200×630(구르미 베레모·얼굴·노트), `og:site_name` `힐스토리`, `og:locale` `ko_KR`, canonical/og:url `https://health-record-app-three.vercel.app/`, twitter `summary_large_image`.
- **랜딩**: `landing/` 정적 파일을 `build.cjs`가 `dist/landing.html` + `dist/landing/*`로 출력(루트 `/` 앱 유지). `server.cjs` `/landing.html`·`/landing/*` 서빙, `vercel.json` 캐시 헤더.
- **안전 영역·반응형**: 3.10 참조.

---

## 7. Z-index 위계

코드에 직접 쓰인 z-index 값(전역 셸 기준). 값이 같아도 DOM 렌더 순서(뒤에 렌더된 오버레이가 위)로 겹침이 결정된다.

| z-index | 요소 | 위치·비고 |
|---|---|---|
| `10` | 레거시 `.sidebar`(`styles.css`) | 현재 390px 앱 셸에서는 미사용 |
| `10` / `20` | `DetailOverlay` 미트볼 래퍼 / 드롭다운 메뉴 | 상세 본문 카드 내부 로컬 스태킹 컨텍스트 |
| `30` | 메인 `TopAppBar` 래퍼 | `position:sticky; top:0` |
| `40` | `fixedBottom` → `GNB` | `position:fixed; bottom:0; maxWidth:var(--app-max-w)` |
| `41` | `fabWrap` → `RecordFab` + 첫 방문 힌트 말풍선 | `bottom:96; right:max(16px, calc(50% - 195px + 16px))` |
| `45` | `RecordGroupSheet` 루트 (`data-record-sheet-root`) | z 50 상세가 위에 열려도 팝업이 아래에 남아 뒤로가기 시 복귀 |
| `50` | 풀스크린 오버레이 다수: `AllRecordsOverlay`, `CommonInfoOverlay`, `DataManagementScreen`, `SupportScreen`, `ConsentSettingsScreen`, `ChatOverlay`, `DetailOverlay` | `position:fixed; inset:0; maxWidth:var(--app-max-w)` |
| `50` | `CatSheet` 스크림 | 클릭 닫기 |
| `50` | `BottomSheet` 컴포넌트 루트(카탈로그) | |
| `51` | `CatSheet` 메인 시트 패널 (`data-cat-sheet`) | `maxWidth:var(--app-max-w)`, 중앙 flex 레이어 |
| `52` | `CatSheet` 카테고리 추가 모달 | |
| `55` | `SpecialtyCardSheet` 루트 (`data-specialty-sheet-root`) · `UndatedSheet` 루트 (`data-undated-sheet-root`) | `maxWidth:var(--app-max-w)`, `maxHeight:88vh` / `85vh` |
| `55` | `ManualInputOverlay` | |
| `60` | `Dialog` (Confirm/Destructive) | 스크림 `rgba(0,0,0,0.32)` |
| `70` | `PolicyOverlay` | 약관 전문 등 |
| `80` | 사진 뷰어(`photoSrc`) | `rgba(0,0,0,0.9)` |
| `90` | 채팅 오류 상세 모달(`errorDetailOpen`) | `rgba(0,0,0,0.45)` |
| `95` | `Snackbar` · 첫 녹음 마이크 사용 안내 모달(`data-mic-notice-root`) | 바텀시트(51~55)·채팅(50) 위에서도 보임. 스낵바는 2026-12-19 `50 → 95` 상향 |
| `100` | 레거시 `.overlay`(styles.css) | 현재 미사용 |
| `120` | `SignupCompleteView` | 전 화면 최상위 |
| `200` | 레거시 `.toast`(styles.css) | 현재 미사용 |

**위계 규칙 요약**

1. 메인 크롬: 탑바 30 < GNB 40 < FAB 41.
2. 건강카드 과별 기록 팝업(45) 위에 기록 상세(50)가 열려 뒤로가기 시 팝업이 유지된다.
3. 하위 시트/모달: 카테고리 시트 스크림 50 → 시트 51 → 추가 모달 52. 과별 카드 시트 55. 날짜 미확인 시트 55. 직접 입력 55.
4. 다이얼로그 60 < 정책 70 < 사진 뷰어 80 < 오류 상세 90 < 스낵바·마이크 안내 95 < 가입 완료 120.
5. `DetailOverlay` 내부 미트볼 메뉴(10/20)는 카드 내부에서만 경쟁한다.
6. `AllRecordsOverlay`는 z 50이며 `DetailOverlay`(z 50)보다 먼저 렌더되어 뒤에 렌더된 상세가 위에 뜨고, 뒤로가기 시 `상세 → 전체 기록 → 캘린더 → 홈` 순으로 닫힌다.

---

## 8. 카테고리 6종 색상 규칙

1. **팔레트 토큰 6개**는 `src/app/globals.css`의 `--color-category-*`가 유일한 정의다: `gynecology #E8956D`, `internal #6E96D8`, `thyroid #60BFCA`, `dental #9E7CD6`, `dermatology #E4AD5F`, `body #72C47A`.
2. **기본 카테고리 4종**은 `CAT_COLORS`와 `DEFAULT_CAT_LIST`에서 위 토큰의 `var(...)`를 참조한다: `일상·증상 → internal`, `여성 건강 → gynecology`, `치과·교정 → dental`, `검사·치료 → thyroid`.
3. **사용자 카테고리**는 `catList` 항목의 `color`를 `catColor()`가 최우선으로 사용한다. 추가 시 `CAT_PALETTE` 8색(`#E8956D`, `#D96B6B`, `#845EB0`, `#6E96D8`, `#60BFCA`, `#72C47A`, `#E4AD5F`, `#A0A0B0`) 중 선택, 기본값 `#E8956D`.
4. **색이 쓰이는 곳**: 캘린더/홈 날짜 셀 이벤트 pill 배경, 선택 필터 pill 배경(`CategoryFilter Selected`), 과별 건강카드 점(10px), 내 진료 기록 과별 요약 점(10px), `RecordGroupSheet` 헤더 점(10px), `RecordRow`(카드) 아이콘 박스/점, 기록 상세 `CatDot`(8px), 채팅 미리보기 카테고리 텍스트, 캘린더 선택일/다가오는 일정 텍스트, `Card` 카테고리 칩은 토큰 별도(`active`면 primary).
5. **투명 배경 변형**: `RecordRow` 아이콘 박스는 `CAT_COLORS[r.category] + '22'`(HEX 알파 13%).
6. **이벤트 pill 글자**: 캘린더·홈 모두 흰색(`--color-on-primary` 또는 `#fff`), 14/20 500, 1줄 말줄임.
7. **새 화면 규칙**: 카테고리 색을 하드코딩하지 말고 `catColor()` 또는 `--color-category-*` 토큰을 참조한다. 카테고리 이름과 색을 함께 표시한다(`CatDot` + 이름, 필터 칩 라벨 등).
8. **AI 6종 → 앱 4종 정규화**(2026-12-21 `src/lib/categories.ts`): AI가 돌려주는 6종 중 앱 기본 4종에 없는 `갑상선·내분비 → 검사·치료`, `피부·기타 → 일상·증상`으로 매핑한다(`normalizeCategory`/`normalizeAiCategory`). 이름이 살짝 달라도 뜻이 같으면 매핑(`/갑상선|내분비/`→`검사·치료`, `/피부/`→`일상·증상`, `/여성|산부인과|생리/`→`여성 건강`, `/치과|교정|치아/`→`치과·교정`, `/검사|치료|검진/`→`검사·치료`), 그 외에는 `일상·증상`. **사용자가 같은 이름의 카테고리를 직접 만들었으면 그 이름은 보존**한다. 서버(`api/chat.js` `normalizeChatCategory`)·클라이언트(`src/App.tsx` 반입 시·미리보기·수정 시) 양쪽에서 정규화하며, 수정 화면 카테고리 선택지는 `categoryOptions(현재 값, catList)`로 현재 값이 목록에 없어도 빠지지 않는다.

---

## 9. 최신 UI 결정 타임라인 (2026-12-16 ~ 2026-12-23)

| 날짜 | 결정·변경 | 근거 문서 |
|---|---|---|
| 2026-12-16 | 약관 필수 4·선택 2 분리, 전체 동의, 이메일/구글 가입 플로우 통일, `TermsView` 스크롤+하단 버튼 고정 | `docs/dev/signup-terms-flow-2026-12-16.md` |
| 2026-12-18 | 인증 OAuth/세션 갱신 처리 | `docs/dev/auth-oauth-refresh-2026-12-18.md` |
| 2026-12-19 | 홈 FAB 첫 방문 힌트(1회·페이드아웃), 캘린더 `CategoryFilter`, 채팅 첫 기록 힌트(기록 0건·닫기 저장), 홈·건강카드·MY 상단 빈 `settings` 제거, 캘린더만 `tune` 유지 | `docs/dev/ui-hints-calendar-filter-2026-12-19.md` |
| 2026-12-19 | 서브화면(Back) 상단바의 빈 `more_vert` 일괄 제거(`hideAction`) | `docs/dev/ui-empty-more-vert-2026-12-19.md` |
| 2026-12-19 | 기록 상세 하단 빨간 삭제 버튼 제거, 본문 카드 우측 상단 미트볼(`기록 메뉴`) 메뉴로 수정·삭제 이동 | `docs/dev/record-detail-meatball-menu-2026-12-19.md` |
| 2026-12-19 | 카테고리 관리 시트 삭제·포인터/터치 드래그 순서 이동·localStorage 영구 저장, 복용약 `[루틴]`/`[간헐]` 추출·칩 배지·토글, 스낵바 z-index 95 | `docs/dev/category-manage-medication-2026-12-19.md` |
| 2026-12-19 | 검사 종류 되묻기, 홈 `검사결과 기록하기` 버튼(오늘·예정 검사만), 스타터 칩 문구 변경 | `docs/dev/exam-result-button-2026-12-19.md` |
| 2026-12-19 | 비밀번호 입력칸 눈(보기/숨기기) 토글 48×54, `paddingRight:48` | `docs/dev/password-visibility-toggle-2026-12-19.md` |
| 2026-12-19 | 가입 화면 키보드 높이에서 `FloatInput` `flexShrink:0`·`minHeight:56`, 로그인 화면 스크롤 가능, 하단 인라인 링크 정렬 | `docs/dev/signup-input-layout-username-check-2026-12-19.md` |
| 2026-12-20 | 음성·채팅·건강카드 UI 9건: `data-composer-actions` gap 8, 음성 모델·무음 차단, `AI 없이 직접 입력하기` 칩 이동, `등록됨` success 배지, 기본 건강 정보 `저장하기`/뒤로가기 복귀, 과별 진료 기록 그룹, `CategoryFilterBar` catList 순서, 온보딩·저장 방식 `--app-vh` 고정 CTA | `docs/dev/voice-chat-healthcard-ui-polish-2026-12-20.md` |
| 2026-12-20 | 건강카드 3단 구조(기본 확장 3항목·과별 건강카드·내 진료 기록), 과별 기록 연도·월별 팝업(z 45) → 상세(z 50), AI 추출·컬럼 fallback | `docs/dev/health-card-3tier-2026-12-20.md` |
| 2026-12-20 | 채팅 입력창 우측 아이콘 음성 입력 + 보내기 2개로 통일, 중복 `graphic_eq` 제거, 독립 랜딩 임시 배포 | `design.md` 후속 절 |
| 2026-12-20 | 채팅 사진·PDF AI 분석(OCR) 첨부 UI | `docs/dev/chat-ocr-attachments-2026-12-20.md` |
| 2026-12-21 | STEP 2 사용성·P1·아이폰 PWA(`58ad891`): 온보딩 카피 교체·마지막 장 저장 선택 통합(`StorageSelectView` 제거), 채팅 인라인 AI 동의 카드, 카테고리 6→4 정규화·수정 화면 카테고리 select, CSV RFC 4180, 홈 `날짜 미확인 N건` → `UndatedSheet`, manifest·아이콘·PWA 안내 | `docs/dev/step2-usability-pwa-2026-12-21.md` |
| 2026-12-21 | AI 말풍선 안전 마크다운 렌더러(`b22bae9`) — `###` 소제목·`**굵게**`·`-` 불릿을 React 엘리먼트로 변환(`data-ai-heading`·`data-ai-bullet`, `dangerouslySetInnerHTML` 없음) | `docs/dev/chat-bubble-markdown-2026-12-21.md` |
| 2026-12-21 | 바텀시트 좌우 꽉 차게 flex 중앙 정렬 통일(`cd9e894`), OG 썸네일 1200×630 교체, 카톡 OG 제목(`2e98905`) | `docs/dev/bottom-sheet-full-width-og-2026-12-21.md` |
| 2026-12-21 | AI 속도·타임아웃 개선·채팅 세션 유지·방법 A `pending_chat_drafts` 백그라운드 초안(`30e14de`·`80ddcc0`): 모델 4종 체인, 12/25/25/53초 타임아웃, 사용자별 채팅 세션, 최근 6개 메시지, `아까 보내신 기록 정리가 끝났어요! 등록할까요?` 배너 | `docs/dev/ai-speed-chat-session-pending-drafts-2026-12-21.md` |
| 2026-12-23 | 반응형 레이아웃 통일(`af7f3d1`): `--app-max-w`(100%/600px 이상 640px), `viewport-fit=cover` + safe-area, Android `history.pushState`/`popstate` 뒤로가기 스택 | (`design.md` 2026-12-23 절) |
| 2026-12-23 | UX 1차 개선(`62dd682`): 빈 날짜 스타터 카드(`EmptyDatePrompt`), 캘린더 최근 5건 + `AllRecordsOverlay`(전체/과별/미분류, 20건씩), 홈 떠 있는 `직접 입력하기` 제거, 채팅 `처음 질문으로` 칩 | (`design.md` 2026-12-23 절) |
| 2026-12-23 | Google Play Health 정책 대응(`2e30e9c`): 의료 면책 고지(`data-disclaimer`), 사진·PDF 첨부 주의, 첫 녹음 1회 마이크 안내 모달(`healstory.mic_notice_seen`), `진단·부작용` → `기록한 증상·부작용`, 공개 `/privacy.html` | (`design.md` 2026-12-23 절) |

---

## 10. 기존 문서 인덱스 — 어디에 무엇이 남아 있는가

> 기존 문서는 삭제·수정하지 않았다. 아래는 `projects/healstory/docs/`와 루트 `design.md`의 전체 목록과 내용 안내다.

### 10.1 루트

| 경로 | 내용 |
|---|---|
| `design.md` | **Android/Material 3 기준 설계 기록(누적형)**. 앞부분은 구 테마(초록 `#245c4f` 컬러 표·Noto Sans KR)이지만, 뒤로 갈수록 최신 절이 추가된다: 간격/모서리 표(12-15), 컴포넌트 상태·목록 줄 높이·빈 상태(12-15), 첫 방문 힌트·캘린더 필터·상단바(12-19), 검사결과 버튼·스타터 칩(12-19), 기록 상세 미트볼(12-19), 카테고리 관리·복용약 루틴/간헐(12-19), 비밀번호 눈 토글(12-19), 음성·채팅·건강카드 UI 7건·온보딩 dvh(12-20), 과별 기록 팝업·채팅 아이콘 통일·랜딩(12-20), 2026-12-21·2026-12-23 업데이트 절. |
| `AGENTS.md` | 에이전트 작업 지침 |
| `README.md` | 프로젝트 소개·실행 |

### 10.2 `docs/design-system/` (Figma·디자인 시스템 문서)

| 경로 | 내용 |
|---|---|
| `HEALSTORY-DESIGN-SYSTEM.md` | **이 문서** — 현재 프로덕션 코드 기준 최신 통합 기준서 |
| `color-system.md` | 2026-12-08 Direction C(Muted Indigo, `#5B6FA6`) 컬러 시스템 초안. **현재 코드(`#845EB0`)와 불일치** — 과거 기록으로만 참조 |
| `css-token-export.md` | 2026-11-06 Figma token export(198:4836) 설명. `src/app/globals.css`의 `@theme`/`:root`·`.type-*`·Pretendard CDN 로딩 근거 |
| `foundation-plan.md` | Foundations 작업 계획 |
| `design-decisions.md` | 디자인 결정 기록(2026-10-06 이후) |
| `design-history-policy.md` | 수정 전 보관·히스토리 정책 |
| `home-screen-spec.md` | 홈 v0.5 명세(주간 달력 + 카드 + FAB + 다가오는 일정) |
| `calendar-screen-spec.md` | 캘린더 화면 명세(월간·필터) |
| `calendar-indicator.md` | 캘린더 인디케이터 규칙 |
| `record-chat-spec.md` | 기록 채팅 v0.6~v0.8 명세 |
| `health-card-screen-spec.md` | 건강카드 v0.2 Figma 명세(내과·산부인과·공통 상세) |
| `health-card-and-navigation.md` | 건강카드 정보 구조·내비게이션 |
| `health-components.md` | Health 전용 컴포넌트 문서 |
| `profile-screen-spec.md` | 프로필 화면 v0.1 명세 |
| `account-onboarding-flow-spec.md` | 계정·온보딩 플로우 명세 |
| `bottom-sheet.md` | Bottom Sheet 컴포넌트 명세 |
| `card-system.md` | Card 시스템 |
| `component-map.json` | Figma 노드 ↔ 컴포넌트 대응표 |
| `screen-sections.json` | Figma 화면 섹션 ID |
| `work-ledger.json` | 디자인 시스템 작업 원장 |
| `implementation-status.md` | 2026-10-03 Figma 반영·코드 연결·남은 차이 기록 |
| `review-2026-10-03.md`, `figma-review-2026-10-03.md` | 2026-10-03 검수 기록 |
| `responsive-readability.md` | 반응형·가독성 기준(600/840px 분기, 640 최대 폭, 캘린더 336px, 56px 권장 터치, 320/360/390/412 × 100/150/200%). **현재 유효 규칙은 [3.10](#310-뷰포트--app-vh앱-최대-폭--app-max-w안전영역반응형-기준)에 이관됨** — Step 2에서 archive 이동 예정 |
| `home-calendar-v0.4-nodes.json`, `home-screen-nodes.json`, `calendar-v3-nodes.json`, `calendar-components-nodes.json`, `health-card-v0.1-nodes.json`, `health-card-v0.1-history-nodes.json`, `health-card-v0.2-nodes.json`, `health-components-v1-nodes.json`, `health-components-v1-validation.json` | Figma 노드·검증 JSON |
| `color-directions.html` | 컬러 방향 탐색안 HTML |
| `history/` (21개 파일) | 수정 전 보관 사본: `2026-10-07-before-chat-v0.6-*`, `...chat-v0.7-*`, `...gray-*`, `...v0.5-*`, `2026-10-10-before-health-card-*`, `2026-10-11-before-health-screen-v02-*`, `2026-11-05-before-profile-*`, `2026-11-06-before-calendar-320-responsive.md`, `...category-editor-alignment.md`, `...css-token-export-design.md`, `design-before-v0.4-2026-10-06.md`, `home-v0.2-2026-10-06.md`, `home-v0.3-rejected-2026-10-06.md` |

### 10.3 `docs/dev/` (최신 구현·검증 기록)

| 경로 | 내용 |
|---|---|
| `decisions.md` | 기술 결정 D1~D12(인증·저장·AI·날짜·건강카드·카테고리·보안 등) |
| `implementation-status.md` | 2026-10-02 구현 상태 |
| `slices.md`, `vertical-slices.md` | 수직 슬라이스 기록 |
| `e2e-guest-test-2026-12-13.md`, `e2e-guest-retest-2026-12-13.md` | 비로그인 E2E 테스트 |
| `signup-terms-flow-2026-12-16.md` | 약관·가입 플로우(12-16) |
| `health-card-family-allergy-2026-12-16.md` | 가족력·알레르기 건강카드 |
| `auth-oauth-refresh-2026-12-18.md` | OAuth/세션 갱신 |
| `ui-hints-calendar-filter-2026-12-19.md` | 첫 방문 힌트·캘린더 `CategoryFilter`·채팅 힌트·상단 설정 제거 |
| `ui-empty-more-vert-2026-12-19.md` | 서브화면 빈 `more_vert` 제거 |
| `record-detail-meatball-menu-2026-12-19.md` | 기록 상세 미트볼 메뉴 |
| `category-manage-medication-2026-12-19.md` | 카테고리 관리(삭제·드래그·저장) + 복용약 루틴/간헐 |
| `exam-result-button-2026-12-19.md` | 검사 결과 버튼·스타터 칩·검사 종류 되묻기 |
| `password-visibility-toggle-2026-12-19.md` | 비밀번호 눈 토글 |
| `signup-input-layout-username-check-2026-12-19.md` | 가입 입력칸 layout·아이디 중복 확인 |
| `voice-chat-healthcard-ui-polish-2026-12-20.md` | 음성·채팅·건강카드 UI 9건·온보딩 dvh |
| `health-card-3tier-2026-12-20.md` | 건강카드 3단 구조·과별 기록 팝업 |
| `chat-ocr-attachments-2026-12-20.md` | 채팅 사진·PDF AI 분석(OCR) |
| `email-precheck-2026-12-20.md` | 이메일 가입 사전 중복 차단 |
| `gemini-timeout-fix-2026-12-20.md` | Gemini 타임아웃 수정 |
| `p0-fixes-2026-12-20.md` | P0 수정 모음 |
| `step2-usability-pwa-2026-12-21.md` | STEP 2 사용성·P1·아이폰 PWA(온보딩·인라인 AI 동의·카테고리·CSV·날짜 미확인·manifest) |
| `ai-speed-chat-session-pending-drafts-2026-12-21.md` | AI 속도·타임아웃·채팅 세션·방법 A `pending_chat_drafts` |
| `chat-bubble-markdown-2026-12-21.md` | AI 말풍선 안전 마크다운 렌더러 |
| `bottom-sheet-full-width-og-2026-12-21.md` | 바텀시트 flex 중앙 정렬·OG 썸네일 1200×630 |

> 위 12월 날짜별 `docs/dev/*-2026-12-*.md`, `e2e-guest-*.md`, `slices.md`, `implementation-status.md`와 구 `docs/design-system/*` 명세는 Step 2에서 `docs/archive/`로 이동 예정인 **아카이브 후보**다. 이동 전에 현재 유효한 규칙·상수·설정·SQL 상태·고지 문구는 이 문서·`docs/dev/decisions.md`·`docs/dev/vertical-slices.md`·`docs/release/privacy-and-release-actions.md`·`docs/history/project-timeline.md`로 이관했다.

### 10.4 `docs/planning/` · `docs/release/` · `docs/research/` · `docs/history/` · `docs/ai/`

| 경로 | 내용 |
|---|---|
| `planning/prd.md` | PRD |
| `planning/feature-spec.md` | 기능 명세 |
| `planning/ia.md`, `screen-plan.md` | IA·화면 계획 |
| `planning/brand-language.md`, `brand-direction.md` | 브랜드 언어·방향 |
| `planning/ux-writing.md` | UX 라이팅 |
| `planning/domain-story.md`, `cjm-recorder.md`, `cjm-non-recorder.md`, `persona.md`, `hypothesis.md` | 도메인·고객 여정·페르소나·가설 |
| `planning/mvp-priority.md`, `market-research.md`, `app-architecture.md` | MVP 우선순위·시장 조사·아키텍처 |
| `planning/specs/spec-auth.md`, `spec-calendar.md`, `spec-common.md`, `spec-healthcard.md`, `spec-record.md`, `spec-mypage.md` | 화면별 기능 명세 |
| `release/release-rules.md`, `release-roadmap.md`, `privacy-and-release-actions.md`, `user-test-checklist.md` | 출시 규칙·로드맵·개인정보 조치·사용자 테스트 체크리스트 |
| `research/forms/*`, `research/results/*` | 사용자 조사 설문·인터뷰 가이드·결과 |
| `history/project-timeline.md`, `decision-history.md` | 프로젝트 타임라인·결정 히스토리 |
| `ai/ai-bot-spec.md` | AI 봇 명세 |
| `docs/supabase-*.sql` | Supabase SQL 8종: `check-email`, `delete-user`, `health-cards-v2`, `pending-drafts`, `profiles`, `storage-photos`, `support-inquiries` + `seed-test-account`(로컬 테스트 전용 더미 시드 — git 미추적, 커밋 대상 아님). 실행 상태는 `docs/dev/decisions.md` D20·`docs/release/privacy-and-release-actions.md` 참조. **`tests/sqlDocs.cjs`가 이 파일들의 실행문을 정적으로 검증하므로 실행문 자체는 수정하지 않는다.** |

---

## 11. 코드 vs 기존 문서 차이

> 기존 문서를 수정하지 않았으므로, 작업 시 **코드를 우선**하도록 아래 차이를 명시한다.

| 항목 | 기존 문서·파일 | 현재 프로덕션 코드(기준) |
|---|---|---|
| 브랜드 컬러 | `design.md` 2장 초록 표(`color/primary #245c4f`), `color-system.md` 인디고(`#5B6FA6`), `src/design-system/figma-tokens.json`(`#245c4f`) | `src/app/globals.css` **`--color-primary: #845EB0`**, 배경 `#F7F5FB`, 텍스트 `#1A1220` |
| `figma-tokens.json` | `design.md`는 "이 파일이 코드의 기준"이라고 설명 | 실제 웹 런타임은 `globals.css`가 기준. `figma-tokens.json`은 `tokens.ts`·`native/theme.ts`(Android 카탈로그)에서만 사용되며 구 초록/팔레트 값 |
| 배경·보조 텍스트 alias | `styles.css` `:root`(`--surface:#fff`/`#f7f5fb`, `--border:#d9dfda`, `--error:#a33838`, `--muted:#5b5e6b`) | `globals.css` `:root` 별칭이 덮어씀: `--surface:#FFFFFF`, `--border:var(--color-outline)` `#DDD5E9`, `--error:#E53935`, `--muted:#5B516B`, `--text:#1A1220` |
| `--border` 주석 | `globals.css` 주석 `#DDE0E9 — 카드/입력 border` | 실제 `--color-outline` 값은 **`#DDD5E9`** |
| 리스트 항목 높이 | `design.md` 12-15 표 "ListItem 74dp", `tokens.ts` `listItem.minHeight: 74` | `ListItem.tsx` **`minHeight: 52`**, 패딩 14×16 |
| 하단 탐색 컴포넌트명 | 일부 문서·요약의 `BottomNav` | 코드 컴포넌트는 **`GNB`** (`src/components/GNB.tsx`) |
| `FloatInput` 위치 | 공용 컴포넌트 목록처럼 보일 수 있음 | `src/components/`에 없고 **`src/App.tsx` 내부 함수**(326행) |
| 캘린더 필터 접기/펼치기 | `design.md` 12-19 절 "접힘 1줄 3개·펼침 2줄 5개" | 12-20 `CategoryFilterBar`로 교체되어 **한 줄 가로 스크롤**로 전 카테고리 렌더. `calCatExpanded` 상태는 미사용 |
| 비밀번호 눈 토글 개수 | `docs/dev/password-visibility-toggle-2026-12-19.md` "6개 칸"(로그인 1·회원가입 2·구글 2) | 현재 `FloatInput type="password"` 호출부는 **7곳**(로그인 1, `ResetPasswordView` 2, 회원가입 2, 구글 가입 2) |
| 화면 캡처 검증 기준 | 과거 문서 1920px 뷰포트·390px 셸(폐기) | `shell`·오버레이·시트 모두 `maxWidth:var(--app-max-w)`(600px 미만 100%, 이상 640px 중앙). 반응형·가독성 기준은 `responsive-readability.md` |
| `styles.css` 레거시 | `.sidebar`, `.topbar`, `.dashboard`, `.mobile-nav`, `.overlay`, `.toast` 등 | 현재 `App.tsx`는 인라인 스타일로 렌더. 레거시 클래스는 참조하지 않음(단 모바일 전역 `button`/`input` 규칙은 로드됨) |
| `design.md` 상태 표 | pressedOpacity(0.88/0.86/0.84/0.82) 문서 규칙 | 코드에 pressed opacity 구현은 일부 컴포넌트(`Button` active 0.88 등)에만 있고, 현재 `App.tsx` 인라인 버튼 대부분은 별도 pressed 상태 스타일 없음(레거시 `button{transition:background .15s...}`만) |
| `Snackbar` 사용법 | `state`로 Success/Error | `App.tsx`는 `Snackbar`에 `message`/`onDismiss`만 넘김(기본 Success, 액션 `닫기`). 자동 닫힘은 App 상태 타이머 4,000ms |
| 앱 셸 폭 | 12-16 이전 문서·테스트의 390px 고정 셸, 카테고리 시트 430 | 2026-12-23 `--app-max-w`(`100%` / 600px 이상 `640px`)로 통일. 모든 오버레이·시트·고정 하단·FAB 동일 |
| `진단·부작용` 라벨 | 2026-12-20까지의 문서·테스트 문구 | 2026-12-23부터 UI 라벨은 `기록한 증상·부작용`. JSON 필드·저장 값은 `conditions` 그대로(마이그레이션 없음) |
| 온보딩 저장 방식 화면 | 12-08~12-20 문서의 `StorageSelectView`(별도 화면) | 2026-12-21부터 온보딩 3장 마지막 장에 통합 — 별도 컴포넌트·`data-storage-*` 셀렉터 없음 |
| 채팅 AI 동의 차단 | P0 문서의 `AI 국외이전 동의가 필요한 기능이에요. 마이 > 약관 동의 설정…` 문구 | 2026-12-21부터 채팅 안 **인라인 AI 동의 카드**(`data-inline-consent-card`)로 바로 동의·계속 전송 |
| 홈 `직접 입력하기` | P0 문서·`design.md` 12-20의 홈 버튼(`data-manual-entry`) | 2026-12-23 UX 1차 개선으로 제거. 직접 입력은 채팅 안 칩(`data-manual-entry-chat`)으로만 |
| 캘린더 `전체 기록` | 12-20까지의 캘린더 하단 전체 기록 목록(`전체 기록 (N건)` 카드) | 2026-12-23부터 `최근 기록` 5건 + `전체 기록 더보기 (N건)` → `AllRecordsOverlay`(전체/과별/미분류, 20건씩) |
| AI 채팅 마크다운 | 구 테스트·문서의 `whiteSpace:pre-wrap` 평문 말풍선 | AI 말풍선만 `AiMessageBody`로 안전 변환(`data-ai-heading`, `data-ai-bullet`, `<strong>`). `dangerouslySetInnerHTML` 미사용 |

---

## 12. 부록 — `data-*` 셀렉터와 localStorage 키

### 12.1 주요 `data-*` 셀렉터 (테스트·자동화용)

| 영역 | 셀렉터 |
|---|---|
| 스플래시 | `data-splash-view` |
| 온보딩/저장 선택 | `data-onboarding-view`, `data-onboarding-content`, `data-onboarding-cta`, `data-onboarding-next`, `data-onboarding-device`, `data-onboarding-account` (`data-storage-view`·`data-storage-cta`는 제거됨) |
| 상단바/채팅 | `data-composer-actions`, `data-mic-button`, `data-recording`, `data-transcribing`, `data-mic-status`, `data-mic-dot`, `data-mic-spinner`, `data-send-button`, `data-can-send`, `data-chat-photo`, `data-chat-attachment-hint`, `data-chat-message`, `data-chat-saved`, `data-chat-progress`, `data-chat-starter`, `data-chat-back-starters`, `data-ai-heading`, `data-ai-bullet` |
| AI 동의·정책 고지·마이크 안내 | `data-inline-consent-card`, `data-inline-consent-doc`, `data-inline-consent-pending`, `data-inline-consent-agree`, `data-disclaimer`(`healthcard`/`chat`/`attachment`), `data-mic-notice-root`, `data-mic-notice`, `data-mic-notice-confirm`, `data-mic-notice-dismiss`, `data-privacy-page-link` |
| 백그라운드 초안(방법 A) | `data-pending-draft-banner`, `data-pending-draft-open`, `data-pending-draft-dismiss` |
| 빈 날짜 스타터 | `data-empty-date-prompt`, `data-empty-date-title`, `data-empty-starter` |
| 캘린더 최근/전체 기록 | `data-cal-recent`, `data-cal-recent-item`, `data-all-records-open`, `data-all-records-overlay`, `data-all-records-tab`, `data-all-records-tab-count`, `data-all-records-cats`, `data-all-records-cat`, `data-all-records-count`, `data-all-records-item`, `data-all-records-more` |
| 날짜 미확인 | `data-undated-home`, `data-undated-sheet-root`, `data-undated-sheet`, `data-undated-row`, `data-undated-date`, `data-undated-save` |
| 힌트/수동 입력 | `data-fab-hint-phase`, `data-manual-entry-chat`, `data-manual-field`, `data-manual-date-unknown`, `data-manual-category`, `data-manual-error`, `data-manual-save` (`data-manual-entry`는 홈에서 제거됨) |
| 카테고리 변경 | `data-detail-category`, `data-draft-category` |
| 복용약 | `data-med-suggestion-box`, `data-med-suggestion`, `data-med-freq`, `data-med-chip`, `data-med-badge` |
| 검사 결과 | `data-exam-result-button`, `data-exam-result-guide` |
| 건강카드 | `data-hc-section`(`basic`/`specialty`/`records`), `data-hc-badge`, `data-hc-ext`, `data-hc-ext-empty`, `data-hc-ext-more`, `data-specialty-card`, `data-specialty-chip-item`, `data-specialty-edit`, `data-specialty-sheet-root`, `data-specialty-scrim`, `data-specialty-sheet`, `data-specialty-option`, `data-specialty-editor`, `data-specialty-count`, `data-specialty-hint`, `data-specialty-draft-item`, `data-specialty-input`, `data-specialty-add` |
| 과별 기록 팝업/상세 | `data-record-groups`, `data-record-group`, `data-record-group-dot`, `data-record-group-count`, `data-record-sheet-root`, `data-record-sheet-scrim`, `data-record-sheet`, `data-record-sheet-count`, `data-record-month-group`, `data-record-item`, `data-record-menu` |
| 카테고리 필터/시트 | `data-category-filter-bar`, `data-category-tab`, `data-cat-sheet`, `data-cat-row`, `data-cat-index`, `data-cat-delete`, `data-drag-handle`, `data-dragging` |
| 약관/계정/지원 | `data-consent-screen`, `data-consent-required`, `data-consent-optional`, `data-consent-switch`, `data-password-toggle`, `data-auth-notice`, `data-support-email`, `data-support-error`, `data-faq-answer`, `data-pwa-guide` |

### 12.2 localStorage 키

| 키 | 용도 |
|---|---|
| `healstory.categories` | 사용자 카테고리 목록(이름·색·순서) |
| `healstory.fab_hint.seen` | 홈 FAB 첫 방문 말풍선 표시 완료 |
| `healstory.chat_hint.dismissed` | 채팅 첫 기록 힌트 닫힘 |
| `healstory.guest_chat_banner_dismissed` | 채팅 비로그인 배너 닫힘 |
| `healstory.guest_hc_banner_dismissed` | 건강카드 비로그인 배너 닫힘 |
| `healstory.first_run.done` | 온보딩 1회 완료 |
| `storage_mode` | `'device'`(기기 모드) / 삭제 시 클라우드 |
| `healstory.mic_notice_seen` | 첫 녹음 전 1회 마이크 사용 안내 확인(`'1'`) |
| `healstory.ai_transfer_agreed` | 게스트의 인라인 AI 국외이전 동의(`true`/`'1'`) |
| `healstory.chat_session.{userId|guest}` | 채팅 세션(대화·미리보기 초안·`batchDrafts`·`newMedSuggestion`·`chatStep`·`chatMode`·`chatQuestion`·`chatExtracted`). `CHAT_SESSION_PREFIX='healstory.chat_session.'` |
| `healstory.health_card.ext.{userId}` / `healstory.health_card.ext` | 건강카드 확장 필드 사용자별/게스트 백업 |
| `healstory.health_card.family_history.{userId}` / `healstory.health_card.family_history` | 가족력 백업(`familyHistoryBackupKey(userId)`) |
| `healstory.profile_cache` | 프로필 캐시(`writeCachedProfile`) |
| `onrecord.entries.v1` | `src/model.ts` `key` — 기기 저장 기록 목록 |
| `healstory.health_card` | `LOCAL_HEALTH_CARD_KEY` — 기기 저장 건강카드 |

---

*이 문서는 `projects/healstory/src/styles.css`, `src/app/globals.css`, `src/App.tsx`, `src/components/*.tsx`, `src/lib/*.ts`, `index.html`, `manifest.webmanifest`, `privacy.html`, `design.md`, `docs/design-system/*`, `docs/dev/*`를 직접 읽어 `2e30e9c`(2026-12-23) 기준으로 작성했다. 기존 문서는 수정·삭제하지 않았다.*
