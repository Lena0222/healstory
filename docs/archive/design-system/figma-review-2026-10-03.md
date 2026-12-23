# 힐스토리 Figma 현황 점검 — 2026-10-03

대상: https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System
범위: Claude Code 작업 이후 읽기 전용 현황 확인. Figma 노드는 변경하지 않았다. 기존 로컬 토큰 초안은 현재 Figma와 연결된 것으로 취급하지 않는다.

## 확인된 구성

7개 페이지: Cover / Getting Started / Foundations / 구분 페이지 / Components / 구분 페이지 / Utilities.
Getting Started와 Utilities는 비어 있다.

토큰: Primitives 49, Color 24(Light/Dark), Spacing 9, Shape 8 — 총 90개.
텍스트 스타일 15개, 모두 Noto Sans KR. Effect Style은 0개.

| 컴포넌트 | 변형 수 | 확인된 축 |
| --- | --- | --- |
| Button | 6 | Primary/Secondary/Text × Default/Disabled |
| Input Field | 8 | Filled/Outlined × Default/Focused/Error/Disabled |
| Card | 3 | Default/Active/Empty |
| Chip | 3 | Default/Selected/Disabled |
| Badge | 3 | Primary/Secondary/Neutral |
| Calendar Cell | 5 | Default/Today/Selected/HasRecord/Disabled |
| List Item | 3 | Arrow/None/Badge |
| GNB | 4 | Home/Record/Calendar/Profile |

총 8종·35개 변형. GNB와 Input Field 스크린샷도 확인했다.

## 사용자가 전달한 남은 작업과 대조

Components/Utilities에서 Bottom Sheet, Modal/Dialog, Toast/Snackbar, Top App Bar, Table을 찾지 못했다. Shadow/Elevation Effect Style은 없다. 전역 QA와 Pretendard 전환도 미완료 상태이다. 제작 중 저장 전 작업은 이 점검에 포함되지 않는다.

## 코드 연결 전 우선 보완

- 컴포넌트 페이지 텍스트 93개 모두 textStyleId 미연결. 이 중 Material Symbols Rounded 아이콘 글꼴 세그먼트 17개는 본문 폰트 교체에서 제외해야 한다.
- 보이는 SOLID fill/stroke 148개 중 66개 색상 변수 미연결. 이는 누락 후보 수이며 모든 장식의 오류를 뜻하지 않는다.
- Auto Layout 노드 22개 모두 gap/padding 변수 바인딩 없음.
- rose 원시 변수 11개가 ALL_SCOPES 상태. 원시 변수 노출 범위 정리 필요.
- Android code syntax 90개 모두 없음. WEB syntax는 53개 없음(원시 변수 포함). 연결 완료 아님.
- 버튼 높이 40, 칩 높이 33, 달력 날짜 폭 40. 터치 대상에는 별도 48 이상 영역 정의가 필요. 비상호작용 Badge에 동일 규칙을 무조건 적용하지 않는다.
- 버튼 pressed/focused/loading 정의 필요. Calendar Cell의 today/selected/hasRecord는 동시에 성립할 수 있으므로 단일 배타적 State 대신 독립 속성 검토.
- GNB의 홈/기록/캘린더/프로필은 이전 기획의 캘린더/기록장/여성 건강/진료 준비와 다르다. 최신 사용자 의도를 확인하고 기획·코드·디자인을 일치시킨다.

## Pretendard

현재 연결된 Figma 도구의 사용 가능한 글꼴 조회에서 Pretendard가 반환되지 않았다. 사용자 PC에 설치되지 않았다는 뜻은 아니다. 이 연결 환경에서 사용 가능해진 후 스타일 → 본문 컴포넌트 → 인스턴스 순으로 교체하며 행간·잘림을 재검수한다. 아이콘용 Material Symbols Rounded는 유지한다.

## 이어서 작업할 순서

기존 컴포넌트와 토큰 유지 → 폰트 사용 가능 여부 및 탐색 구성 확인 → Shadow/Elevation → Bottom Sheet → Dialog → Snackbar → Top App Bar → Table → 전역 네이밍/바인딩/접근성 QA → 코드 매핑.

이번 점검으로 제작 완료나 코드 연결 완료를 선언하지 않는다.
