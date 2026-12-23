# 음성·채팅·건강카드 UI 7건 + 카테고리 순서 반영·온보딩 dvh (2026-12-20)

## 커밋

| 해시 | 내용 |
|---|---|
| `8addd25` | feat: 음성·채팅·건강카드 UI 9건 개선 — Flash Lite 전사·무음 환각 차단, 직접 입력 칩, 등록됨 배지, 수정 저장/뒤로가기, 과별 진료 기록, 카테고리 순서 반영, 온보딩 dvh |

`main` 푸시 → GitHub commit status `Vercel: success`(배포 `https://vercel.com/lena18/health-record-app/CeMvAfFFrcVKWof9hWDGtdKGzPc5`), 프로덕션 `https://health-record-app-three.vercel.app`.

## 구현 요약

### 1) 음성 녹음 중 마이크 ↔ 보내기 간격 8px
- `src/components/ChatComposerFilled.tsx`: 마이크 버튼과 보내기 버튼을 `data-composer-actions` 래퍼(`display:flex; alignItems:center; gap:8px; flexShrink:0`)로 묶어 녹음 중 강조 링이 보내기 버튼에 붙지 않는다.

### 2) 음성 → 텍스트 변환 속도
- `api/transcribe.js`: `TRANSCRIBE_MODELS` 우선순위를 `gemini-2.5-flash-lite` → `gemini-2.5-flash` → `gemini-3.8-flash` → `gemini-3-flash-preview`로 변경(Flash Lite 최우선, 실패·과부하 시에만 폴백).
- `src/App.tsx`: MediaRecorder 생성 옵션에 `audioBitsPerSecond: 32000`을 넣고(브라우저가 거부하면 mimeType만/옵션 없이 순차 폴백), `recorder.start(250)`으로 250ms 청크를 받아 둔다.

### 3) 무음 녹음 시 자동 입력(환각) 방지
- 프론트(`src/App.tsx`)
  - 녹음 시작 시각과 AnalyserNode PCM 피크를 측정한다. `AudioContext`가 `running`일 때만 피크 판정에 사용하고, `suspended`·미지원 환경에서는 피크 판정을 건너뛰어 정상 녹음을 막지 않는다.
  - 종료 시 0.6초 미만 녹음(`MIC_MIN_RECORDING_MS=600`), 1024바이트 미만 오디오(`MIC_MIN_AUDIO_BYTES=1024`), 피크 0.01 미만(`MIC_PEAK_THRESHOLD=0.01`)이면 `/api/transcribe`를 호출하지 않고 `음성이 들리지 않았어요. 다시 말씀해 주세요.` 스낵바만 띄운다. 서버가 빈 문자열을 돌려준 경우도 같은 안내를 쓴다.
  - 녹음 취소·채팅 닫기·언마운트 시 모니터 타이머와 AudioContext를 정리한다.
- 서버(`api/transcribe.js`)
  - 프롬프트에 `음성이 들리지 않거나 무음·배경 잡음만 있으면 절대 단어를 추측하거나 지어내지 말고 빈 문자열 ""만 반환한다.` 등 무음 환각 금지 규칙을 명시.
  - `isSilentHallucination`·`sanitizeTranscriptText` 추가: `감사합니다.`, `시청해 주셔서 감사합니다`, `구독과 좋아요`, `...`, `[무음]`, `빈 문자열`, `thank you for watching` 같은 전형적 무음 환각 패턴이면 빈 문자열로 바꿔 클라이언트가 입력창을 채우지 않는다. 실제 발화 속 문장(`어제 감사합니다 했어요`)은 유지한다.

### 4) 채팅 화면 '직접 입력하기' 위치
- 본문 흐름 중앙의 밑줄 버튼을 제거하고, 입력창 바로 위 우측 정렬의 작은 보조 칩(`data-manual-entry-chat`, `aria-label="직접 입력하기"`, 높이 36px, `edit_note` 16px, `AI 없이 직접 입력하기`)으로 이동. 채팅 스크롤 영역 밖에 있어 본문을 가리지 않으며 `record`/`past` 모드의 `greeting` 단계에서만 보인다.

