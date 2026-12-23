# 힐스토리 제작 규칙

이 프로젝트는 스터디용 산출물이 아닌 Android / Google Play 출시를 목표로 한다.
작업 전 `design.md`, `docs/release/release-rules.md`, `docs/planning/prd.md`를 읽는다.
현재 구현 기준은 `docs/design-system/HEALSTORY-DESIGN-SYSTEM.md`(디자인·UI 마스터, 커밋 `2e30e9c` 기준)와 `docs/dev/decisions.md`(기술 결정 D1~D20)이며, 최신 현황은 `docs/dev/vertical-slices.md`·`docs/history/project-timeline.md`를 본다.
Expo 변경 전 https://docs.expo.dev/versions/v57.0.0/ 의 해당 API 문서를 확인한다.

- 기기 내 저장 우선. 사용자 승인 없이 의료 기록을 원격 API, 로그, 분석 서비스에 전송하지 않는다.
- AI 미연결 기능을 AI라고 표시하지 않는다. 진단·원인·투약 권고를 생성하지 않는다.
- 기록 원문, 정리된 내용, 미확인 상태를 보존한다. 예정 일정은 자동 완료하지 않는다.
- Android UI는 React Native 컴포넌트로 구현한다. HTML 웹 미리보기와 혼동하지 않는다.
  - 단, 현재 라이브 서비스는 모바일 우선 웹앱/PWA(`https://health-record-app-three.vercel.app`, Vercel)이며, 웹 런타임의 토큰·레이아웃 기준은 `src/app/globals.css`·`HEALSTORY-DESIGN-SYSTEM.md`이고 Android 네이티브 카탈로그 토큰은 `src/design-system/figma-tokens.json`이다(둘은 별개).
- 색·글꼴·간격은 디자인 토큰을 사용한다. 터치 영역 48dp, 본문 16sp, 보조글 14sp를 기본으로 한다.
- 반응형·가독성 기준은 `docs/design-system/responsive-readability.md`(600/840px 분기, 최대 640, 캘린더 336px, 100/150/200% 확대)를 따른다. 현재 웹 앱 셸은 `--app-max-w`(600px 미만 100% / 600px 이상 640px 중앙)·`viewport-fit=cover`+safe-area를 쓴다.
- 접근성 글자 확대를 끄지 않는다. 캘린더는 색과 짧은 제목을 함께 표시한다.
- 비밀 키는 소스/앱 번들에 넣지 않는다. 기기 데이터의 암호화 상태를 확인하지 않고 암호화됐다고 주장하지 않는다.
- AI API는 서버 라우트(`api/*.js`)에서 중계하고 `src/lib/apiGuard.cjs`(토큰 401·AI 동의 403·rate limit 429·크기 413)를 거친다. 모델 체인·타임아웃·첨부 한도는 `docs/dev/decisions.md` D3·D8·D9·D14를 따른다.
- `docs/supabase-*.sql`의 실행문은 `tests/sqlDocs.cjs`가 정적으로 검증하므로 수정하지 않는다. 실행 상태·운영자·약관 문구는 `docs/dev/decisions.md` D17·D19와 `docs/release/privacy-and-release-actions.md`를 본다. (`docs/supabase-seed-test-account.sql`은 로컬 테스트 전용 더미 시드 — 커밋하지 않는다.)
- 사용자 테스트는 사용자가 담당한다. 에이전트는 타입 검사, 빌드, 데이터 로직 자동 검사(`npm test` 16개 체인, `node tests/sqlDocs.cjs` 포함)를 수행하고 실제 기기에서 미검증된 항목을 명시한다.
- 출시 정책은 날짜와 출처를 함께 기록한다. 출시 직전에 다시 확인한다.
- 사용자에게 파일이 생성됐다는 사실과 앱이 출시 준비를 마쳤다는 사실을 구분해 보고한다.

- 디자인 수정 전 `docs/design-system/design-history-policy.md`에 따라 이전안·미채택 대안을 보관하고, 현재 화면과 문서를 새 내용으로 교체한다. 변경 이유와 최신 화면 링크를 남긴다.
