# AI 채팅 말풍선 마크다운 렌더링 & flow03-3 재캡처 (2026-12-21)

## 커밋

| 해시 | 내용 |
|---|---|
| `b22bae9` | fix: AI 채팅 말풍선 마크다운(### 소제목·**볼드**·불릿) 안전 렌더링 + summary 프롬프트 정리 |

`main` 푸시 → Vercel 자동 배포 성공(`Vercel: success`, 2026-12-20T16:55:45Z, 배포 `https://vercel.com/lena18/health-record-app/9SdnUXjWPddiBam5qLnvpPzsbYrm`, 프로덕션 `https://health-record-app-three.vercel.app`). 프로덕션 `/app.js`에 `data-ai-heading` 렌더러 반영 확인.

## 1) 프런트 — AI 말풍선 안전 렌더러 (`src/App.tsx`)

- `renderAiInline` / `AiMessageBody` 추가. `dangerouslySetInnerHTML` 없이 React 엘리먼트로만 변환한다.
  - `### 소제목` / `## 소제목` (`^\s{0,3}#{1,6}\s+`) → 기호 제거 후 굵은 소제목(`fontWeight: 700`, `marginTop: 8px`, `[data-ai-heading]`).
  - `**강조**` → 실제 `<strong style={{fontWeight:700}}>`. 짝이 맞지 않아 남은 `**` 기호는 노출하지 않는다.
  - 줄 시작 `- ` / `* ` / `• ` → `•` 불릿(`[data-ai-bullet]`, 들여쓰기 유지, 줄바꿈 시 텍스트 정렬).
  - 그 밖의 HTML·스크립트 문자열은 일반 텍스트로만 표시된다(주입 없음).
- `ChatOverlay` 메시지 목록에서 AI(assistant) 말풍선만 `<AiMessageBody content={msg.content}/>`로 렌더링, 사용자 말풍선은 원문 그대로. 말풍선에 `data-chat-message={role}` 추가.
- 참고: 앱 코드의 AI 메시지 role 값은 `'assistant'`다(브리프 표기의 `'ai'`에 해당).

## 2) 백엔드 — summary 프롬프트 보강 (`api/chat.js`)

- `SYSTEM`의 `intent: "summary"` 지침과 공통 규칙, `PAST_SYSTEM` 규칙에 "마크다운 헤딩 기호(###, ## 등)를 남발하지 말고 짧은 소제목 한두 개·깔끔한 문단·`- ` 불릿·핵심 단어 `**강조**`만 사용" 안내를 추가했다.
- 기존 JSON 응답 스키마(`intent`/`summary`/`items`/`extracted`/`missing`/`question`/`new_medications`)와 다른 규칙은 그대로 유지.

## 3) 테스트·빌드

- `tests/chatFormatUi.cjs` 추가 → `npm run test:chat`에 포함.
  - UI(jsdom + React): `###`/`##` 소제목 3개(`fontWeight 700`, `marginTop 8px`), `**강조**` → `<strong>`(텍스트·굵기), `-`/`*` → `•` 불릿, 말풍선 안에 `###`/`**` 기호 비노출, `<img onerror>`·`<script>` 문자열이 엘리먼트로 주입되지 않음, `dangerouslySetInnerHTML` 미사용, 마크다운 없는 일반 AI 질문은 평문 그대로 표시.
  - API: `SYSTEM`·`PAST_SYSTEM` 서식 지침 포함, JSON 스키마 유지, summary 응답 그대로 반환.
- `node build.cjs` 성공, `npm test` 전체 PASS(29개 PASS).

## 4) 프로덕션 재캡처

- 프로덕션(`https://health-record-app-three.vercel.app`, 1920×945 뷰포트, 앱 셸 390px)에 기존 로그인 세션(`healstory1221@naver.com`)으로 접속. "기기 기록을 계정으로 옮길까요?"는 `취소`.
- `기록하기` → 스타터 칩 `저장된 내 기록 요약해줘` 클릭 → AI 응답 확인. 응답 말풍선에 `###`/`**` 기호 없이 **핵심 건강 정보**·**최근 진료 및 증상**·**다가오는 일정** 소제목(굵은 글씨)과 `•` 불릿, 굵은 핵심어가 표시됨. DOM 확인: `hasHash: false`, 불릿 8개, `<strong>` 17개.
- 캡처 전 앱 셸 바깥 왼쪽 여백을 클릭해 커서를 치우고, 오버플로가 없어 스크롤바 없음 확인 후 390×945로 크롭 → `downloads/healstory-flows/flow03-3-chat-summary.png` 새로 저장, `read_file`로 확인.
- 기록 저장·편집 없음(요약 조회만), `browser_close`로 세션 정리.
