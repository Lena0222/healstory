# healstory 채팅 사진·PDF AI 분석(OCR) 구현 · 검증 · 배포 (2026-12-20)

## 커밋

| 해시 | 내용 |
|---|---|
| `6b801e8` | feat: 채팅 사진·PDF 첨부 AI 분석(OCR) — Gemini inline_data 판독, 이미지 1280px 리사이즈, PDF 3MB 제한, 약관 반영 |
| `6bf3ebf` | fix: /api/chat 첨부·텍스트 모두 빈 요청은 400으로 거절(Gemini 빈 입력 호출 방지) |

`main` 푸시 → GitHub commit status `Vercel: success`(배포 `6b801e8`: `https://vercel.com/lena18/health-record-app/9sUdq36xRCfvtvVnVxYoKoHikDeZ`, `6bf3ebf`: `https://vercel.com/lena18/health-record-app/GMfnU6y635g1QtKHD2V3zF47Y3Ck`), 프로덕션 `https://health-record-app-three.vercel.app`.

## 구현 요약

### 1) 프론트엔드 (`src/lib/chatAttachments.ts` 신규, `src/App.tsx`, `src/lib/gemini.ts`, `src/components/ChatComposerFilled.tsx`)

- `chatAttachments.ts`: 채팅 첨부(`chatPhotos`)를 `/api/chat` `attachments: [{ mimeType, data(base64) }]`로 바꾸는 도우미.
  - 이미지는 캔버스로 **긴 변 최대 1280px · JPEG quality 0.82**로 리사이즈(투명 PNG는 흰 배경). 캔버스를 못 쓰거나 디코딩 실패 시 원본 그대로(허용 MIME 한정).
  - **PDF(`application/pdf`)는 base64 기준 개당 3MB 이하**만 AI 첨부. 초과 시 `파일이 커서 첨부만 되고 AI 자동 읽기는 건너뛰었어요` 안내 후 첨부만 되고 AI 읽기는 건너뜀.
  - 한 번에 **최대 3개**까지만 AI 첨부(나머지는 `사진·PDF는 한 번에 최대 3개까지 AI가 읽을 수 있어요...` 안내). 프론트 총 예산 4MB(Vercel 4.5MB 본문 한도 여유).
  - 기본 문구 `첨부한 사진·문서 내용을 읽고 건강 기록으로 정리해 주세요.`
- `App.tsx`
  - `addPhotos`: 허용 형식에 `image/heic`, `image/heif`(확장자 `.heic/.heif`) 추가, 안내 문구 갱신. 첨부한 원본 `File`은 `WeakMap`(메모리)에 보관해 클라우드 업로드 뒤에도 서명 URL 재다운로드 없이 AI 첨부로 사용(저장소·DB에는 남기지 않음). 3MB(base64) 초과 PDF는 첨부 시점에도 안내.
  - `handleSend`: 텍스트가 비어도 사진·PDF가 있으면 기본 문구로 전송. 전송 시 `prepareAiAttachments`로 `attachments`를 만들어 `sendChat(messages, mode, context, attachments)`로 전달. `original`·미리보기 문맥에는 실제 보낸 문구를 사용.
  - 기존 **P0-1**(`ai_transfer_agreed === false`면 AI 차단)과 **P0-7**(`Authorization: Bearer` 자동 첨부)은 첨부 전송에도 그대로 적용(전송 전 차단, `postJson` 공통 헤더).
  - 채팅 첨부 미리보기 아래 안내 문구: `첨부한 사진·PDF는 전송하면 AI가 읽어 건강 기록으로 정리해요. (한 번에 최대 3개, PDF는 3MB까지)`. 첨부 삭제 버튼에 `aria-label="첨부 삭제 <파일명>"`.
- `ChatComposerFilled`: `hasAttachments` prop 추가 — 텍스트 없이 첨부만 있어도 전송 버튼이 `arrow_upward`(`aria-label="전송"`, `data-can-send="true"`)로 바뀌어 전송 가능.
- `gemini.ts`: `sendChat(..., attachments?)` — 첨부가 있을 때만 body에 `attachments`를 싣는다.

### 2) 백엔드 (`api/chat.js`)

- `attachments` 검증: 배열 아님/항목 형식 오류/허용 외 MIME/빈 data/비-base64(`data:` 접두사 포함) → **400** (`첨부 파일 형식이 올바르지 않아요...`). 허용 MIME: `image/jpeg`, `image/png`, `image/webp`, `image/heic`, `image/heif`, `application/pdf`.
- 개수 **3개 초과** 또는 총 base64 **4.5MB 초과**(`MAX_CHAT_ATTACHMENTS_TOTAL_BASE64 = floor(4.5*1024*1024)`) → **413** `SAFE_TOO_LARGE_ERROR`.
- 첨부가 있으면 마지막 user 메시지의 `content`가 비어도 허용하고 기본 문구로 채움. `contents` 마지막 user 메시지 `parts`에 `{ inline_data: { mime_type, data } }` 추가.
- 첨부도 없고 사용자 텍스트도 비어 있으면 400(`messages required`) — 빈 입력으로 Gemini를 호출하지 않는다.
- `SYSTEM`·`PAST_SYSTEM` 공통 `ATTACHMENT_RULES` 추가: 약봉투·처방전·진료비 영수증·검사 결과지에서 날짜·병원(약국)명·진료/검사 내용·검사 종류와 주요 수치·처방약(`new_medications`, `[루틴]`/`[간헐]`)·비용(`cost`) 추출, 여러 건이면 `intent: "batch"`+`items`, 흐리거나 잘린 항목은 추측하지 말고 `question`으로 한 가지씩 질문, 의학적 해석·진단·처방 판단 금지, 문서에 인쇄된 날짜·연도 사용.
- apiGuard(토큰 401·동의 403·rate limit 429)는 기존처럼 body 파싱 전에 먼저 적용.

