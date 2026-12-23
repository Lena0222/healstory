# 힐스토리 기술 결정 목록

작성일: 2026-12-09  
최종 갱신: 2026-12-23 (`projects/healstory` HEAD `2e30e9c`)  
근거 문서: docs/planning/prd.md · docs/planning/domain-story.md · docs/planning/mvp-priority.md · 실제 코드(`api/*.js`, `src/lib/*`, `src/App.tsx`)

---

## D1. 인증 방식 — 이메일+비밀번호 + Google OAuth 병행

이메일+비밀번호와 Google OAuth 두 방식을 모두 지원한다.  
근거: MVP 초기에는 이메일+비밀번호만 구현했으나, 가입 편의성을 높이기 위해 Google OAuth를 추가했다. 카카오 등 추가 소셜 로그인은 이후 검토한다.

## D2. 저장소 선택 — 클라우드 / 기기 모드

온보딩에서 사용자가 직접 선택한다. 클라우드 선택 시 Supabase에 동기화, 기기 선택 시 localStorage만 사용한다.  
근거: 로그인 없이 써보고 싶은 사용자와 개인정보 민감 사용자를 모두 수용한다.

## D3. AI 구조화 — Gemini API 서버 중계 + 4모델 체인·모델별 타임아웃 (2026-12-23 갱신)

채팅 입력의 AI 구조화는 Google Gemini API를 Vercel 서버 라우트(`api/chat.js`·`api/health-card.js`·`api/transcribe.js`)에서 중계해 호출한다.

- **모델 체인(3개 API 공통, 코드 실측)**: `gemini-2.5-flash-lite` → `gemini-3.5-flash-lite` → `gemini-3.8-flash` → `gemini-3.6-flash` (`CHAT_MODELS` = `HEALTH_CARD_MODELS` = `TRANSCRIBE_MODELS`). `gemini-2.5-flash`는 2026-12-01 폐기로 목록에서 제외, `gemini-3-flash-preview`도 제외.
- **thinking 설정**(`buildGenerationConfig`): `gemini-2.5-flash`(과거 호환)만 `thinkingBudget: 0`, `gemini-3.8-flash`/`gemini-3.6-flash`는 `thinkingLevel: 'LOW'`. Flash Lite·3.5-flash-lite는 옵션 없음(기본 MINIMAL). Gemini 3에 `thinkingBudget`, 2.5에 `thinkingLevel`을 넣으면 400이 나므로 모델별로 분기한다.
- **타임아웃**: `/api/chat` — 단일 텍스트 `CHAT_TIMEOUT_MS=12000`, `past` 모드 `CHAT_PAST_TIMEOUT_MS=25000`, 사진·PDF `CHAT_ATTACHMENT_TIMEOUT_MS=25000`, 전체 예산 `CHAT_TOTAL_TIMEOUT_MS=53000`. `/api/health-card` — `HEALTH_CARD_TIMEOUT_MS=10000`, `HEALTH_CARD_TOTAL_TIMEOUT_MS=40000`. `/api/transcribe` — 모델별 `TRANSCRIBE_TIMEOUT_MS=15000`, 전체 `TRANSCRIBE_TOTAL_TIMEOUT_MS=45000`. 모두 `AbortSignal.timeout`이며 응답 본문 읽기 중 타임아웃도 다음 모델로 fallback, 전체 예산을 넘기면 503 `SAFE_OVERLOAD_ERROR`.
- **응답 방어**: `parseGeminiJson`이 코드펜스(json 펜스)나 앞뒤 설명을 벗겨 JSON만 추출, 배열 응답은 여러 건이면 `batch items`·1건이면 `extracted`로 정규화. JSON이 아니면 500 `SAFE_SERVER_ERROR`. `past` 컨텍스트는 기록 목록 대신 건강카드 요약만(`buildPastContextBlock`, 4,000자 상한)을 `PAST_SYSTEM` 응답 형식 안내 앞에 둔다.
- **에러 문구**: `SAFE_SERVER_ERROR=AI 처리 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.`, `SAFE_OVERLOAD_ERROR=지금 이용자가 많아 AI 정리가 잠시 지연되고 있어요. 잠시 후 다시 시도해 보시겠어요?`, `SAFE_TOO_LARGE_ERROR=입력 내용이 너무 길어요. 내용을 줄여 다시 시도해 주세요.`, `SAFE_INVALID_ATTACHMENT_ERROR=첨부 파일 형식이 올바르지 않아요. JPG·PNG·WebP·HEIC 이미지 또는 PDF만 보낼 수 있어요.`. 업스트림 원문·스택은 서버 로그에만 남긴다.
- 근거: 초기 무료 티어(하루 1,500회)에서 출발해, 2026-12-20 1순위 `gemini-2.5-flash` 지연으로 60초 타임아웃이 나던 문제를 모델별 타임아웃 + Flash Lite 1순위로 4~6초대로 줄였다. 2026-12-21 `past` 모드 20.83초 503을 1.4~2.6초로 개선했다.

## D4. AI API 키 보안 — 서버 중계

Gemini API 키를 클라이언트에 직접 노출하지 않는다. Vercel API Route 또는 Supabase Edge Function을 서버 중계로 사용한다.  
근거: 클라이언트에 키가 노출되면 임의 사용·과금 위험이 있다.

## D5. 날짜 없는 기록 허용

