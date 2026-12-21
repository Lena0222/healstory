# healstory AI 속도·타임아웃 개선 · 채팅 세션 유지 · 방법 A 백그라운드 초안 (2026-12-21)

## 커밋

| 해시 | 내용 |
|---|---|
| `30e14de` | feat: healstory AI 속도·past 타임아웃 개선, 채팅 세션 유지·컨텍스트 경량화, 방법 A pending_chat_drafts 백그라운드 초안 |
| `80ddcc0` | fix: /api/chat past 프롬프트 경량 컨텍스트 위치 정리 + Gemini 배열·코드펜스 JSON 응답 파싱 방어 |
| `0e13f5d` | docs: 검증·배포 기록(이 문서) |

`main` 푸시 → GitHub commit status `Vercel: success`(기능 배포 `30e14de`: 2026-12-21T06:54:31Z = 15:54:31 KST, `https://vercel.com/lena18/health-record-app/5jy2QZk9EUs9hBfUXXDQ8jxjnpD2` / 최종 `80ddcc0`: 2026-12-21T07:03:34Z = 16:03:34 KST, `https://vercel.com/lena18/health-record-app/CcYma6XukNhTDiEWWwN2RH3PZ2GH`), 프로덕션 `https://health-record-app-three.vercel.app`.
프로덕션 `/app.js`에 `pending_chat_drafts`·`healstory.chat_session`·`이전 기록을 하나씩 정리하고 있어요`·`아까 보내신 기록 정리가 끝났어요` 반영 확인.

## 1) AI 응답 속도 & past 503 타임아웃

### 원인 재현 (배포 전, 2026-12-21 15:39 KST)

5줄짜리 `past` 모드 입력(기록 1건 context 포함)을 프로덕션 `/api/chat`에 전송 → **HTTP 503, 20.83초**.
모델 목록의 `gemini-2.5-flash-lite`(10초)·`gemini-2.5-flash`(10초)가 연달아 10초 타임아웃에 걸린 뒤 남은 모델이 실패해 전체가 503으로 끝나는 패턴.

### 모델 점검 (2026-12-18 기준 Gemini API 문서)

- `gemini-2.5-flash-lite`: 기존 키로 계속 사용 가능(1순위 유지). 응답이 가장 빠름.
- `gemini-2.5-flash`: **2026-12-01 폐기** — 요청이 `gemini-3.5-flash-lite`로 자동 라우팅됨. 목록에서 제외.
- `gemini-3-flash-preview`: 2025-12-17 공개 프리뷰(권장 대체 `gemini-3.6-flash`). 목록에서 제외.
- `gemini-3.5-flash-lite`: 2026-07 GA. 기본 thinking `MINIMAL` — JSON 추출용 저지연 모델로 2순위.
- `gemini-3.8-flash` / `gemini-3.6-flash`: GA. 기본 thinking `MEDIUM`이라 `thinkingConfig.thinkingLevel = 'LOW'`로 낮춘다.

최종 `CHAT_MODELS`·`HEALTH_CARD_MODELS`·`TRANSCRIBE_MODELS` = `['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash']`.
`buildGenerationConfig`: `gemini-2.5-flash`(과거 호환) → `{thinkingBudget: 0}`, `gemini-3.8-flash`/`gemini-3.6-flash` → `{thinkingLevel: 'LOW'}`, 3.5-flash-lite·2.5-flash-lite는 옵션 없음(기본 MINIMAL). Gemini 3에 `thinkingBudget`을 넣으면 간헐적 400이 나고, 2.5에 `thinkingLevel`을 넣으면 에러라 모델별로 분기한다.

### 타임아웃 (`api/chat.js`)

- 단일 텍스트 `CHAT_TIMEOUT_MS = 12000`
- `past` 모드 `CHAT_PAST_TIMEOUT_MS = 25000`, 사진·PDF `CHAT_ATTACHMENT_TIMEOUT_MS = 25000`
- 전체 예산 `CHAT_TOTAL_TIMEOUT_MS = 53000`(Vercel 함수 60초 제한 안, 남은 시간만큼만 다음 모델 대기)

### past 컨텍스트 경량화

