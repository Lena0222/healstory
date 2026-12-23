# Healstory 개인정보·신뢰·접근성 실행 계획

작성·공식 자료 확인: 2026-11-05. 대상: Android / Google Play, 2026-12-23 (`2e30e9c`) 기준 **라이브 웹앱/PWA + Supabase 서울 리전 클라우드 + Google Gemini AI + 기기 저장 모드**.
상태: 실행 계획 문서. 아래 본문은 11-05 시점의 체크리스트이며, **현재 구현 반영 문구는 바로 아래 ‘2026-12-23 현재 구현 반영’과 맨 아래 기록 표를 본다.** 법률 검토 완료·출시 승인을 뜻하지 않는다.

## 2026-12-23 현재 구현 반영 (2e30e9c)

- **서비스 형태**: 모바일 우선 웹앱/PWA(Vercel `https://health-record-app-three.vercel.app`)이며 Android 래핑·Google Play 출시는 준비 단계다. 로그인은 선택이며 기기 저장 모드도 유지한다.
- **계정·클라우드(이미 구현)**: Supabase Auth(이메일+비밀번호·6자리 OTP·Google OAuth), DB·Storage 서울 리전 `ap-northeast-2`(프로덕션 프로젝트 `fozwnyxvmjaimdkydwzv`). `profiles`·`records`·`health_cards`·`support_inquiries`·`pending_chat_drafts` 테이블, `record-photos` **비공개** 버킷(본인 폴더 RLS, 1시간 `createSignedUrl`), 회원탈퇴 `delete_user()` RPC(security definer·`search_path=''`·authenticated 전용, 본인 데이터만 삭제).
- **AI(이미 구현 — 국외 이전)**: `Google LLC (미국) — Gemini API`를 Vercel 서버 라우트(`/api/chat`·`/api/health-card`·`/api/transcribe`)로 중계. 상시 동의(`AI 기록 정리·음성 입력 국외 이전 동의`, 미동의 시 채팅 인라인 동의 카드) 없이는 AI 호출을 하지 않고 직접 입력으로만 저장 가능. 무료 티어 단계라 입력 내용이 Google 모델 학습·품질 개선에 활용될 수 있음을 고지(스토어 정식 출시 시 학습 제외 유료 모델 전환 예정). AI 입력에는 사진·PDF·음성 포함.
- **운영자·문의처**: 운영자(개인정보 보호책임자) **김지현**, 문의 이메일 **jgim53722@gmail.com**, 약관 시행일 `2026년 12월 20일`. 고객센터 문의: `POST /api/support` → `support_inquiries` 저장 + `SMTP_USER`·`SMTP_PASS` 설정 시 `jgim53722@gmail.com` 알림 메일(미설정 시 저장만). 약관 문구는 `src/lib/policies.ts`, 공개 방침은 루트 `privacy.html` → `/privacy.html`.
- **Google Play Health 정책 대응(12-23)**: ① 건강카드 화면·기본 건강 정보·과별 카드 시트에 의료 면책 고지(`data-disclaimer="healthcard"`: “본인이 기록한 개인 메모이며 의학적 진단·치료를 대체하지 않아요. 의료 상담은 전문 의료진과 상의하세요.”) ② 채팅 상시 AI 참고용 고지(`data-disclaimer="chat"`: “AI 정리 결과는 참고용이며 오류가 있을 수 있어요. 진단·처방 판단은 의사와 상의하세요.”) ③ 사진·PDF 첨부 시 민감정보 가림 안내(`data-disclaimer="attachment"`) ④ 첫 녹음 전 1회 마이크 사용 안내 모달(`healstory.mic_notice_seen`, “변환된 텍스트 외의 음성은 따로 저장하지 않아요.”) ⑤ UI 라벨 `진단·부작용` → **`기록한 증상·부작용`**(데이터 필드 `conditions` 유지) ⑥ 로그인 없는 공개 개인정보처리방침 `/privacy.html`(정적, 스크립트 없음) 및 앱 내 새 창 링크(`data-privacy-page-link`). 회귀 테스트 `tests/policyComplianceUi.cjs`.
- **데이터 접근 제한·AI 안전장치**: `src/lib/apiGuard.cjs` — 잘못된 토큰 401, 로그인 사용자 AI 동의 false 403, IP/유저 분당 20회 rate limit 429(`Retry-After`), 입력 크기·첨부 초과 413. 첨부 허용 MIME 6종(`image/jpeg`·`image/png`·`image/webp`·`image/heic`·`image/heif`·`application/pdf`), 최대 3개, PDF 3MB, 서버 총 base64 4.5MB. 서버 로그에는 오류 원문만, 응답은 안전한 일반 메시지.
- **권한·기기 저장**: 웹은 마이크 권한(첫 녹음 시 안내 후 브라우저 권한 요청), 사진은 시스템 파일 선택기로 고른 파일만 사용. 기기 저장 모드는 localStorage(평문)이며 암호화됐다고 주장하지 않는다. Android 네이티브 SQLCipher·확인 완료 여부는 기기 테스트로 남아 있다.
- **SQL 실행 상태**(`docs/dev/decisions.md` D19 표): `delete-user`·`support-inquiries`·`storage-photos`(12-20 사용자 실행 완료 보고), `pending-drafts`(12-21 사용자 실행 완료 보고), `health-cards-v2`·`profiles`·`check-email` — 실행 확인 없음(미실행 시 앱은 fallback으로 동작; 프로덕션 `profiles`·`check_email_available`은 12-16·19·20 404 확인). **실행 여부는 사용자 확인 필요.**
- **SQL을 수정하지 않는다**: `tests/sqlDocs.cjs`가 7개 SQL 실행문을 정적으로 검증한다. `docs/supabase-seed-test-account.sql`은 로컬 테스트 계정(`healstory1221@naver.com`) 더미 시드로 git에 올리지 않는다.

