# 힐스토리 기능 단위(버티컬 슬라이스) 현황 및 배포 기준

최종 업데이트: 2026-12-12

## 1. 배포 단위 기준

- **빠른 수정 (Hotfix / UI 미세 조정)**: 단일 파일 또는 기존 동작 버그 수정 → `main` 직접 커밋·배포
- **기능 단위 (Feature Slice)**: 새 화면, 외부 API/DB 스키마 연동, 인증·보안·데이터 흐름 변경 등 → `feat/{기능명}` 브랜치 & PR 생성 → Vercel Preview 확인 후 `main` 머지

---

## 2. 완료된 기능 슬라이스 (2026-12-10 ~ 2026-12-12)

| 슬라이스 | 주요 내용 | 상태 | 기준 커밋 |
| --- | --- | --- | --- |
| **인증·DB 서울 이관** | Supabase 서울 리전(`ap-northeast-2`) 이전, Google OAuth·회원탈퇴(`delete_user`) 연동, Vercel-GitHub 자동 배포 연결 | 완료 | `484d313` |
| **AI 모델 안정화 & 날짜 기준** | `gemini-3.8-flash` 적용 + 트래픽 폭주(503/429) 시 `2.5-flash`·`3-flash-preview` 자동 fallback, KST 오늘 날짜 기준 주입 | 완료 | `8edd300`, `1cc75cd`, `475ca26` |
| **건강카드 실제 데이터 연동** | 더미 데이터 제거, `health_cards`·`records` 실제 데이터 표시, 연도 포함 날짜 표시, 입력창 리마운트 버그 수정 | 완료 | `9657e51`, `a7528f6`, `1cc75cd` |
| **홈·캘린더 연동 개선** | 캘린더 날짜 클릭 상세 팝업, 날짜 미확인/타월 포함 `전체 기록` 목록, 홈 주간 달력 선택 표시·주간 이동·다중 카드 | 완료 | `e43b09b`, `f83d30d` |
| **비로그인(게스트) 로그인 동선** | 마이페이지 로그인/회원가입 버튼(`deviceMode` 상태 연동), 채팅·건강카드 하단 최초 1회 닫기 안내 배너 | 완료 | `ef21415`, `33b10f2` |
| **약관·개인정보처리방침** | 개인정보처리방침(민감정보·국외 이전 포함)·이용약관(의료행위 아님)·오픈소스 라이선스 작성 및 마이페이지·가입 화면 연결 | 완료 | `49ce55b`, `b0e2c94` |
| **기록 요약·일괄 등록·첨부 확장** | 채팅 내 저장 기록 요약(`summary`), 긴 텍스트 다건 추출(`batch`), CSV 가져오기/내보내기, PDF·JPG·JPEG·PNG(5MB) 첨부 | 완료 | `9a07826` |

---

## 3. 다음 예정 기능 슬라이스 (PR 단위 배포 대상)

1. **`feat/voice-stt-groq`**: 무료 한국어 음성 입력(Groq Whisper) Edge Function 연동 + 국외 이전 별도 동의
2. **`feat/device-to-cloud-migration`**: 마이페이지 `기기 기록 옮기기` (`localStorage` → 로그인 계정 DB 이관) 구현
3. **`feat/supabase-security-rls`**: Supabase Security Advisor 경고 SQL(`delete_user`, `rls_auto_enable` 권한/search_path) 적용 및 검증
4. **`feat/ocr-pdf-image-extract`**: 첨부한 진료비 영수증·검사결과 PDF/이미지에서 AI 자동 텍스트 추출
