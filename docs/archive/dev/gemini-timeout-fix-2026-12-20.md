# /api/chat · /api/health-card Gemini 60초 타임아웃 수정 · 속도 최적화 (2026-12-20)

## 커밋

| 해시 | 내용 |
|---|---|
| `bd6a63d` | fix: /api/chat·/api/health-card Gemini 60초 타임아웃 수정 — Flash Lite 1순위, 모델별 AbortSignal.timeout, thinkingBudget 0 |

`main` 푸시 → GitHub commit status `Vercel: success`(배포 `https://vercel.com/lena18/health-record-app/HYJqTwRdaQYyBLAoBVMaszYWdeb6`), 프로덕션 `https://health-record-app-three.vercel.app`.

## 원인

- `api/chat.js`·`api/health-card.js`의 `MODELS` 루프는 첫 모델 `gemini-2.5-flash`에 대해 `fetch` 타임아웃이 없었다. 첫 모델이 지연/무응답이면 다음 모델(`gemini-2.5-flash-lite` 등)로 넘어가지 못하고 Vercel 함수 60초 타임아웃까지 멈췄다.
- `gemini-2.5-flash`는 기본 thinking이 켜져 있어 응답이 길어질 수 있었다(직전 OCR 실측 약 43초).

## 구현 요약

### 1) 모델 우선순위 — Flash Lite 최우선
- `CHAT_MODELS`·`HEALTH_CARD_MODELS` = `['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-3.8-flash']`.
- 이전: `['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3.8-flash', 'gemini-3-flash-preview']`.

### 2) 모델별 `AbortSignal.timeout` + 다음 모델 fallback
- 각 모델 `fetch`에 `signal: AbortSignal.timeout(timeoutMs)` 적용.
  - 일반 텍스트 요청 `CHAT_TIMEOUT_MS = 10000`(10초), `HEALTH_CARD_TIMEOUT_MS = 10000`.
  - 첨부 사진·PDF OCR 요청 `CHAT_ATTACHMENT_TIMEOUT_MS = 20000`(20초).
- 타임아웃(`TimeoutError`/`AbortError`)·네트워크 예외는 `catch`에서 로그만 남기고 즉시 `continue`하여 다음 모델로 넘어간다. 응답 body(`response.json()`) 읽기도 같은 signal로 끊긴다.
- 전체 예산 `CHAT_TOTAL_TIMEOUT_MS = 50000`(50초), `HEALTH_CARD_TOTAL_TIMEOUT_MS = 40000`(40초) — 남은 시간만큼만 다음 모델을 기다리고, 초과하면 루프를 멈춰 Vercel 60초 제한 안에 503 JSON 오류를 돌려준다. (첨부 20초×4=80초가 함수 한도를 넘지 않도록.)
- 모든 모델이 타임아웃/네트워크 예외로 실패하면 503 + `SAFE_OVERLOAD_ERROR`(업스트림 원문은 서버 로그에만). 기존에는 네트워크 예외가 outer catch로 가 500이었다.

### 3) `gemini-2.5-flash` thinking 지연 방지
- `buildGenerationConfig(model, base)`: `model === 'gemini-2.5-flash'`일 때만 `generationConfig.thinkingConfig = { thinkingBudget: 0 }`을 넣는다. 다른 모델(Flash Lite·3-flash-preview·3.8-flash)은 옵션을 거부할 수 있어 넣지 않는다.

## 테스트

- `node build.cjs` 성공, `npm test` 전체 PASS(27개 PASS 라인).
- 신규 `tests/geminiTimeoutApi.cjs` (`test:chat` 체인에 추가):
  - 모델 순서(Flash Lite 1순위), 타임아웃 상수(10초·20초·전체 예산 < 60초).
  - `buildGenerationConfig`가 `gemini-2.5-flash`에만 `thinkingConfig: {thinkingBudget: 0}`을 넣고 다른 모델에는 넣지 않음.
  - 첫 모델 성공 시 1회 호출·`AbortSignal` 전달·10초 타임아웃, Flash Lite 503 시 `gemini-2.5-flash`로 넘어가며 `thinkingConfig` 적용.
  - 첫 모델이 응답 없이 끊길 때(테스트에서는 짧은 AbortController로 대체) 10초를 기다리지 않고 다음 모델로 넘어가 200, OCR 첨부 요청은 20초 타임아웃.
  - 4개 모델 모두 타임아웃이면 503 `SAFE_OVERLOAD_ERROR`, 원문 비노출·서버 로그만.
  - `/api/health-card`도 동일 검증.
- 갱신 `tests/securityApi.cjs`: `/api/chat` 네트워크 예외는 4개 모델 fallback 후 503 `SAFE_OVERLOAD_ERROR`(원문·스택 비노출 유지).

## 프로덕션 실측 (`https://health-record-app-three.vercel.app`, 2026-12-20 23:06~23:08 KST)

배포 완료(`Vercel: success`, 23:06:48) 후 익명 `POST` curl 실측:

| 요청 | HTTP | 응답 시간 | 결과 |
|---|---|---|---|
| `POST /api/chat` 요약(기록 2건 + 건강카드 context) | 200 | **4.10초** | `intent: "summary"`, 기록 요약 JSON 정상 |
| `POST /api/chat` 단일 기록("어제 두통… 타이레놀 처방") | 200 | **4.79초** | `intent: "single"`, 날짜 2026-12-19·타이레놀(간헐) 추출 |
| `POST /api/chat` 사진 OCR(`test-lab-result.png` 첨부) | 200 | **5.69초** | 혈액검사 결과·온유내과의원·12,000원·레보티록신(루틴) 추출 (기존 약 43초 → 5.7초) |
| `POST /api/health-card`("매일 먹는 혈압약… 새우 급성 알레르기") | 200 | **6.52초** | 1차 답변·유도 질문(`done: false`) 정상 |
| 문서 커밋 배포 후 `POST /api/chat` 요약 재측정 | 200 | **5.17초** | `intent: "summary"` 정상 |

- 이전 60초 타임아웃 현상 재현 없음. 무료 Gemini API 429/무응답 없이 전 요청 200.
- `/api/chat`·`/api/health-card`는 익명 요청 시 동의 확인 없이(로그인 시 `profiles.ai_transfer_agreed`) 동작하는 기존 가드를 그대로 유지.
- 테스트 요청은 응답만 확인했고 프로덕션 데이터에 기록을 저장하지 않았다.