date 필드가 null이어도 기록을 저장할 수 있다. AI가 "2022년 겨울쯤"처럼 모호한 날짜를 추정해 제안하고 사용자가 확인한다.  
근거: 5명 인터뷰이 모두 과거 기록에서 정확한 날짜를 모른다고 했다. 날짜 필수 입력 시 이탈.

## D6. 건강카드 업데이트 — 사용자 확인 후 저장

AI가 채팅에서 약·알레르기·진단명을 추출해도 자동으로 health_cards를 수정하지 않는다. 반드시 사용자가 확인·승인 후 저장한다.  
근거: 의학 정보는 오기록 시 위험하다. AI가 임의로 건강카드를 바꾸면 신뢰가 깨진다.

## D7. 카테고리 체계 — 앱 4종 + 사용자 추가·AI 6종 매핑 (2026-12-21 갱신)

앱 기본 카테고리는 일상·증상 / 여성 건강 / 치과·교정 / 검사·치료 4종이고, 사용자가 카테고리 관리에서 추가·삭제·순서 변경할 수 있다.  
예전 AI 6종 중 앱 4종에 없는 `갑상선·내분비` → `검사·치료`, `피부·기타` → `일상·증상`으로 서버(`api/chat.js`)·클라이언트(`src/lib/categories.ts`)에서 한 번 더 정규화한다(사용자가 만든 같은 이름의 카테고리가 이미 있으면 보존).  
근거: AI가 자유 분류하면 중복·불일치가 생기고, AI 6종을 그대로 저장하면 앱 카테고리 4종 필터·색상과 어긋난다. STEP 2에서 프롬프트도 4종으로 통일하고 응답 방어를 함께 둔다(`api/chat.js` `APP_CATEGORIES`·`normalizeChatCategory` export, `SYSTEM`·`PAST_SYSTEM` 프롬프트 4종).

## D8. 사진·PDF 첨부 — 구현 완료 (2026-12-20 OCR, 2026-12-23 갱신)

채팅 입력의 사진·PDF 첨부와 AI 판등(OCR)을 구현했다(`6b801e8`·`6bf3ebf`·`afec7db`).  

- **허용 MIME 6종**: `image/jpeg`, `image/png`, `image/webp`, `image/heic`, `image/heif`, `application/pdf` (`ALLOWED_ATTACHMENT_MIME_TYPES`). 파일 선택 `accept`: `.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif` + MIME.
- **이미지 가공**: 캔버스로 긴 변 최대 `IMAGE_MAX_EDGE=1280`px·JPEG `IMAGE_JPEG_QUALITY=0.82`로 리사이트(투명 PNG는 흰 배경). 캔버스 불가·디코딩 실패 시 원본 그대로(허용 MIME 한정).
- **크기·개수**: PDF는 base64 기준 개당 `MAX_PDF_BASE64_LENGTH=floor(3*1024*1024)`(3MB) 이하만 AI 판등, 초과 시 첨부만 되고 자동 읽기 생략(`파일이 커서 첨부만 되고 AI 자동 읽기는 건너뛰었어요`). AI에 한 번에 `MAX_CHAT_ATTACHMENTS=3`개까지(`사진·PDF는 한 번에 최대 3개까지 AI가 읽을 수 있어요. 나머지는 첨부만 할게요.`). 프론트 총 예산 `FRONTEND_TOTAL_BASE64_BUDGET=floor(4*1024*1024)`(4MB, Vercel 4.5MB 본문 한도 여유). 서버는 개수 3개 초과·총 base64 `MAX_CHAT_ATTACHMENTS_TOTAL_BASE64=floor(4.5*1024*1024)` 초과 시 **413** `SAFE_TOO_LARGE_ERROR`, 형식·MIME·빈 data 오류 시 **400** `SAFE_INVALID_ATTACHMENT_ERROR`. 첨부가 있어도 텍스트가 비면 `ATTACHMENT_DEFAULT_PROMPT=첨부한 사진·문서 내용을 읽고 건강 기록으로 정리해 주세요.`로 보낸다. 첨부·텍스트 둘 다 빈 요청은 400(`messages required`).
- **전송 형식**: `/api/chat` `attachments: [{ mimeType, data(base64) }]` → Gemini `contents` 마지막 user 메시지 `parts`에 `{ inline_data: { mime_type, data } }`. `ATTACHMENT_RULES`: 약봉투·처방전·진료비 영수증·검사 결과지에서 날짜·병원(약국)명·내용·검사 종류·주요 수치·처방약(`new_medications`)·비용 추출, 여러 건이면 `intent:"batch"`, 흐리거나 잘린 항목은 추측하지 말고 `question`으로 한 가지씩 질문, 의학적 해석·진단 금지, 문서에 인쇄된 날짜 사용.
- **저장(비공개)**: 클라우드 사진은 Supabase Storage `record-photos` 비공개 버킷(`docs/supabase-storage-photos.sql`, `public=false`, Storage RLS는 `storage.foldername(name)[1] = auth.uid()::text` 본인 폴더만 SELECT/INSERT/DELETE). 업로드 후 `createSignedUrl` 1시간 서명 URL로 조회하고 `records.photos`에는 `storage:<uid>/<recordId>/<file>` 참조를 저장(`photoStoragePath`·`resolvePhotoUrl`·`deletePhoto`). 기록 1건 삭제·전체 삭제 시 저장소 사진도 함께 삭제. 첨부 원본 `File`은 `WeakMap`(메모리)에만 두어 AI 첨부로 재사용(저장소·DB에 남기지 않음).
- **약관 고지**: 개인정보처리방침·민감정보·AI 국외이전 동의에 “첨부 사진·PDF” 항목을 명시. 2026-12-23부터 첨부 시 `data-disclaimer="attachment"` 가림 안내 표시(6.14).
- 근거: 채팅 입력과 건강카드 편집이 먼저 완성된 뒤 사진의 가치가 생긴다는 원래 범위를 만족해 2026-12-20 구현했다. 비공개 버킷·서명 URL은 P0-8·P1-9 보안 수정이다.