---

2026-11-06 업데이트(기록): 선택적 로그인·이메일 계정·클라우드 저장·기기 기록 이전은 Figma 설계만 추가됐다. (이후 2026-12-08~23에 실제 구현됨 — 위 2026-12-23 절 참조.) 화면 명세는 `docs/design-system/account-onboarding-flow-spec.md`.

> 2026-11-05 아래 본문은 그 시점의 실행 계획이다. “기기 내 저장 우선”·“미연결 AI”·“Figma 설계만” 같은 표현은 11-05 당시 상태를 뜻하며, 현재 상태는 위 2026-12-23 절과 `docs/dev/decisions.md`·`docs/design-system/HEALSTORY-DESIGN-SYSTEM.md`를 따른다.

현재 필요하거나 도입 조건이 명확한 작업만 관리한다. 수행 시 날짜와 근거를 남긴다. 달력상의 출시일은 미정이므로 단계별 완료 조건으로 관리한다.

## 1. 지금 — 화면 설계·MVP 범위 확정

- [ ] 개인정보 최소화: 실명·전화번호·이메일·생년월일·성별을 필요 목적 없이 필수 수집하지 않는다. 프로필 최초안은 개인정보 입력 양식 없이 제공한다.
- [ ] 계정 화면의 이메일 수집 목적·인증·보관·삭제, 클라우드 사업자·저장 지역·위탁, 건강 기록 처리 목적·동의 근거를 실제 구조와 함께 확정한다. 계정 설계 화면은 로컬 전용 앱의 현재 제공 범위를 바꾸지 않는다.
- [ ] 데이터 흐름 목록: 기록 원문·정리본·사진·초안·진료 메모·문의 정보별 처리 목적, 저장 위치, 보관·삭제, 외부 전송 여부를 기록한다.
- [ ] 개인정보처리방침·이용약관의 앱 내 진입점과 공개 문서 제공 경로를 설계한다. 실제 운영자·처리 구조 확정 전 임의의 최종 약관이나 연락처를 만들지 않는다.
- [ ] 건강정보 민감정보 처리의 법적 근거·동의 필요 범위를 실제 로컬 처리 구조에 맞춰 확인한다. 방침 열람과 처리 동의를 구분한다. 선택 동의는 기본 해제, 거절에 불이익이 없게 설계한다.
- [ ] 대상 연령·배포 국가를 결정한다. 성인 중심 기획만으로 아동 관련 검토가 완료됐다고 보지 않는다.
- [ ] 내 데이터 관리: 기록별 삭제와 전체 삭제를 구분하고, 전체 삭제 대상·복구 불가·취소·실패·중복 실행 방지를 설계한다. 원문·정리본·첨부·초안·진료 메모를 포함한다.
- [ ] 원하지 않는 선택 유도 금지: 거절·건너뛰기·취소를 숨기지 않고 추가 질문을 강제하지 않는다. 삭제를 불필요하게 어렵게 만들지 않는다.
- [ ] 정확한 문구: 미연결 AI, 미검증 암호화·효과·진단·보안 보장을 주장하지 않는다. 가상 예시와 실제 후기를 구분하고 후기를 조작하지 않는다.
- [ ] 접근성 설계: 본문16sp·보조14sp, 터치48dp, 글자 확대 유지, 색+제목, 의미 있는 이미지·아이콘의 접근성 이름, 장식 제외, 포커스 순서를 정의한다.
- [ ] SDK·이미지·아이콘·글꼴·오픈소스 목록을 만들고 출처·버전·라이선스·앱 포함/재배포/수정·표시 의무를 확인한다.

