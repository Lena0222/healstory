# 힐스토리 기능 단위(버티컬 슬라이스) 현황 및 배포 기준

최종 업데이트: 2026-12-23 (`projects/healstory` HEAD `2e30e9c`)
현재 구현 기준: `docs/design-system/HEALSTORY-DESIGN-SYSTEM.md` · 기술 결정 `docs/dev/decisions.md`(D1~D20) · 타임라인 `docs/history/project-timeline.md`

## 1. 배포 단위 기준

- **빠른 수정 (Hotfix / UI 미세 조정)**: 단일 파일 또는 기존 동작 버그 수정 → `main` 직접 커밋·배포
- **기능 단위 (Feature Slice)**: 새 화면, 외부 API/DB 스키마 연동, 인증·보안·데이터 흐름 변경 등 → `feat/{기능명}` 브랜치 & PR 생성 → Vercel Preview 확인 후 `main` 머지
- 배포: `main` 푸시 → Vercel 자동 배포 → `https://health-record-app-three.vercel.app`

---

## 2. 완료된 기능 슬라이스 (2026-12-10 ~ 2026-12-12)

| 슬라이스 | 주요 내용 | 상태 | 기준 커밋 |
| --- | --- | --- | --- |
| **인증·DB 서울 이관** | Supabase 서울 리전(`ap-northeast-2`) 이전, Google OAuth·회원탈퇴(`delete_user`) 연동, Vercel-GitHub 자동 배포 연결 | 완료 | `484d313` |
| **AI 모델 안정화 & 날짜 기준** | `gemini-3.8-flash` 적용 + 트래픽 폭주(503/429) 시 `2.5-flash`·`3-flash-preview` 자동 fallback, KST 오늘 날짜 기준 주입 | 완료 (모델 체인은 12-21 4종 체인으로 갱신 — D3) | `8edd300`, `1cc75cd`, `475ca26` |
| **건강카드 실제 데이터 연동** | 더미 데이터 제거, `health_cards`·`records` 실제 데이터 표시, 연도 포함 날짜 표시, 입력창 리마운트 버그 수정 | 완료 | `9657e51`, `a7528f6`, `1cc75cd` |
| **홈·캘린더 연동 개선** | 캘린더 날짜 클릭 상세 팝업, 날짜 미확인/타월 포함 `전체 기록` 목록, 홈 주간 달력 선택 표시·주간 이동·다중 카드 | 완료 (전체 기록은 12-23 `AllRecordsOverlay`로 개편) | `e43b09b`, `f83d30d` |
| **비로그인(게스트) 로그인 동선** | 마이페이지 로그인/회원가입 버튼(`deviceMode` 상태 연동), 채팅·건강카드 하단 최초 1회 닫기 안내 배너 | 완료 | `ef21415`, `33b10f2` |
| **약관·개인정보처리방침** | 개인정보처리방침(민감정보·국외 이전 포함)·이용약관(의료행위 아님)·오픈소스 라이선스 작성 및 마이페이지·가입 화면 연결 | 완료 (12-16 필수 4·선택 2, 12-20 운영자·문구 확정, 12-23 `/privacy.html`) | `49ce55b`, `b0e2c94` |
| **기록 요약·일괄 등록·첨부 확장** | 채팅 내 저장 기록 요약(`summary`), 긴 텍스트 다건 추출(`batch`), CSV 가져오기/내보내기, PDF·JPG·JPEG·PNG(5MB) 첨부 | 완료 (CSV는 12-21 RFC 4180, 첨부는 12-20 OCR·3개/PDF 3MB로 갱신) | `9a07826` |

---

## 3. 2026-12-13 ~ 2026-12-23 완료 슬라이스 (이전 “다음 예정” 포함)