## D9. 음성 입력 — 구현 완료 (2026-12-19~21, 2026-12-23 갱신)

음성 입력은 채팅 입력창 마이크 버튼 → MediaRecorder 녹음 → `POST /api/transcribe`(Gemini 음성→텍스트) → 텍스트를 채팅 입력창에 채워넣는 흐름으로 구현했다.  

- **녹음 상수**: `MIC_MIN_RECORDING_MS=600`, `MIC_MIN_AUDIO_BYTES=1024`, `MIC_PEAK_THRESHOLD=0.01`, `MIC_AUDIO_BITS_PER_SECOND=32000`, `MIC_TIMESLICE_MS=250`(250ms 청크). `AudioContext`가 `running`일 때만 피크 판정, `suspended`·미지원 환경은 피크 판정을 건너뛴다.
- **무음·환각 차단**: 0.6초 미만·1024바이트 미만·피크 0.01 미만이면 `/api/transcribe`를 호출하지 않고 `음성이 들리지 않았어요. 다시 말씀해 주세요.` 스내프바. 서버는 프롬프트에 무음·잡음 시 추측·환각 금지·빈 문자열 `""` 반환을 명시하고, `sanitizeTranscriptText`·`isSilentHallucination`으로 `감사합니다.`·`구독과 좋아요`·`[무음]` 같은 전형적인 무음 환각 패턴을 빈 문자열로 바꾼다(실제 발화 문장은 유지).
- **모델·타임아웃·입력 한도**: `TRANSCRIBE_MODELS` 4모델 체인(D3), 모델별 15초·전체 45초, base64 `MAX_AUDIO_BASE64_LENGTH=floor(4.5*1024*1024)` 초과 413.
- **동의·안내**: 로그인 사용자의 `ai_transfer_agreed===false`면 음성 인식을 실행하지 않고 인라인 동의 카드에서 동의하라는 스내프바. 2026-12-23부터 첫 녹음 전 1회 마이크 사용 안내 모달(`healstory.mic_notice_seen`, 문구 `음성을 텍스트로 바꾸기 위해 마이크 권한을 사용해요. 변환된 텍스트 외의 음성은 따로 저장하지 않아요.`).
- 근거: 텍스트 채팅 UX를 먼저 검증한 뒤 음성을 붙였다. 무료 Flash Lite 전사와 무음 환각 필터로 오입력을 줄였다.

## D10. AI 의학 판단 금지

AI는 진단·원인 추정·약 추천 등 의학적 판단을 하지 않는다. 사용자의 추정과 확정된 의학 사실을 구분해 표현한다.  
근거: PRD "안 만들 것" 명시. 의학적 판단은 의사의 영역이다.

## D11. 중복 약 처리 — 무시

채팅에서 health_cards에 이미 있는 약과 동일한 항목이 나오면 추가하지 않고 무시한다.  
근거: 중복 항목은 혼란을 주고 편집 부담을 늘린다.

## D12. DB 함수 보안 — SECURITY DEFINER + search_path 고정

`public.delete_user()` 함수는 SECURITY DEFINER로 유지하되, `SET search_path = ''`를 명시하고 anon 역할의 EXECUTE 권한을 REVOKE한다. authenticated 역할만 호출 가능하며, 함수 내부에서 `auth.uid()`로 본인 데이터만 삭제하도록 제한한다.  
근거: Supabase Security Advisor 경고 대응. anon이 회원탈퇴 함수를 호출할 수 없어야 하고, search_path 미고정 시 스키마 하이재킹 위험이 있다.

## D13. 채팅 세션 유지 + 방법 A 백그라운드 초안 (`pending_chat_drafts`) — 2026-12-21