### 5) 기본 건강카드 '등록됨' 뱃지 색 구분
- `src/app/globals.css`: 상태 토큰 `--color-success: #1F6E5E`, `--color-on-success: #FFFFFF`, `--color-success-container: #DDF2EC`, `--color-on-success-container: #0D3B34` 추가(@theme와 :root 둘 다).
- `src/App.tsx` `HcHeader`: `tone?: 'primary' | 'success' | 'neutral'` 추가, `data-hc-badge` 속성 부여. 기본 건강카드의 `등록됨`은 `tone="success"`(초록/틸)로 복용약 `[루틴]`의 `primary` 보라색과 구분된다. `미등록`과 다른 HcHeader 배지는 기존 neutral/primary 유지.

### 6) 기본 건강카드 수정 화면 최하단 버튼 · 뒤로가기
- `CommonInfoOverlay` 최하단 버튼을 `건강카드로 돌아가기` → `저장하기`로 변경.
- `saveBasicInfo`: 입력칸에 추가 버튼을 누르지 않고 남아 있는 항목까지 합쳐 `upsertHealthCard`로 저장하고, 성공 시 `저장이 완료됐어요` 스낵바와 함께 건강카드 메인(`setScreen('healthcard')`)으로 돌아간다. 실패 시 `저장 중 오류가 생겼어요.`.
- 헤더 `arrow_back`도 `setCommonInfoOpen(false)`와 `setScreen('healthcard')`로 메인 복귀를 보장한다.

### 7) 내 진료 기록 과(카테고리)별 표시
- 건강카드의 `내 진료 기록`을 날짜 나열 대신 카테고리별 그룹으로 묶는다. 그룹은 가장 최근 기록이 있는 순서(최신순), 그룹 안 기록도 최신순이며 각 그룹에 카테고리 색 점·이름·`N건`(`data-record-group`, `data-record-group-count`, `data-record-item`)을 표시한다. 기존 상위 5건 제한은 없앴다.

### 8) 캘린더 카테고리 순서 조정 결과 반영
- `src/components/CategoryFilter.tsx`: `CategoryFilterBar` 신규 export — `categories` props(catList)를 받아 항상 `전체` 다음에 받은 순서 그대로 `CategoryFilter`를 렌더한다(내부 하드코딩 카테고리 배열 없음, `data-category-filter-bar`, `data-category-tab`).
- `src/App.tsx`: 캘린더 상단 필터를 `CategoryFilterBar categories={catList}`로 교체하고 unused `CAL_ROW1/CAL_ROW2` 상수 제거. `updateCatList`가 삭제·추가·드래그 순서 이동 시 상태 변경과 같은 시점에 `localStorage['healstory.categories']`에 저장(useEffect 저장도 유지). `catColor()`로 캘린더 필터 색·날짜 셀 기록 색·선택일/다가오는 일정/전체 기록 목록 텍스트 색·홈 주간 기록 색·건강카드 과별 그룹 점 색이 모두 catList의 색을 따른다.

### 9) 온보딩·인증 화면 모바일 뷰포트 높이(하단 '다음' 버튼 잘림 방지)
- `src/app/globals.css`: `:root { --app-vh: 100vh; }` 폴백 + `@supports (height: 100dvh) { :root { --app-vh: 100dvh; } }`.
- `src/App.tsx`: 모든 `100vh`를 `var(--app-vh)`로 교체(shell·OnboardingView·StorageSelectView·LoginView·Signup/Terms/Google/ForgotView).
- `OnboardingView`: `position:absolute; top:720` 버튼 배치를 없애고 `height/maxHeight:var(--app-vh); flex-direction:column; minHeight:0; overflow:hidden` 루트 안에 상단 콘텐츠(`flex:1; minHeight:0; overflowY:auto`)와 하단 CTA(`flexShrink:0; padding:12px 16px calc(16px + env(safe-area-inset-bottom))`, `data-onboarding-cta`, `data-onboarding-next`)를 분리. 일러스트는 `maxWidth:342; aspectRatio:390/400; height:auto`로 줄어든다.
- `StorageSelectView`도 같은 스크롤+고정 CTA 구조로, 스플래시는 절대 위치(top 868) 로딩 문구를 하단 고정·중앙 flex로 고쳤다.

## 테스트