| 슬라이스 / 기능 | 주요 내용 | 상태 | 기준 커밋·문서 |
| --- | --- | --- | --- |
| **비로그인 E2E 1·2차 + P0/P1 수정** | 게스트 복귀 동선, 건강카드 기기 저장, 비용·날짜 방어, 삭제 확인, AI 호출 서버 통합(번들 키 제거) | 완료 | `51ac307`·`38a92ed`·`ab78c04`·`4d86f29`·`e9fd1f2`·`f82816f` (`decisions.md` D4) |
| **약관 필수/선택 + 가입 플로우 통일** | 필수 4·선택 2, `profiles`·아이디 찾기·RPC, 이메일 OTP·구글 추가 가입 | 완료 | `0d276e5`·`aea3a71` |
| **가족력·알레르기 유형** | `familyHistory`, 알레르기 유형 칩(`[급성]`·`[지연성]`·`[피부]`·`[약물·음식]`), AI 온보딩 2단계 유도 | 완료 | `8673bca`·`382cc98` |
| **OAuth/세션 복원** | `authInit.ts`(`hasOAuthCallbackParams`·`planAuthInit`·`resolveSessionRestore`·`canSwitchToDeviceMode`), `isCloud = !!session && !deviceMode` | 완료 | `9ccf173` |
| **힌트·캘린더 필터·상단바·미트볼** | FAB 첫 방문 힌트, `CategoryFilter` 48/32, 채팅 첫 기록 힌트 닫기, `hideAction`, 기록 상세 미트볼 메뉴 | 완료 | `8738fe6`·`51bd8e1`·`854a5ce`·`8dbb61c` |
| **카테고리 관리·복용약 루틴/간헐** | 카테고리 삭제·포인터 드래그·localStorage 저장, `new_medications:[{name,frequency}]`, `[루틴]`/`[간헐]` 배지 | 완료 | `f627311`·`61c3c37` |
| **검사 종류 되묻기·검사결과 기록 버튼** | `EXAM_KIND_QUESTION`, 홈 `검사결과 기록하기`, 스타터 칩 문구, 예정 기록 업데이트 | 완료 | `466e613` |
| **비밀번호 눈 토글·가입 입력칸 레이아웃** | `FloatInput` 눈 버튼 7곳, `flexShrink:0`·`minHeight:56`, 아이디 중복 확인 fallback | 완료 | `6668518`·`c406486`·`c125526`·`b50c432` |
| **음성 입력(STT)** (`feat/voice-stt-groq` 대체) | Groq Whisper 대신 Gemini 무료 모델 `/api/transcribe` + MediaRecorder, 무음 환각 방어 | 완료 (D9) | `d0e9854`·`8addd25`·`30e14de` |
| **음성·채팅·건강카드 UI 9건·온보딩 dvh** | `data-composer-actions` gap 8, `AI 없이 직접 입력하기` 칩 이동, `--color-success` 배지, 기본 건강 정보 저장, 과별 기록 그룹, `--app-vh` | 완료 | `8addd25` |
| **건강카드 3단 구조** | 기본 확장 3항목·과별 건강카드·내 진료 기록(과별 N건 → 연도·월별 팝업) | 완료 (D8 연계·`docs/supabase-health-cards-v2.sql`) | `62efc47`·`9c30736` |
| **채팅 사진·PDF AI 분석(OCR)** (`feat/ocr-pdf-image-extract`) | Gemini `inline_data` 판독, 1280px JPEG 0.82, PDF 3MB·최대 3개·MIME 6종, 비공개 버킷·서명 URL | 완료 (D8) | `6b801e8`·`6bf3ebf`·`afec7db` |
| **P0 8건·AI API 보안** | 약관 공백, AI 동의 강제, 직접 입력 모달, 회원탈퇴, 비밀번호 재설정, 게스트 이관, 고객센터 문의, `apiGuard`·비공개 사진 | 완료 (D14·D17·D19) | `afec7db` |
| **이메일 사전 중복 차단** | `check_email_available(p_email)` RPC + `identities:[]` fallback | 코드 완료 / RPC 실행 확인 필요 | `1c22f66`·`31d0abb` (D18·D19) |
| **Gemini 타임아웃 수정·속도 최적화** | Flash Lite 1순위, 모델별 `AbortSignal.timeout`, `thinkingBudget:0` | 완료 (D3) | `bd6a63d`·`e68be9d`·`58e9f5a` |
| **MY 약관 동의 설정** | 필수 동의 현황·선택 동의(`ai_transfer_agreed`·`marketing_agreed`) 토글 | 완료 | `60edcd0` |
| **로고·OG·랜딩** | 카톡 OG 제목·1200×630 구르미 썸네일, 독립 랜딩 `dist/landing.html` | 완료 | `2e98905`·`cd9e894` |
| **AI 말풍선 마크다운** | `AiMessageBody` 안전 렌더러 | 완료 | `b22bae9` |
| **AI 속도·세션 유지·방법 A 초안** | 4모델 체인·12/25/25/53초, `healstory.chat_session.<id|guest>`, `pending_chat_drafts` | 완료 (D13·D3) | `30e14de`·`80ddcc0` (SQL 실행 완료 보고 12-21) |
| **STEP 2 사용성·아이폰 PWA** | 온보딩 카피·저장 선택 통합, 인라인 AI 동의, 카테고리 4종·CSV·날짜 미확인, manifest·아이콘·PWA 안내 | 완료 (D18) | `58ad891` |
| **반응형 `--app-max-w`·Android 뒤로가기 스택** | 600px 미만 100% / 이상 640px, `viewport-fit=cover`+safe-area, `history.pushState`/`popstate` | 완료 (D15) | `af7f3d1` |
| **UX 1차 개선** | 빈 날짜 스타터 카드, 캘린더 최근 5건 + 전체 기록 오버레이, 홈 직접 입력 제거, 채팅 `처음 질문으로` | 완료 (D16) | `62dd682` |
| **Google Play Health 정책 대응** | 의료 면책·AI 참고용·첨부 고지, `기록한 증상·부작용` 라벨, 1회 마이크 안내 모달, 공개 `/privacy.html` | 완료 (D17) | `2e30e9c` |