- **세션 유지**: 채팅 대화·미리보기 초안(`chatMessages`·`draft`·`batchDrafts`·`newMedSuggestion`·`chatStep`·`chatMode`·`chatQuestion`·`chatExtracted`)을 **사용자별 localStorage 키** `healstory.chat_session.<userId|guest>`에 저장·복원한다(`src/lib/chatSession.ts`, `CHAT_SESSION_PREFIX='healstory.chat_session.'`). 계정 전환 시 이전 사용자 대화가 새 키로 넘어가지 않게 복원이 끝난 뒤 같은 키일 때만 저장. `openChat(..., {fresh:true})`(검사 결과 기록)만 새 주제로 초기화.
- **AI 컨텍스트 경량화**: `/api/chat`에는 **마지막 저장 완료 표시(`saved:true`) 이후의 최근 6개 메시지**(`CHAT_API_MAX_MESSAGES=6`)만 보낸다. 맨 앞 assistant 말풍선 제거, `saved` 표시 미전송. `past` 모드는 기록 목록 대신 건강카드만 보낸다.
- **저장 완료 표시**: 저장 성공 후 `saved:true` 말풍선 `✅ 기록을 저장했어요! 다음 기록은 새로 말씀해 주세요.`(검사 결과는 `✅ 검사 결과를 기록했어요! …`) 남음. 다음 입력은 이 표시 이후 새 주제로만 전송.
- **방법 A**: `docs/supabase-pending-drafts.sql` — `pending_chat_drafts` 테이블(컬럼: `id uuid pk default gen_random_uuid()`, `user_id uuid not null references auth.users(id) on delete cascade`, `mode`, `status`, `user_messages jsonb not null`, `result_json jsonb`, `error_message`, `created_at`, `updated_at`) + 본인 전용 RLS 4개(SELECT/INSERT/UPDATE/DELETE, `auth.uid() = user_id`) + `updated_at` 트리거 + `(user_id, status, created_at desc)` 인덱스.
- **동작**: 요청에 유효한 UUID `draftId` + 로그인 Bearer 토큰이 있으면 `api/chat.js`가 사용자 JWT로 `/rest/v1/pending_chat_drafts?on_conflict=id`에 upsert(`processing` → `ready`+`result_json` 정규화 pared / `error`+안전 메시지). 테이블 미존재(404 PGRST205/42P01)·네트워크 예외·5초 타임아웃(`PENDING_DRAFT_SYNC_TIMEOUT_MS=5000`)은 `console.warn`만 남기고 `/api/chat` 원래 응답을 절대 실패시키지 않는다. 게스트·잘못된 id는 무시.
- **앱 복원**: 로그인 상태에서 실행·`focus`·`visibilitychange` 시 `fetchLatestPendingDraft()`(최신 `processing|ready` 1건), `processing`은 3초 간격 폴링, `ready`는 홈·채팅 상단 배너 `아까 보내신 기록 정리가 끝났어요! 등록할까요?` + `등록할까요?` 버튼(미리보기 복원) / 닫기(`status='dismissed'`). 직접 보낸 요청의 결과는 화면 반영 후 `dismissed` 처리해 중복 배너 없음.
- 근거: 앱을 닫아도 분석 결과가 남으며 대화가 사라지지 않았으면 좋겠다는 사용자 요청(2026-12-21). 기존 채팅 전체를 매번 AI에 보내면 무거워지므로 화면 보관과 AI 호출 컨텍스트를 분리했다.

## D14. AI API 공통 가드(`src/lib/apiGuard.cjs`)·입력 한도 — 2026-12-20

`/api/chat`·`/api/health-card`·`/api/transcribe` 3개 AI API 공통 가드(`apiGuard.guardAiRequest`).

- **토큰 검증**: `Authorization: Bearer` 토큰이 있으면 Supabase `/auth/v1/user`로 검증, 잘못/만료 토큰 **401**. 토큰이 없으면 익명 허용(가드 흐름: 토큰 검증 → IP/유저 rate limit → AI 국외이전 동의 확인).
- **동의 확인**: 로그인 사용자의 `profiles.ai_transfer_agreed === false`면 **403**, 행 없음·조회 실패는 레거시 허용.
- **Rate limit**: 메모리 기반 IP/유저 분당 20회(`RATE_LIMIT_MAX=20`, `RATE_LIMIT_WINDOW_MS=60*1000`), 초과 시 **429** + `Retry-After`(초), 문구 `요청이 너무 많아요. 잠시 후 다시 시도해 주세요.`.
- **크기 한도(413)**: `/api/chat` `MAX_CHAT_MESSAGES=30`, `MAX_CHAT_MESSAGE_CHARS=4000`, `MAX_CHAT_CONTEXT_CHARS=30000`; `/api/health-card` `MAX_HEALTH_CARD_MESSAGES=30`, `MAX_HEALTH_CARD_MESSAGE_CHARS=4000`, `text` 4000자, `previous` `MAX_HEALTH_CARD_DATA_CHARS=20000`; `/api/transcribe` base64 `4.5MB` 이내. 초과 시 413 `SAFE_TOO_LARGE_ERROR`(transcribe 413).
- 업스트림 Gemini 원문·스택은 `console.error`로만 남기고 응답은 안전한 일반 메시지.
- **클라이언트 토큰**: `src/lib/gemini.ts` `postJson`이 현재 Supabase 세션 `access_token`을 `Authorization: Bearer <token>`으로 자동 첨부. 클라이언트 번들에 Gemini 키를 넣지 않는다(서버 중계).
- 근거: P0-7 보안 수정. AI API 오용·과금·프롬프트 주입 범위 제한.

## D15. 반응형 레이아웃 통일(`--app-max-w`)·Android 뒤로가기 스택 — 2026-12-23 (`af7f3d1`)

