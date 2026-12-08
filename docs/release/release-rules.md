# Android 제작·Google Play 출시 규칙

기준일: 2026-10-02. 상태: 개발 기준 / 출시 승인 아님.
사용자 결정: 실제 개인 건강 기록 서비스로 제작. 첫 단계는 계정·클라우드 없이 기기 내 저장. 사용자 직접 기기 테스트. AI 공급자는 미정.

## 1. 공식 근거와 적용 범위

- [Material 3](https://developer.android.com/develop/ui/compose/designsystems/material3): 색·타입·모양을 역할 기반 토큰으로 구성한다. Expressive의 장식이나 모션을 모두 적용할 의무는 없다.
- [Android 접근성](https://developer.android.com/design/ui/mobile/guides/foundations/accessibility): 터치 영역 최소 48dp, 글자/배경 4.5:1, 비문자 UI 3:1 대비를 검증한다. 글자 확대와 TalkBack를 지원한다.
- [색상](https://developer.android.com/design/ui/mobile/guides/styles/color): 같은 역할은 같은 색을 쓰며 밝은/어두운 테마를 제공한다. 의미를 색에만 맡기지 않는다.
- [레이아웃·탐색](https://developer.android.com/design/ui/mobile/guides/layout-and-content/layout-and-nav-patterns): 휴대폰의 하단 탐색과 큰 화면의 탐색 구조를 구분한다.
- [앱 품질](https://developer.android.com/docs/quality-guidelines/core-app-quality): 뒤로가기, 상태 복원, 시스템 영역, 기기 크기, 접근성을 실제 Android 앱으로 확인한다.
- [대상 API](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en-EN): 기준일 현재 일반 휴대폰 신규 앱은 target API 36 이상을 요구한다. 지원 최소 OS와 혼동하지 않는다.
- [16KB 메모리 페이지](https://developer.android.com/guide/practices/page-sizes): 네이티브 라이브러리와 결과 APK/AAB의 호환성을 확인한다. 기준일 문서는 2027-02-01 업데이트 차단 일정을 설명한다. 이를 신규 앱의 모든 예외에 대한 보증으로 사용하지 않는다.
- [정책 시행 일정](https://support.google.com/googleplay/android-developer/table/12921780?hl=en): 제출 직전에 계정 콘솔 안내와 함께 재확인한다.

## 2. 건강 앱·개인정보 필수 검토

[건강 앱 신고](https://support.google.com/googleplay/android-developer/answer/14738291?hl=en)와 [개발자 정책](https://support.google.com/googleplay/android-developer/answer/18258653?hl=en)을 기준으로 다음 항목을 출시 전에 완료한다.

- 실제 출시 기능에 맞는 건강 기능 신고. 기록 앱이라는 이름만으로 적용 대상에서 제외하지 않는다.
- 데이터 접근·수집·이용·전송·보관·삭제를 설명하는 개인정보처리방침을 공개 웹 URL과 앱 내에서 제공.
- Data safety 신고와 실제 앱·SDK의 데이터 처리를 일치시킨다. 로컬 저장이라는 이유로 자동으로 신고가 불필요하다고 보지 않는다.
- 의료기기가 아닌 건강 앱에 필요한 역할 안내와 전문가 상담 안내를 스토어 설명 및 적절한 앱 위치에 포함.
- 이후 앱 내 계정 생성 도입 시 앱 안과 외부 웹에서 계정 삭제 요청을 제공. 단순 비활성화로 대체하지 않는다.
- 원격 AI 도입 전 전송 내용·제공자·보관 방식·동의를 결정. 최초 동의 없이 실제 건강 기록을 보내지 않는다.

## 3. 계정·등록·배포

- [개발자 계정 유형](https://support.google.com/googleplay/android-developer/answer/13634885?hl=en): 의료 앱 등의 조직 계정 요건과 우리 서비스 해당 여부를 확인한다. 개인 프로젝트라는 이유만으로 개인 계정에 적합하다고 판단하지 않는다.
- [개인 계정 테스트](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en-en): 2023-11-13 이후 생성 개인 계정에 적용되는 12명·14일 연속 비공개 테스트와 프로덕션 접근 신청 요건. 조직 계정에도 동일하다고 일반화하지 않는다.
- 앱 이름, 고유 패키지 이름, 소유 개발자 계정, 서명, AAB, 스토어 스크린샷·설명, 콘텐츠 등급, 심사 접근 정보를 출시 전에 확정한다.
- 계정 로그인·유료 서비스 가입·공개 배포는 현재 작업 범위에 포함하지 않는다.

## 4. 구현 규칙

### 저장
- 네이티브 앱: SQLCipher를 활성화한 SQLite에 기록·초안·사진을 보관하고 키는 SecureStore에 저장한다. SQLCipher가 없는 실행 환경에서는 평문으로 조용히 대체하지 않고 안내한다.
- 키가 없어졌는데 DB가 남은 경우 자동 새 키로 덮어쓰지 않는다. 데이터 접근 오류를 안내한다.
- 저장 성공 후에만 완료 표시. 실패하면 입력과 첨부를 보존한다.
- Web: 별도 미리보기 저장소. 기기 앱의 암호화 저장과 동일하다고 표시하지 않는다.
- 앱 삭제 시 기기 데이터가 사라질 수 있음을 안내. 클라우드 백업·기기 간 동기화는 현재 제공하지 않는다.

### 기록 정확성
- 원문 보존. 이름·약·용량·단위·진단을 추정하지 않는다.
- 날짜 미확인 허용. 예정과 실제, 사용자 추정과 전달받은 진단, 미기록과 없음 구분.
- 추정 분류는 사용자가 수정 가능. 약 불편 경험을 특정 약 알레르기로 자동 변환하지 않는다.
- 취소·뒤로가기와 삭제를 구분. 삭제는 확인을 거친다.

### 권한
- [사진 선택 정책](https://support.google.com/googleplay/android-developer/answer/14115180?hl=en-CA): 시스템 선택기로 고른 사진만 가져온다. 갤러리 전체 권한을 요청하지 않는다.
- 현재 음성 미구현: 마이크 권한도 요청하지 않는다.
- 알림은 기본 꺼짐. 실제 구현 전 시스템 알림을 켤 수 있는 것처럼 표시하지 않는다. 추후 알림은 잠금 화면에서 병명·증상을 기본 숨김.

## 5. 출시 게이트

2026-11-05 추가: `privacy-and-release-actions.md`의 **출시 직전** 항목을 이 게이트와 함께 수행한다. 공개 방침/약관·실제 운영자/문의처, 최소 수집·민감정보 동의 검토, SDK와 Data safety 일치, 삭제 기능, 라이선스 고지, 접근성과 근거 없는 홍보 문구 검수를 포함한다. 기능 확장 시에는 같은 문서의 조건부 선행 작업을 먼저 확인한다.

아래 항목을 통과하기 전 출시 준비 완료라고 표시하지 않는다.
- [ ] 사용자 기기 테스트: user-test-checklist.md
- [ ] Android 설치 가능한 빌드 및 AAB 생성
- [ ] API 36과 16KB 네이티브 라이브러리 검사
- [ ] SQLCipher 적용 확인과 실제 저장·복구·삭제 확인
- [ ] 사진 파일 보존과 삭제, 앱 중단 후 초안 복구
- [ ] 계정 유형·건강 앱 분류 확정
- [ ] 개인정보처리방침·Data safety·건강 기능 신고
- [ ] 실제 적용 대상에 따른 비공개 테스트·개발자 검증
- [ ] Google Play 제출일 기준 정책 재확인