## 2. 앱 구현 중 — 기능 및 증거 확보

- [ ] 실제 SDK와 전이 의존성의 권한·외부 통신·자동 수집·로그·오류 보고를 점검한다. 의료 기록·사진이 로그나 분석 서비스에 들어가지 않게 한다.
- [ ] 개인정보처리방침·이용약관을 실제 기능과 일치하게 작성한다. 데이터 처리·보관·삭제·문의 및 기기 변경/앱 삭제 시 유실 가능성을 명확히 안내한다.
- [ ] 전체 삭제 UI와 저장소 삭제를 연결한다. 사진·초안·메모·캐시·잔여 파일의 삭제 범위와 실패 시 상태를 자동 검사한다. `storage.clear()` 함수 존재만으로 완료 처리하지 않는다.
- [ ] SQLCipher 적용, 키 관리, 백업 설정, 저장·복구·삭제를 확인한다. 검증 전 암호화 완료라고 표시하지 않는다.
- [ ] 운영자·개발자 정보와 실제 지원 연락처를 확정한다. 사업 형태와 유료 판매 여부에 따라 필요한 사업자 표시 항목을 확인한다.
- [ ] TalkBack 접근성 이름, 외장 키보드·스위치 접근·포커스 이동, 큰 글씨와 작은 화면을 지원한다. 일반 본문 대비4.5:1, 의미 있는 비문자 UI3:1을 검사한다.
- [ ] 권한 거부·저장/삭제 실패·초안 복원·오프라인·긴 내용 자동 검사를 준비한다. 실제 기기 사용자 검수와 자동 검사 결과를 분리한다.

## 3. 출시 직전 — 제출을 막는 확인 단계

- [ ] 제출일 기준 Google Play 정책·적용 법령을 재확인하고 날짜·공식 출처·판단을 기록한다.
- [ ] 실제 출시 빌드의 데이터·SDK·권한을 다시 조사하고 개인정보처리방침 및 Data safety 신고와 대조한다.
- [ ] 개인정보처리방침을 접근 가능한 공개 웹 URL과 앱 안에서 제공한다. 이용약관·문의처·운영자 정보의 실제 링크와 표시를 확인한다.
- [ ] Health apps declaration, 데이터 안전 신고, 대상 연령·콘텐츠 등급·계정 유형·사업자 표시를 실제 제공 범위에 맞게 완료한다.
- [ ] 스토어 설명·앱 문구·스크린샷의 AI/보안/의료 효과 주장과 예시·후기 표현을 검수한다.
- [ ] 전체/개별 삭제, 사진·초안 복구, 키보드·TalkBack·200% 글자 확대·320/360/390/412dp 사용자 기기 검수 결과를 확보한다.
- [ ] 이미지·글꼴·아이콘·오픈소스의 상업적 이용 및 배포 조건과 필요한 고지문이 최종 빌드에 반영됐는지 확인한다.
- [ ] APK/AAB·서명·대상 API·네이티브 라이브러리 호환성 및 필요한 테스트 절차를 통과한다. 세부 게이트는 `release-rules.md`를 따른다.

## 4. 기능 도입 시 — 구현 전에 다시 열 작업