- **`--app-max-w`**: `src/app/globals.css`에 `:root { --app-max-w: 100%; }` + `@media (min-width: 600px) { :root { --app-max-w: 640px; } }`. 메인 셸(`shell`)·고정 하단(`fixedBottom`·GNB)·FAB(`fabWrap`)·모든 풀스크린 오버레이·바텀시트·ChatComposer가 `maxWidth:'var(--app-max-w)'`를 쓴다. 390px 고정 셸·카테고리 시트 430px 예외는 제거. 기준은 `docs/design-system/responsive-readability.md`(600/840px 분기, 640 최대 폭, 캘린더 336px, 56px 주요 터치 권장, 100/150/200% 확대検査).
- **safe-area**: `index.html` `viewport-fit=cover`, `TopAppBar` `paddingTop: calc(var(--spacing-sm) + env(safe-area-inset-top))`, `GNB` `height: calc(80px + env(safe-area-inset-bottom))` + `paddingBottom: env(safe-area-inset-bottom)`, 채팅 입력창·하단 CTA·바텀시트·`AllRecordsOverlay` 목록 하단에 `env(safe-area-inset-bottom)`.
- **뒤로가기 스택**: `backLayers: BackLayer[]`(모달 > 시트 > 오버레이 > 인증 흐름 > 탭→홈 순)를 렌더 시점에 쌓아 레이어가 1개 이상인 동안 `history.pushState({__healstoryBack:true, depth:len}, '')` 센티널 1개를 유지하고 `popstate`에서 마지막 레이어 `close()`를 한 겹 실행한다. UI 버튼으로 닫을 때는 `backIgnorePopRef`로 그 popstate를 무시하고 `history.back()`으로 센티널을 소비한다. 미지원 환경(`history.pushState` 없음)은 기존 동작 그대로. 회귀 테스트 `tests/backStackUi.cjs`.
- 근거: 태블릿·PC에서 390px 고정 셸을 640px로 확장해 가독성을 살리고, Android 하드웨어·제스처 뒤로가기가 앱을 바로 닫는 대신 가장 안쪽 레이어부터 닫히게 한다.

## D16. UX 1차 개선 — 빈 날짜 스타터·전체 기록 오버레이·처음 질문으로 — 2026-12-23 (`62dd682`)

- **빈 날짜 스타터 카드(`EmptyDatePrompt`)**: 홈·캘린더에서 기록 없는 날짜를 선택했을 때 채팅을 강제로 열지 않고 `{YYYY년 M월 D일}로 건강 기록할까요?` + 스타터 4개(`STARTERS`)를 그 자리에 보여준다. 탭하면 해당 날짜로 채팅을 열고 그 문구를 바로 전송(`past`는 `past` 모드).
- **전체 기록 오버레이(`AllRecordsOverlay`) vs 건강카드 분리**: 캘린더 하단은 `최근 기록` 5건 + `전체 기록 더보기 ({N}건)`으로 축소하고, 전문 검색·열람은 `AllRecordsOverlay`(탭 `전체`/`과별`/`미분류`, 20건씩 `더 보기`, `DetailOverlay` 중첩, 뒤로가기 스택 `allRecords`)로 분리했다. 건강카드의 `내 진료 기록`은 과별 `N건` 요약 행 → 연도·월별 `RecordGroupSheet` 그대로(3단 구조).
- **홈 `직접 입력하기` 제거**: 홈의 떠 있던 버튼(`data-manual-entry`) 삭제, 채팅 안 `AI 없이 직접 입력하기` 칩(`data-manual-entry-chat`)만 유지.
- **채팅 `처음 질문으로` 칩**(`data-chat-back-starters`): 대화 메시지는 보존한 채 초안·오류를 정리하고 스타터 4개로 복귀.
- 근거: 화면을 덜 거치고 바로 시작하고, 기록이 쌓여도 캘린더가 길어지지 않게 한다. 회귀 테스트 `tests/uxBatch1Ui.cjs`.

## D17. Google Play Health 정책 대응 — 의료 면책·라벨·마이크 1회 안내·공개 `/privacy.html` — 2026-12-23 (`2e30e9c`)

- **의료 면책 고지**: `MedicalDisclaimerNote`(`data-disclaimer="healthcard"|"chat"|"attachment"`, 12/18 muted) — 건강카드 화면·`CommonInfoOverlay`·`SpecialtyCardSheet`에 `이 화면은 본인이 기록한 개인 메모이며, 의학적 진단·치료를 대체하지 않아요. 의료 상담은 전문 의료진과 상의하세요.`; 채팅 상시 `AI 정리 결과는 참고용이며 오류가 있을 수 있어요. 진단·처방 판단은 의사와 상의하세요.`; 사진·PDF 첨부 시 `선택한 사진·PDF만 글자 정리에 사용해요. 주민등록번호 등 민감한 정보는 가리고 올려 주세요.`.
- **라벨 교체**: `진단·부작용` → **`기록한 증상·부작용`**(기본 건강카드 그룹·기본 건강 정보 편집 섹션·플레이스홀더 `증상, 메모 또는 부작용 입력`·채팅 건강카드 힌트·온보딩·약관 문구). 데이터 필드 `conditions`·저장 값은 그대로.
- **1회 마이크 사용 안내 모달**: 첫 녹음 전 `healstory.mic_notice_seen` 확인 후 모달(`확인하고 말하기`/`취소`), 확인해야 녹음 시작.
- **공개 개인정보처리방침 `/privacy.html`**: 루트 `privacy.html`(로그인 없는 정적 페이지, 스크립트·비밀번호 입력 없음, Pretendard, `#845EB0`/`#F7F5FB`, 420px 미디어쿼리). `build.cjs`→`dist/privacy.html`, `server.cjs` 정적 라우트, `vercel.json` `Cache-Control`. `src/lib/policies.ts` `privacy` 문서 문구와 일치. `PolicyOverlay`의 privacy 문서에는 새 창 링크 `data-privacy-page-link`.
- **운영자·약관 문구**: 운영자(개인정보 보호책임자) **김지현**, 문의 이메일 **jgim53722@gmail.com**, 시행일 `2026년 12월 20일`, AI 이전 사업자 `Google LLC (미국) — Gemini API`, 현재 무료 티어 단계라 입력 내용이 Google 모델 학습·품질 개선에 활용될 수 있음 고지 + 민감 개인식별정보 직접 입력 자제 안내 + 스토어 정식 출시 시 학습 제외 유료 모델 전환 예정. 거짓 “학습 미이용” 문구 제거. 게스트센터 문의는 `POST /api/support` → Supabase `support_inquiries` 저장 + `SMTP_USER`·`SMTP_PASS`가 있으면 `nodemailer`(smtp.gmail.com:465)로 `jgim53722@gmail.com`에 알림 메일(메일 실패는 로그만 남기고 접수 유지, 환경변수 미설정 시 저장만).
- 근거: Google Play Health 정책(비의료기기 역할 안내·전문가 상담 안내·개인정보처리방침 공개 URL). 회귀 테스트 `tests/policyComplianceUi.cjs`.

