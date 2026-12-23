# 힐스토리 (Healstory)

내 몸을 알아가는 개인 건강 기록 앱. 진료·증상·복용약·알레르기를 말하듯 적으면 AI가 정리하고, 진료실 앞에서 꺼내 보는 과별 건강카드로 모아 준다. 서비스명은 힐스토리(Healstory)로 확정했다. Android 패키지 `com.onrecord.app.dev`는 개발용 임시값이다.

## 현재 서비스 (2026-12-23, 커밋 `2e30e9c` 기준)

- **라이브 웹앱/PWA**: https://health-record-app-three.vercel.app (Vercel `main` 자동 배포) — 아이폰 사파리·안드로이드 브라우저에서 홈 화면에 추가해 앱처럼 쓴다(`manifest.webmanifest`).
- **계정·클라우드**: Supabase Auth(이메일+비밀번호·Google OAuth) + 서울 리전(`ap-northeast-2`) DB·Storage. 로그인 없이 **기기 저장** 모드도 지원한다.
- **AI**: Google Gemini API를 Vercel 서버 라우트(`api/chat.js`·`api/health-card.js`·`api/transcribe.js`)에서 중계한다. 무료 티어 단계라 입력 내용이 Google 모델 학습·품질 개선에 활용될 수 있음을 약관에 고지하며, 스토어 정식 출시 시 학습 제외 유료 모델로 전환할 예정이다.
- **공개 개인정보처리방침**: https://health-record-app-three.vercel.app/privacy.html (루트 `privacy.html`, 로그인 없이 열람)
- **운영자·문의**: 김지현 · jgim53722@gmail.com

## 실행

- 의존성 설치: `npm ci`
- 웹 빌드 + 로컬 서버: `npm run web` → http://localhost:8082 (`node build.cjs && node server.cjs`)
- 빌드만: `npm run build:web` (`dist/index.html`·`dist/app.js`·`dist/styles.css`·`dist/app/globals.css`·`dist/manifest.webmanifest`·`dist/privacy.html`·`dist/landing.html`·`dist/assets/*`)
- Android: `npm run android` / `npm run export:android` (Expo, dev 패키지). SQLCipher 네이티브 모듈이 필요하므로 Expo Go에서는 저장소를 열지 않는다.
- 브라우저/기기 저장 모드와 클라우드 기록은 별도이며 자동 동기화하지 않는다. 기기 모드는 localStorage를 쓰며, 계정에 옮기려면 MY `기기 기록 옮기기` 또는 로그인 직후 이관 확인 모달을 쓴다.

## 현재 기능

- **기록 입력**: 채팅형 AI 정리(단건·과거 복원 `past`·일괄 `batch`·요약 `summary`), 사진·PDF AI 판독(OCR), 음성 입력(녹음→`/api/transcribe`), AI 없이 직접 입력, 저장 전 미리보기·수정, 확인 후 저장, 원문 보존, 날짜 미확인 허용.
- **홈·캘린더**: 주간·월간 달력, 카테고리 필터(사용자 추가·삭제·순서 이동), 검사결과 기록하기 버튼, 빈 날짜 스타터 카드, 최근 기록 5건 + 전체 기록 오버레이(전체/과별/미분류), 날짜 미확인 N건 시트.
- **건강카드 3단**: 기본 건강카드(복용약 `[루틴]`/`[간헐]`·알레르기·기록한 증상·부작용·가족력 + 과거 장기복용 약·영양제·예방접종) → 과별 건강카드 → 내 진료 기록(과별 N건 → 연도·월별 팝업).
- **계정·데이터**: 약관 동의 설정(필수 4·선택 2), 이메일 사전 중복 확인, 회원탈퇴(`delete_user`), 비밀번호 재설정, CSV 가져오기/내보내기(RFC 4180), 내 데이터 관리, 고객센터 문의 접수(`/api/support`), 비공개 사진 버킷 + 1시간 서명 URL.
- **정책·접근성**: 의료 면책·AI 참고용 고지, 첫 녹음 1회 마이크 안내, `--app-max-w` 반응형 앱 셸(600px 미만 100% / 이상 640px), `viewport-fit=cover`+safe-area, Android 뒤로가기 스택(`history.pushState`/`popstate`).

## 개발 확인

- 타입 검사: `npm run check`
- 테스트: `npm test` — 16개 체인(logic·healthcard·healthcard-ui·auth·ui·back·chat·mic·category·meds·p0·polish·consent·step2·uxbatch1·policy).
  - `tests/sqlDocs.cjs`는 `docs/supabase-*.sql`의 실행문을 정적으로 검증한다(실행문 자체는 수정하지 않는다).
- Android bundle export는 APK/AAB 빌드나 Play 심사 통과가 아니다.
- 상세 규칙·결정·작업 기록은 아래 문서를 본다.

## 문서

- `design.md`: 색·글자·레이아웃·컴포넌트·접근성 누적 기록(최신 절은 2026-12-23)
- `docs/design-system/HEALSTORY-DESIGN-SYSTEM.md`: **현재 프로덕션 코드 기준 디자인 시스템 마스터 문서** (`2e30e9c` 기준)
- `docs/dev/decisions.md`: 기술 결정 D1~D20(모델 체인·타임아웃·첨부·음성·가드·뒤로가기 스택·정책·SQL 상태·운영자)
- `docs/planning/prd.md`: 인터뷰 기반 제품 방향과 구현 범위
- `docs/release/release-rules.md`: 공식 출처와 출시 게이트
- `docs/release/privacy-and-release-actions.md`: 개인정보·신뢰·접근성 실행 계획(현재 구현 반영)
- `docs/release/user-test-checklist.md`: 사용자가 수행할 실제 기기 테스트
- `docs/dev/vertical-slices.md`: 버티컬 슬라이스 현황과 배포 기준(최신 상태)
- `docs/history/project-timeline.md`: 프로젝트 타임라인·현재 상태
- `docs/design-system/responsive-readability.md`: 반응형·가독성 기준

## 배포 흐름

로컬 개발 → GitHub 비공개 저장소(`Lena0222/healstory`) → Vercel `main` 자동 배포(웹/PWA) → Android 래핑·내부 테스트 → Google Play 출시.
실제 건강 기록·사진·키·백업 파일을 커밋하지 않는다. `docs/supabase-seed-test-account.sql`은 로컬 테스트 계정 더미 시드로 git에 올리지 않는다.

## 남은 주요 제품 기능

유료(학습 제외) Gemini 전환과 약관 수정, Android 래핑·스토어 심사(Capacitor 등), 실제 기기 테스트(OAuth 왕복·마이크·TalkBack·글자 확대·키보드), 푸시 알림, 진료 준비 노트 자동 요약, 수치·검사 구조화 대시보드, 사진 비교, 비용 합산, 안전한 백업·복구.
