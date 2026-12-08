# 기능 명세서 — 인덱스

작성일: 2026-12-07  
기준: v1 MVP / 화면 기획 `screen-plan.md` 기반

---

## 파일 목록

| 파일 | 범위 | 화면 수 |
|---|---|---|
| [spec-auth.md](specs/spec-auth.md) | 1단계 앱 진입·인증 + 2단계 첫 사용 | 11 |
| [spec-calendar.md](specs/spec-calendar.md) | GNB 1 — 캘린더 | 2 |
| [spec-record.md](specs/spec-record.md) | GNB 2 — 기록하기 | 2 |
| [spec-healthcard.md](specs/spec-healthcard.md) | GNB 3 — 건강카드 | 4 |
| [spec-mypage.md](specs/spec-mypage.md) | GNB 4 — 마이페이지 | 6 |
| [spec-common.md](specs/spec-common.md) | 공통 — 파일 업로드 · 로딩 · 오류 · 빈 상태 · 권한 · 토스트 | — |

---

## 화면 번호 체계

| 번호 | 범위 |
|---|---|
| 1-x | 앱 진입 · 인증 |
| 2-x | 첫 사용 (온보딩 분기) |
| 3-x | GNB 1 캘린더 |
| 4-x | GNB 2 기록하기 |
| 5-x | GNB 3 건강카드 |
| 6-x | GNB 4 마이페이지 |

---

## 공통 규칙 요약

- **비로그인 사용 가능:** 로컬 저장소 기반, 로그인 시 서버 동기화
- **날짜 없이 저장 가능:** 연도·계절 수준 허용, 미입력 시 "날짜 미상" 처리
- **불완전한 기록도 저장 가능:** AI 추출 항목이 빠져도 저장 허용
- **v1.5 보류:** 음성 입력 (말로 입력) — 현재 "준비 중" 표시
- **파일 허용 확장자:** jpg · jpeg · png · heic · pdf · csv (상세는 `spec-common.md`)
- **AI 오류 시:** 원문 항상 보존, 재시도 유도

---

## 연관 문서

- 화면 기획: `screen-plan.md`
- 앱 아키텍처 · 플로우: `app-architecture.md`
- 정보 구조 (IA): `ia.md`
- MVP 우선순위: `mvp-priority.md`