## D18. STEP 2 계정·데이터 보강 — 2026-12-21 (`58ad891`)

- **온보딩**: 마지막 장에 저장 방식 선택 통합(`이 기기에 저장하고 시작하기` = `storage_mode='device'`, `계정으로 저장하기` → `LoginView`), 별도 `StorageSelectView` 제거, 과장된 “기기에 암호화하여 저장” 문구 제거.
- **채팅 인라인 AI 동의 카드**: 로그인 `ai_transfer_agreed===false` 사용자가 채팅을 열면 인라인 카드로 바로 동의(`profiles` upsert + `auth.updateUser`, 게스트 `healstory.ai_transfer_agreed`) 후 보관한 메시지를 이어서 전송. 동의 전 전송은 API 호출 없이 보관.
- **카테고리 6→4 정규화**: `src/lib/categories.ts` `normalizeCategory`·`normalizeAiCategory`·`categoryOptions`(D7와 연계). 수정 화면과 채팅 미리보기에 카테고리 `<select>` 추가.
- **CSV RFC 4180 (`src/lib/csv.ts`)**: 컬럼 `date,category,title,hospital,body,cost,planned`, 모든 값 `"..."` 감싸기·내부 `"`→`""`, 행 구분 CRLF, UTF-8 BOM(`\uFEFF`) 포함. 가져오기는 문자 단위 상태 머신으로 따옴표 안 줄바꿈·쉼표·큰따옴표를 한 셀로 유지, BOM 제거·빈 줄 무시·헤더 별칭(date/날짜 …)·카테고리 정규화.
- **홈 `날짜 미확인 N건`→`UndatedSheet`**: 날짜 없는 기록(`!r.date`)이 있으면 홈에 버튼(`data-undated-home`), 시트에서 날짜를 넣어 저장하면 `date` 채움·`dateNote:'날짜 미확인'` 정리·홈·캘린더 날짜로 이동.
- **이메일 사전 중복 차단**: `check_email_available(p_email text)` RPC(`docs/supabase-check-email.sql`, `docs/supabase-profiles.sql` 8절) — `auth.users`의 인증 완료(`email_confirmed_at is not null`) 행 또는 `profiles` 같은 이메일이 있으면 `false`. `signUp` 전에 호출해 이미 가입된 이메일이면 `이미 가입한 적이 있어요. 로그인으로 이동할게요.` 스내프바 + 로그인 화면 이동(이메일 유지·비밀번호 비움). RPC 미설치 시 `signUp` 응답 `identities: []` fallback.
- **아이디 확인 fallback**: `profiles` RLS로 anon은 0건만 보이므로 0건을 `사용 가능`으로 단정하지 않고 `unknown(확인 불가)`으로 반환(`{available:null, checked:false, source:'none'}`). RPC `check_username_available(target_username)`·`find_username_by_email(target_email)` (security definer, search_path 비움, anon·authenticated grant).
- **게스트 이관·계정 정리**: 클라우드 진입 시 기기 기록·건강카드가 있으면 사용자당 1회 이관 확인 모달, 모두 성공한 뒤에만 로컬 정리. 가족력 백업 키 사용자별 분리(`healstory.health_card.family_history.<userId>`). OAuth 콜백·recovery 복원(`src/lib/authInit.ts`) — OAuth 콜백이 있으면 `storage_mode='device'`를 무시·제거하고 세션 복구, `isCloud = !!session && !deviceMode`. 레코드·건강카드 로드 의존성은 `[authResolved(=session!==undefined), isCloud, session?.user?.id]`로 두어 `SIGNED_IN`·새로고침 후 서버 데이터를 다시 불러온다.
- **PWA·OG**: `manifest.webmanifest`(`힐스토리`, `standalone`, `start_url`/`scope` `/`, `orientation: portrait`, `theme_color #B5A0CF`, `background_color #F7F5FB`), 아이콘 192/512/maskable-512/apple-touch-icon 180, MY `data-pwa-guide` 안내. OG 제목 `힐스토리, 내 몸을 알아가는 기록`·`og-thumbnail.png` 1200×630.
- 근거: STEP 2 사용성·P1·아이폰 PWA 배포. 회귀 테스트 `tests/step2Data.cjs`·`tests/step2Ui.cjs`·`tests/authFlow.cjs`·`tests/authFlowUi.cjs`.

