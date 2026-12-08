# 힐스토리 — 로컬 개발 버전

Android 개인 건강 기록 앱. 실제 AI·클라우드는 연결하지 않았다. 서비스명은 힐스토리(Healstory)로 확정했다. Android 패키지 `com.onrecord.app.dev`는 개발용 임시값이다.

## 실행

- 의존성 설치: `npm ci`
- 브라우저 미리보기: `npm run web` → http://localhost:8082
- Android: Android Studio/SDK와 연결 기기 준비 후 `npm run android`
- SQLCipher 네이티브 모듈이 필요하므로 Expo Go에서는 저장소를 열지 않는다.
- 브라우저 기록과 Android 기록은 별도이며 자동 동기화하지 않는다. 브라우저는 암호화되지 않은 localStorage를 사용하는 UI 미리보기다. 예시 데이터로 확인한다.

## 현재 기능

캘린더·날짜 이동·3개월 예정 일정, 자유 입력과 로컬 규칙 정리, 확인 후 저장, 분류/검색, 원문 보존, 사진 첨부, Android 초안 이어쓰기, 기록 수정/삭제, 여성 건강 모아보기, 관련 기록을 선택하는 진료 준비 노트.

Android 저장은 SQLCipher SQLite와 SecureStore 키를 사용하도록 구성했다. 실행 시 cipher_version을 확인하며 미지원 환경에서 평문으로 대체하지 않는다. 실제 기기 암호화·복구 검증은 남아 있다. 앱 삭제/기기 변경 시 복구할 클라우드 백업은 없다.

## 개발 확인

`npm run check`, `npm run test:logic`, `npm run build:web`, `npm run export:android`.
Android bundle export는 APK/AAB 빌드나 Play 심사 통과가 아니다.

## 문서

- design.md: 색·글자·레이아웃·컴포넌트·접근성
- docs/product-plan.md: 인터뷰 기반 제품 방향과 현재 구현 범위
- docs/release-rules.md: 공식 출처와 출시 게이트
- docs/user-test-checklist.md: 사용자가 수행할 실제 기기 테스트
- docs/implementation-status.md: 자동 확인 결과와 남은 작업

## 권장 배포 흐름

로컬 개발 → GitHub 비공개 저장소에 코드/문서 보관 → Android 내부 테스트 → Google Play 출시.
GitHub는 코드 관리 역할이다. 웹 미리보기 공개 호스팅과 Android 스토어 배포는 별도다. GitHub 저장소는 아직 연결하지 않았다. 실제 건강 기록·사진·키·백업 파일을 커밋하지 않는다.

## 남은 주요 제품 기능

AI 대화와 다중 과거 기록 정리, 질환별 연결/타임라인, 복용약과 검사 수치 구조화, 여성 건강 전용 상세 필드, 사진 비교, 비용 합산, 음성/OCR, 알림, 안전한 백업·복구. 현재 진료 노트는 사용자가 고른 상세 기록을 모으며 자동 임상 요약은 제공하지 않는다.