### 3) 약관 (`src/lib/policies.ts`)

- 개인정보처리방침 제1조·제4조: 수집·보관·국외 이전 항목에 "첨부 사진·PDF" 명시(사업자·국가·무료 API 학습 활용 고지 그대로).
- 민감정보 수집·이용 동의: "진료 관련 첨부 사진·PDF", "채팅에 입력한 건강 기록 텍스트, 첨부한 사진·PDF 파일".
- AI 국외 이전 동의: 이전 항목에 `사진·PDF 첨부 분석: 채팅에 첨부한 사진·PDF 파일(약봉투·처방전·진료비 영수증·검사 결과지 등)`, 이전 목적에 "첨부 사진·PDF 포함". 이용 시 주의사항에 첨부 사진·PDF에도 개인식별정보를 담지 말라는 안내 추가.

## 테스트

- 신규
  - `tests/chatAttachments.cjs`: MIME·data URL 파싱, PDF 3MB 제한, 최대 3개, 총 용량 예산, 안내 문구.
  - `tests/chatAttachmentsApi.cjs`: `inline_data` 조립(마지막 user 메시지에만), 텍스트 없이 첨부만 보낸 경우 기본 문구, 허용 MIME 6종, 잘못된 형식·MIME 400, 개수 초과·총 4.5MB 초과 413, 빈 입력 400, SYSTEM/PAST_SYSTEM 판독 규칙.
  - `tests/chatAttachmentUi.cjs` (jsdom): 사진만 전송(전송 버튼 활성·기본 문구·attachments), 텍스트+사진, PDF, 3MB 초과 PDF 안내·제외, 최대 3개, 동의 false 차단, 로그인 Bearer + 클라우드 업로드 원본 사용.
- 갱신: `tests/policies.cjs`(사진·PDF 문구), `tests/securityApi.cjs`(첨부 요청도 401/403), `package.json` `test:chat` 체인에 신규 테스트 포함.
- `node build.cjs` 성공, `npm test` 전체 PASS(24개 파일).

## 프로덕션 라이브 확인 (`https://health-record-app-three.vercel.app`, 2026-12-20 15:30 KST)

- `/app.js` HTTP 200 · 새 코드(`prepareAiAttachments`, `hasAttachments`, `data-chat-attachment-hint`, 약관 문구) 포함 확인.
- API 방어(curl):
  - `GET /api/chat` → 405
  - 잘못된 MIME(`image/gif`) → 400 `첨부 파일 형식이 올바르지 않아요. JPG·PNG·WebP·HEIC 이미지 또는 PDF만 보낼 수 있어요.`
  - 비-base64 data → 400, `attachments`가 배열 아님 → 400
  - 첨부 4개 → 413 `입력 내용이 너무 길어요...`(`SAFE_TOO_LARGE_ERROR`)
  - 빈 메시지 + 첨부 없음 → 400 `messages required`
- 실브라우저(앱 셸 390px, Chrome): 홈 → `기록하기` → 채팅 화면에서 `첨부(+)`·`음성 입력`·`음성 대화(graphic_eq)` 확인 → `첨부`로 테스트 이미지(`test-lab-result.png`, 가상의 검사 결과지) 첨부 → 썸네일·삭제(✕)·안내 문구 표시, 텍스트 없이도 전송 버튼이 `arrow_upward`(전송)로 활성 → 클릭 → AI 분석 후 미리보기:
  - 제목 `혈액검사 및 레보티록신 처방` · `갑상선·내분비 · 다녀온 진료` · 날짜 `2026년 12월 18일` · 병원 `온유내과의원` · 비용 `12,000원` · 복용약 제안 `레보티록신 50mcg [루틴]` (body에 TSH 4.2·참고치·처방약)
- 같은 테스트 문서의 PDF를 `/api/chat`에 첨부(텍스트 없음) → 200, 동일 내용 추출(`application/pdf` inline_data 동작 확인).
- 참고: 이미지·PDF 모두 응답까지 약 43초 소요(Gemini 무료 티어 비전 추론). 화면에는 `정리하는 중...`이 표시되며 실패는 없었다.
- 저장은 누르지 않아 프로덕션 데이터에 기록을 만들지 않았다. 테스트 문서·스크린샷: `downloads/healstory-ocr-verify/` (`test-lab-result.png`, `test-lab-result.pdf`, `healstory-chat-before-attach-*.png`, `healstory-chat-photo-attached-*.png`, `healstory-chat-photo-analyzed-*.png`).

## 사용자 확인용

- 지현 님이 폰에서 바로 테스트: 집에서 들어가 `기록하기` → `+`로 약봉투·처방전·검사 결과지·영수증 사진이나 PDF 첨부 → 전송 버튼 누르면 AI가 읽어 기록 미리보기를 띄운다. 흐리게 찍힌 항목은 AI가 한 가지씩 되묻는다.
- 이번 기능으로 추가로 실행할 SQL·환경변수 설정은 없다.