| 도입 조건 | 선행 작업 |
| --- | --- |
| 계정 생성 | 앱 안과 외부 웹의 계정 삭제 요청 경로, 연결 데이터 삭제·보관 예외 안내, 인증·탈퇴 설계 |
| 원격 AI·클라우드·외부 분석 | 처리자·전송 항목·보관·학습 이용·국외 이전·위탁 확인, 필요 동의와 철회, 방침·Data safety 갱신. 계정 인증과 건강정보 저장 동의를 분리하고, 명시 선택 없는 기존 기록 이전 금지. 사전 승인 없이 건강정보 전송 금지 |
| 유료 앱·인앱결제·구독 | 가격·자동 갱신·해지·환불 안내와 처리 경로, 결제·사업자 표시 및 Play 결제 정책 검토 |
| 광고 이메일 | 광고 수신 동의·전송자 표시·쉬운 수신거부와 철회 처리. 필수 안내·문의 답변과 구분 |
| 만14세 미만 정보의 동의 기반 처리 | 법정대리인 동의 및 확인, 연령에 맞는 안내, 최소 수집·삭제 절차. 연령 확인 방식도 과잉 수집 없이 설계 |
| 웹사이트·WebView의 비필수 저장/추적 기술 | 사용 기술·목적·지역별 규정 검토 후 필요한 고지·동의·거절·철회 제공. 네이티브 앱이라는 이유만으로 추적 동의 검토를 생략하지 않음 |

## 공식 근거

아래는 2026-11-05 확인한 출처다. 적용 범위와 제출 시점의 최신 내용은 재확인한다.

- [Google Play 사용자 데이터·방침·SDK 책임](https://support.google.com/googleplay/android-developer/answer/10144311)
- [Google Play 계정 삭제](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en-EN)
- [Google Play 건강 앱 신고](https://support.google.com/googleplay/android-developer/answer/14738291)
- [Google Play 개발자 정보](https://support.google.com/googleplay/android-developer/answer/13634081?hl=en)
- [개인정보 보호법 제23조 — 민감정보](https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1029335401)
- [개인정보 포털 — 법정대리인의 역할](https://www.privacy.go.kr/front/contents/cntntsView.do?contsNo=75)
- [KISA 불법스팸대응센터](https://spam.kisa.or.kr/spam/main.do)
- [Android 접근성](https://developer.android.com/guide/topics/ui/accessibility/apps)
- [ICO 저장·접근 기술 — 영국 제공 시 참고](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/what-are-storage-and-access-technologies/)

## 기록

| 날짜 | 작업 | 상태 |
| --- | --- | --- |
| 2026-11-05 | 적용 항목 선별 및 지금/구현 중/출시 직전/기능 도입 시 단계 등록 | 계획 기록 완료, 실제 이행 미완료 |
| 2026-11-06 | 계정·클라우드 화면 설계와 실제 기능 선행 조건 구분 | Figma/명세만 완료, 인증·클라우드·법률 검토 미완료 |
| 2026-12-16 | 약관 필수 4·선택 2, 이메일·구글 가입 플로우, `profiles` SQL | 구현·배포 완료 (`profiles` SQL 실행 확인 필요) |
| 2026-12-20 | P0 8건: 운영자 김지현·jgim53722@gmail.com 문의 이메일·무료 Gemini 학습 고지·AI 동의 강제·직접 입력·회원탈퇴·비밀번호 재설정·게스트 이관·고객센터(`/api/support`)·`apiGuard`·비공개 사진 버킷 | 구현·배포 완료. SQL 3개 사용자 실행 완료 보고(12-20), `SMTP_USER`/`SMTP_PASS` 설정 여부 미확인 |
| 2026-12-21 | 채팅 인라인 AI 동의, 이메일 사전 중복 차단, 방법 A `pending_chat_drafts` | 구현·배포 완료. `pending-drafts` SQL 사용자 실행 완료 보고(12-21). `check-email` 실행 확인 필요 |
| 2026-12-23 | Google Play Health 정책 대응: 의료 면책·AI 참고용·첨부 고지, `기록한 증상·부작용` 라벨, 1회 마이크 안내, 공개 `/privacy.html` | 구현·배포 완료(`2e30e9c`), `tests/policyComplianceUi.cjs` 통과 |
| 남은 확인 | 실제 기기(Safari PWA·Android)·OAuth 왕복·마이크·TalkBack·200% 확대, 유료 Gemini 전환·약관 수정, Data safety·Health apps declaration, 12명·14일 비공개 테스트 | 사용자·출시 단계 |