## D19. SQL 문서·실행 상태 — 2026-12-23 기준

`docs/supabase-*.sql`은 Supabase 대시보드 → SQL Editor에서 수동 실행하며, 앱·API는 미실행 테이블·함수를 감지해 fallback으로 동작한다. **`tests/sqlDocs.cjs`가 7개 SQL 파일의 실행문을 정적으로 검증하므로 실행문 자체는 수정하지 않는다.**

| 파일 | 역할 | 실행 상태(문서·기록 기준) |
|---|---|---|
| `supabase-delete-user.sql` | `delete_user()` (security definer·search_path 비움·auth.uid() 본인만·authenticated 전용) | 2026-12-20 사용자 실행 완료 보고 (P0-3개 SQL 중) |
| `supabase-support-inquiries.sql` | `support_inquiries` 테이블·RLS(insert anon/authenticated, select 본인만) | 2026-12-20 사용자 실행 완료 보고 |
| `supabase-storage-photos.sql` | `record-photos` 비공개 버킷·Storage RLS | 2026-12-20 사용자 실행 완료 보고 |
| `supabase-pending-drafts.sql` | `pending_chat_drafts` 테이블·RLS 4개·updated_at 트리거·인덱스 | 2026-12-21 사용자 실행 완료 보고(방법 A 동작 전제) |
| `supabase-health-cards-v2.sql` | `health_cards` `past_medications`·`supplements`·`vaccinations`·`specialty_cards` 컬럼 추가 | 실행 확인 없음 — 미실행 시 앱은 3단 fallback + 사용자별 로컬 백업 |
| `supabase-profiles.sql` | `profiles` 테이블·RLS·트리거·`check_username_available`·`find_username_by_email`·`check_email_available`(8절)·백필 | 2026-12-16·19·20 프로덕션 404(PGRST202/PGRST205) 확인. 이후 실행 확인 없음 — 미실행 시 `user_metadata`+`localStorage` fallback |
| `supabase-check-email.sql` | `check_email_available(p_email text)` 단독 실행본(`supabase-profiles.sql`과 동일 정의) | 2026-12-20 404 PGRST202 확인. 이후 실행 확인 없음 — 미실행 시 `identities:[]` fallback |
| `supabase-seed-test-account.sql` | 테스트 계정 `healstory1221@naver.com` 더미 시드 | 로컬 테스트 전용 — **git 미추적·커밋 대상 아님**. 2026-12-21 실행 성공 |

> 미확인 항목(`profiles`·`check-email`·`health-cards-v2` 등)은 사용자(지현)가 프로덕션 프로젝트(`fozwnyxvmjaimdkydwzv`) SQL Editor에서 실행했는지 확인이 필요하다. 프로덕션 프로젝트 주소를 꼭 확인해 실행한다.

- **Vercel 환경변수(선택)**: `SMTP_USER`·`SMTP_PASS`(Gmail 앱 비밀번호) — 미설정 시 문의 메일 알림만 생략되고 `support_inquiries` 저장은 유지. 과거 노출된 `GEMINI_API_KEY` 교체 권장.
- **Health card 컬럼 fallback**: 가족력(`family_history`)·확장 4컬럼은 미설정 시 3단→2단→기본 3컬럼 순으로 조회·저장을 재시도(`42703`/`PGRST204`).

## D20. 검증·테스트 기준 — 2026-12-23

- `npm test` = 16개 체인(test:logic, healthcard, healthcard-ui, auth, ui, back, chat, mic, category, meds, p0, polish, consent, step2, uxbatch1, policy). `tests/sqlDocs.cjs`는 `test:p0`에 포함. `node build.cjs`는 `dist/index.html`·`app.js`·`styles.css`·`app/globals.css`·`manifest.webmanifest`·`privacy.html`·`landing.html`·`assets/*`를 생성한다.
- 프로덕션 주소: `https://health-record-app-three.vercel.app` (Vercel `main` 자동 배포), 공개 개인정보처리방침 `https://health-record-app-three.vercel.app/privacy.html`.
- 자동 테스트는 jsdom·모킹 기반이며 실제 Android/iPhone 기기·실 OAuth 왕복·실 마이크 녹음은 기기 테스트로 남아 있다.

## D21. AI 프롬프트·응답 방어·데이터 모델 세부 규칙 (2026-12-23 코드 기준)