- 프런트: `past` 모드 요청의 `context`에는 `records`(기존 기록 목록)를 싣지 않고 `healthCard`만 전송.
- 서버: `PAST_SYSTEM`에는 `buildPastContextBlock(context)`로 **건강카드 핵심 요약만** 덧붙이고 기존 기록 목록은 프롬프트에서 제외(4,000자 상한).
- 진행 문구: `past` 모드 여러 줄 입력 → `이전 기록을 하나씩 정리하고 있어요 (10~20초 정도 걸려요)`, 사진 2장 이상 → `사진을 하나씩 읽고 정리하고 있어요 (10~20초 정도 걸려요)`.
- `parseGeminiJson`: 모델이 코드펜스(```json)나 앞뒤 설명을 붙여도 JSON만 꺼내고, 배열(`[{...}, ...]`)로 답하면 여러 건이면 `batch items`, 1건이면 `extracted`로 정규화한다. JSON이 전혀 아니면 500 `SAFE_SERVER_ERROR`(실패한 `pending_chat_drafts`는 `error`). 경량 컨텍스트 블록은 `PAST_SYSTEM`의 응답 형식 안내 **앞**에 둔다(형식 지시 뒤에 붙으면 모델이 배열·비-JSON을 내는 경우가 있어서).

### `/api/transcribe.js`

- 모델별 `AbortSignal.timeout(15000)` + 전체 예산 `TRANSCRIBE_TOTAL_TIMEOUT_MS = 45000`, 응답 본문 읽기 중 타임아웃도 다음 모델로 fallback.
- `buildTranscribeGenerationConfig`: `gemini-2.5-flash` → `thinkingBudget: 0`, 3.8/3.6-flash → `thinkingLevel: 'LOW'`.
- `gemini-2.5-flash-lite` 1순위 유지.

## 2) 채팅 내역 유지 + AI 컨텍스트 경량화

- `src/lib/chatSession.ts` 신규: 사용자별 키 `healstory.chat_session.<userId|guest>`에 `chatMessages`·`draft`·`batchDrafts`·`newMedSuggestion`·`chatStep`(+`chatMode`·`chatQuestion`·`chatExtracted`) 저장·복원. 계정 전환 시 이전 사용자 대화가 새 키로 넘어가지 않게 복원이 끝난 뒤 같은 키일 때만 저장.
- 채팅창을 닫거나 앱을 다시 열어도 대화·미리보기 초안이 그대로 복원. `openChat(..., {fresh:true})`(검사 결과 기록)만 새 주제로 초기화.
- `sliceMessagesForChatApi`: `/api/chat`에는 **마지막 저장 완료 표시 이후**(새 주제)의 **최근 6개 메시지**만 전송, 맨 앞 assistant 말풍선은 제거하고 `saved` 표시는 서버로 보내지 않음.
- 저장 완료(`handleConfirm`·일괄 저장) 후 `saved: true` 말풍선 `✅ 기록을 저장했어요! 다음 기록은 새로 말씀해 주세요.`가 채팅 내역에 남고, 다음 입력은 그 표시 이후의 새 주제로만 전송. 마지막 말풍선이 저장 표시면 스타터 칩을 다시 보여준다.
- `sendChat`에 `draftId`(선택) 추가, `ChatMessage.saved` 추가.

## 3) 방법 A — `pending_chat_drafts` 백그라운드 초안

- SQL: **`docs/supabase-pending-drafts.sql`** (테이블 + 본인 전용 RLS SELECT/INSERT/UPDATE/DELETE + updated_at 트리거 + (user_id, status, created_at desc) 인덱스).
  - **Supabase 대시보드 → SQL Editor에서 아직 실행하지 않은 상태** — 실행 전에도 앱·API는 테이블 미존재를 조용히 무시한다.
- `api/chat.js`: 요청에 유효한 UUID `draftId` + 로그인 Bearer 토큰이 있으면 사용자 JWT로 `/rest/v1/pending_chat_drafts?on_conflict=id`에 upsert.
  - 시작 `status='processing'` → 성공 `status='ready', result_json=정규화된 parsed` → 실패 `status='error', error_message=안전 메시지`.
  - 테이블 미존재(404 PGRST205/42P01)·네트워크 예외·5초 타임아웃은 `console.warn`만 남기고 `/api/chat` 본래 응답은 절대 실패시키지 않는다. 게스트·잘못된 id는 무시.
- `src/lib/pendingDrafts.ts` 신규: 최신 `status IN ('processing','ready')` 1건 조회, 상태 변경(`dismissed`). 테이블/네트워크 오류 시 null/false.
- `src/App.tsx`:
  - 로그인 상태에서 앱 실행·`focus`·`visibilitychange` 시 조회, `processing` 건은 3초 간격으로 완료 확인.
  - `ready` 건 → 홈 상단·채팅 상단 배너 **"아까 보내신 기록 정리가 끝났어요! 등록할까요?"** + `등록할까요?` 버튼(누르면 미리보기 카드 복원) / 닫기(`status='dismissed'`).
  - 이 화면에서 직접 보낸 요청의 결과는 화면에 반영한 뒤 `dismissed` 처리해 중복 배너를 띄우지 않는다.

## 4) 테스트·빌드

- `node build.cjs` 성공, `npm test` 전체 PASS(31개 PASS 라인).
- 신규: `tests/pendingDraftsApi.cjs`(processing→ready/error, past, 테이블 미존재·네트워크 예외·게스트·잘못된 id·무효 토큰), `tests/chatSessionUi.cjs`(사용자별 키 복원·계정 분리, 최근 6개/저장 표시 이후 자르기, 저장 완료 표시, past 진행 문구·기록 context 제외, ready 배너→미리보기/dismissed·processing 3초 폴링·테이블 미존재).
- 갱신: `tests/geminiTimeoutApi.cjs`(새 모델 목록·12/25/53초·thinkingLevel LOW·past 경량 프롬프트), `tests/transcribeApi.cjs`(15/45초·thinkingConfig·타임아웃 fallback), `tests/sqlDocs.cjs`(pending_chat_drafts 스키마·RLS), `tests/examResultUi.cjs`(채팅 세션 유지로 바뀐 재진입 동작 반영).

## 5) 프로덕션 실측 (`https://health-record-app-three.vercel.app`, 2026-12-21 15:55~15:57 KST)

배포 완료 후 익명 `POST /api/chat` curl 실측:

| 요청 | HTTP | 응답 시간 | 결과 |
|---|---|---|---|
| **이전(배포 전)** 4줄 `past` 입력 | 503 | **20.83초** | `지금 이용자가 많아 AI 정리가 잠시 지연되고 있어요…` |
| **이후** 4줄 `past` 입력(#1) | 200 | **3.82초** | `extracted` 추출 + 부족 항목(피부과 검사 비용) 질문 |
| **이후** 4줄 `past` 입력(#2, 비용 포함) | 200 | **1.79초** | `extracted`(스케일링 50,000원) 추출 + 이어서 정리 안내 |
| 단일 기록(두통·온유내과·12,000원·타이레놀) | 200 | **1.78초** | `intent: single`, 타이레놀(간헐) 추출 |
| `80ddcc0` 반영 후 4줄 `past` 입력 3회 | 200 / 200 / 200 | **1.43초 / 2.63초 / 1.39초** | 3회 모두 `extracted` 객체 응답(200), 배열·500 재현 없음 |

- 이전 20초대 503 재현 없음, `past` 모드가 1~4초대 200 OK로 응답.
- 참고: `30e14de` 배포 직후 `past` 응답이 모델에 따라 JSON 배열로 오거나 비-JSON(500)으로 오는 경우가 한 번씩 관찰되어, `80ddcc0`에서 컨텍스트 블록 위치를 옮기고 JSON 파싱·배열 정규화를 보강함.
- 테스트 요청은 응답만 확인했고 프로덕션 데이터에 기록을 저장하지 않았다(로그인 계정도 미리보기만 열고 취소).

## 6) 390px 실브라우저 검증 (프로덕션)

기존 로그인 세션(테스트 계정)으로 프로덕션 접속 → 기기 기록 이관 모달 `취소` → `기록하기` → "어제 두통이 심해서 온유내과에 다녀왔어요. 진료비 12000원이었어요." 전송 → 미리보기 카드 확인 → **페이지 새로고침 후 `기록하기` 재진입**:

1. `이렇게 기록할까요?` 미리보기 카드(심한 두통 진료 · 2026년 12월 20일 · 온유내과 · 12,000원)가 localStorage 세션에서 그대로 복원 → `downloads/healstory-flows/healstory-chat-restore-preview-2026-12-21-155621.png`
2. 미리보기 `취소` 후 다시 새로고침해도 채팅 말풍선("어제 두통이 심해서 온유내과에 다녀왔어요. 진료비 12000원이었어요.")이 그대로 복원 → `downloads/healstory-flows/healstory-chat-restore-conversation-2026-12-21-155654.png`

두 캡처 모두 390×945 크롭, 오버플로 스크롤바 없음.

## 남은 일

- `docs/supabase-pending-drafts.sql`을 Supabase SQL Editor에서 실행해야 프로덕션에서 방법 A(앱을 닫은 뒤 완료된 초안 배너)가 실제로 동작한다. 실행 전에는 `/api/chat`은 정상 동작하고 초안 동기화만 조용히 건너뛴다.