- `node build.cjs` 성공, `npm test` 전체 PASS(25개 PASS 라인).
- `tests/transcribeApi.cjs`: 모델 순서(Flash Lite 최우선), 프롬프트 무음·추측·환각 금지 문구, 무음 환각 패턴 빈 문자열 처리, 실제 발화 유지, 폴백 순서 갱신.
- `tests/micUi.cjs`: 32kbps·250ms 청크, `data-composer-actions` gap 8px, 0.6초 이상 녹음 대기, 0.6초 미만/1024바이트 미만/AnalyserNode 무음 피크는 API 미호출+안내, 음성 피크는 전송.
- `tests/uiPolishUi.cjs`(신규, `npm run test:polish`): 직접 입력 칩 위치·스크롤 밖, 등록됨 배지 success 토큰·복용약 배지와 구분, 과별 그룹·최신순·건수, 수정 화면 저장하기·미입력 항목 저장·`저장이 완료됐어요`·헤더 뒤로가기 복귀, `CategoryFilterBar` catList 순서 그대로 렌더, 시트 드래그/추가/삭제 즉시·리마운트 후 필터 순서 유지, 캘린더 색 catList 반영, 온보딩/저장 방식 화면 dvh·flex·스크롤·CTA 구조.
- `tests/categorySheetUi.cjs`: 기존 카테고리 시트·필터 순서 테스트 그대로 PASS.
- `npx tsc --noEmit`: 새 코드로 인한 오류 없음(기존 `app/design-system.tsx`·기존 `App.tsx` 타입 오류만).
- 프로덕션 번들(`/app.js`)에서 `음성이 들리지 않았어요`·`data-category-filter-bar`·`data-hc-badge`·`저장이 완료됐어요`·`data-composer-actions`·`audioBitsPerSecond`·`data-onboarding-next`·`data-onboarding-cta`·`CategoryFilterBar` 포함 확인, `/app/globals.css`에서 `--app-vh: 100vh`/`100dvh`·`--color-success` 토큰 확인, `GET /api/transcribe` → 405(함수 배포 확인).

## 프로덕션 실브라우저 확인 (Chrome, 2026-12-20)

- **온보딩 390×664**: `example.com` 페이지에 프로덕션 앱 iframe 390×664(파티션된 새 저장소)로 열어 1~3번째 슬라이드 모두 `다음`/`시작하기` 버튼이 하단 safe-area 여백 안에 뷰포트 안(스크린샷 `browser/onboarding-390x664-top-2026-12-20-202836.png`, `browser/onboarding-390x664-slide3-2026-12-20-202856.png`). `저장 방식 선택` 화면도 하단 `선택 후 계속` 버튼이 뷰포트 안에 고정(`browser/storage-390x664-2026-12-20-202902.png`).
- **온보딩 390×844**: iframe 높이 844에서도 `다음` 버튼이 하단에 완전히 들어옴(`browser/onboarding-390x844-2026-12-20-202842.png`).
- **채팅 390px**: FAB → 채팅에서 `AI 없이 직접 입력하기` 칩이 입력창 바로 위 우측에 작게 표시되고 본문(진료 안내·스타터 칩)을 가리지 않음(`browser/chat-390x664-2026-12-20-202931.png`). 마이크와 보내기 버튼 사이 간격 확보.
- **건강카드 390px**: 기본 건강카드 `등록됨` 배지가 초록/틸(`#DDF2EC`/`#1F6E5E`)로 복용약 칩과 구분됨. 내 진료 기록이 `검사·치료 1건`, `여성 건강 2건`, `치과·교정 1건`처럼 과별로 묶여 표시됨(`browser/healthcard-390x664-top-2026-12-20-203056.png`).
- **수정 화면**: 하단 `저장하기` 버튼, 입력칸에 남긴 `비타민D`까지 저장 후 `저장이 완료됐어요` 스낵바와 건강카드 메인 복귀 확인. 다시 열어 헤더 `뒤로가기`(arrow_back) → 건강카드 메인 복귀 확인.
- **캘린더 카테고리 순서**: 카테고리 관리 시트에서 `여성 건강`을 핸들 드래그로 `일상·증상` 위로 이동 → 시트 닫자마자 캘린더 필터가 `전체 · 여성 건강 · 일상·증상 · 치과·교정 · 검사·치료`로 즉시 변경. iframe 새로고침(재로드) 후에도 같은 순서 유지 확인.
- **음성 실마이크**: 원격 브라우저에는 마이크 권한이 없어 실제 발화 왕복은 미검증. 프론트 무음 게이트·MediaRecorder 옵션·서버 모델 순서/프롬프트/환각 필터는 자동 테스트와 프로덕션 번들로 확인.