- **날짜·비용 기준**: 모든 AI 시스템 프롬프트에 KST 오늘 날짜(`todayKST`, `Date.now()+9h`)를 주입한다. 사용자가 “오늘/방금/아까”라고 했으면 `date`는 반드시 `todayKST`, 연도를 빼고 말하면 오늘 기준 가장 가까운 과거/현재 연도. 응답 방어(`api/chat.js`)에서도 `saidToday`인데 날짜가 비었거나 다른 연도면 `todayKST`로 보정(단 `past` 모드·일괄 항목은 제외). **비용(`cost`)은 원 단위 정수 문자열만** 쓰고 서버가 문자열·“만오천원”·“1.5만” 등을 숫자문자열로 정규화한다(`normalizeCost`). 클라이언트도 콤마를 제거해 표시한다.
- **복용약 루틴/간헐 (`MED_RULES`)**: `SYSTEM`·`PAST_SYSTEM` 공통. 진료·일정·증상 기록에 복용·처방 약이 언급되면 `new_medications: [{ name, frequency: "routine" | "occasional" }]`로 추출. `routine`(`[루틴]`) = 매일/꾸준히(혈압약·갑상선약·당뇨약·매일 영양제·장기 처방약), `occasional`(`[간헐]`) = 아플 때만/단기/필요 시(진통제·두통약·항생제 3일치·감기약·알레르기약). 문맥이 전혀 없으면 한 번 가볍게 묻는다: `말씀하신 약은 매일 드시는 루틴 약인가요, 필요할 때만 드시는 약인가요?`. `normalizeNewMedications`가 구버전 문자열 배열·라벨·한글 frequency를 정규화. 기록 `body`에 약 이름이 없으면 `[복용약] 혈압약(루틴), 타이레놀(간헐)` 줄을 덧붙이고 기존 `[복용약]` 줄은 교체한다.
- **검사 종류 되묻기**: 검사·검진인데 구체적 검사명(피검사·혈액검사·초음파·MRI·위내시경·종합건강검진 등)이 없으면 `missing`에 `"검사 종류"`를 넣고 `EXAM_KIND_QUESTION=어떤 검사인지도 알려주시겠어요? (예: 피검사, 초음파, 건강검진)`을 반환한다. 모델이 빠뜨려도 서버가 보정하되 이미 다른 질문(날짜 등)이 있으면 덮지 않는다(`EXAM_KIND_MISSING`).
- **건강카드 온보딩 2단계 유도(`/api/health-card`)**: 1차 답변은 `partial`로 보관하고 `done:false` + 유도 질문(알레르기 세부·가족력)을 반환, 2차 답변은 `previous`와 병합해 `done:true` 최종 카드. `없어요/됐어요/이대로 저장/그냥 저장`이면 1차 내용 그대로 최종. 1차에 알레르기 세부와 가족력까지 답했으면 유도 질문 생략. 알레르기 유형 태그(`ALLERGY_TYPES`: 키/라벨 `급성`/`급성`·`지연성`/`지연성`·`피부`/`피부·성분`·`약물·음식`/`약물·음식`)는 저장 시 `[급성] 새우`·`[지연성] 유제품`·`[피부] 나이아신아마이드`·`[약물·음식] …` 형식이고, `normalizeAllergyTag`가 `즉시/즉각→급성`, `피부/성분/화장품→피부`, `약물/음식→약물·음식`으로 정규화한다. 태그 없는 항목은 원문 그대로 표시한다.
- **AI 말풍선 서식 지침**: `SYSTEM`(summary)·`PAST_SYSTEM`에 “마크다운 헤딩 기호(`###`, `##`)를 남발하지 말고 짧은 소제목 한두 개·깔끔한 문단·`- ` 불릿·핵심 단어 `**강조**`만 사용”을 명시(기존 JSON 스키마 유지).
- **`past` 경량 컨텍스트**: `buildPastContextBlock(context)` — 건강카드 핵심 요약만 4,000자 상한으로 덧붙이고 기존 기록 목록은 제외.
- **데이터 모델(`src/model.ts`·`src/lib/healthCardFormat.ts`)**: `RecordItem = { id, title, date, dateNote, category: '일상·증상'|'여성 건강'|'치과·교정'|'검사·치료', hospital, body, original, cost, planned, photos: {name,url,path?}[] }`, 기기 저장 키 `onrecord.entries.v1`. `HealthCard = { medications, allergies, conditions, familyHistory, pastMedications, supplements, vaccinations, specialtyCards: Record<string, string[]> }` — UI 라벨은 `기록한 증상·부작용`이지만 필드명은 `conditions` 유지.
- **과별 건강카드 추천 칩(`SPECIALTY_HINTS`)**: `치과·교정` — 임플란트 개수·교정 치료 기간·사랑니 제거 / `여성 건강` — 가다실 접종·피임약 장기복용 이력·출산·수유 이력 / `갑상선·내분비` — 갑상선 저하증 진단·씬지로이드 복용 기간·초음파 검사 주기 / `피부·기타` — 민감성 피부·시술·레이저 이력.

## D22. SQL·가족력 컬럼 실행 참고

- `health_cards.family_history` 컬럼 추가 SQL(2026-12-16 안내): `alter table public.health_cards add column if not exists family_history jsonb not null default '[]'::jsonb;` — 미실행 시 앱은 `42703`/`PGRST204`를 감지해 기본 3컬럼으로 조회·저장을 재시도하고, 가족력은 `healstory.health_card.family_history.{userId|guest}`에 항상 백업·병합한다.
- `supabase-health-cards-v2.sql`의 4컬럼(`past_medications`·`supplements`·`vaccinations`·`specialty_cards`)도 같은 방식으로 미존재 시 fallback하며, 확장 필드는 `healstory.health_card.ext.{userId|guest}`에 항상 백업·병합한다.
- `supabase-profiles.sql`의 `profiles` 미설치 시 앱은 `user_metadata` + `healstory.profile_cache` fallback으로 가입·로그인·MY 표시를 진행하고, 아이디 중복 확인은 `준비 중(가입 시 재확인)`, 아이디 찾기는 로컬 캐시 → `준비 중` 안내를 보여준다.
- SQL 파일들의 실행 상태는 D19 표를 본다(미확인 항목은 사용자 확인 필요).