---

## 4. 남은 작업 — 다음 슬라이스 / 출시 전

1. **SQL 실행 상태 확인 (지현)**: 프로덕션 Supabase(`fozwnyxvmjaimdkydwzv`) SQL Editor에서 `docs/supabase-profiles.sql`·`docs/supabase-check-email.sql`·`docs/supabase-health-cards-v2.sql` 실행 여부 확인(미실행 시 각각 fallback 동작). `delete-user`·`support-inquiries`·`storage-photos`(12-20), `pending-drafts`(12-21)는 사용자 실행 완료 보고.
2. **Vercel 환경변수**: `SMTP_USER`·`SMTP_PASS`(Gmail 앱 비밀번호) 설정 시 문의 알림 메일 발송, 과거 노출된 `GEMINI_API_KEY` 교체.
3. **유료(학습 제외) Gemini 전환 + 약관 문구 수정** → 스토어 정식 출시 전.
4. **Android 래핑·Google Play 출시**: Capacitor 등 웹앱 래핑, 개인 개발자 계정 12명·14일 연속 비공개 테스트, Health apps declaration·Data safety, `docs/release/release-rules.md` 게이트.
5. **실기기 테스트**: 실제 OAuth 왕복, 실제 마이크 녹음, iPhone Safari 홈 화면 추가·standalone, TalkBack·글자 100/150/200%·키보드·회전 (`docs/release/user-test-checklist.md`).
6. **후속 기능**: 진료 준비 자동 요약, 검사 수치·복용약 구조화 대시보드, 사진 비교, 비용 합산, 푸시 알림, 안전한 백업·복구.

> 참고: `docs/dev/slices.md`(2026-12-09 작성, S1~S10 체크박스가 S1~S2만 `[x]`)는 최초 설계 정의서이며, 실제 진행 현황은 이 문서가 기준이다. `docs/archive/` 이동은 Step 2에서 진행 예정.
