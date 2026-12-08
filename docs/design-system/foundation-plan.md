# 힐스토리(Healstory) 모바일 디자인 시스템 — 제작 계약 초안

2026-10-02. 기존 UI는 시각 기준으로 재사용하지 않는다. 앱 이름은 힐스토리(Healstory)로 확정. Figma 작업 파일은 Healstory-Design-System으로 확정했다. 2026-10-03 구현 현황은 implementation-status.md를 참조한다. 이 문서는 제작 범위와 상태 명세이며 디자인 또는 코드 연결 완료를 뜻하지 않는다.

## 순서와 기준

브랜드 이름 → 공통 상태 → 토큰 → 기본 컴포넌트 → 모바일 탐색 → 건강 기록 전용 패턴 → React Native 연결 → 화면 설계.

브랜드 값은 이름 확정 후 시각 방향과 함께 정한다. 기존 녹색 HEX를 승인된 값으로 간주하지 않는다. Material 접근성·Android 동작은 기반으로 유지한다. 컴포넌트는 처음부터 체계화하되 검증된 네이티브 동작을 재사용한다.

## 상태 모델

서로 다른 축을 하나의 state에 섞지 않는다. 예를 들어 선택된 날짜는 오늘이면서 눌린 상태일 수 있다.

| 대상 | 축 / 값 | 동작 |
| --- | --- | --- |
| 공통 동작 | interaction: default, pressed, focused, disabled | focus는 키보드/접근성 탐색에도 보임. disabled는 실행 차단 |
| 버튼 | emphasis: primary, secondary, text / loading: boolean | loading 동안 중복 실행 차단, 라벨과 버튼 너비 유지 |
| 입력창 | interaction / validation: none, error / filled: boolean | placeholder와 label 구분, 오류 이유와 수정 방법 제공 |
| 선택 요소 | selected: boolean / interaction | 체크·라디오·필터 의미 구분, 선택 상태를 색만으로 표시하지 않음 |
| 하단 탐색 | selected: boolean / interaction | 아이콘+문자, 선택 상태 전달. 기록하기는 별도 액션 |
| 캘린더 날짜 | today, selected, outsideMonth / eventCount / interaction | 날짜와 기록 수 읽기, 전체 제목은 선택일 목록에서 제공 |
| 기록 | schedule: recorded, planned / dateAccuracy: exact, unknown | 저장 여부와 예정 여부 분리. 날짜 미확인 허용 |
| 기록 저장 | draft, saving, saved, failed | 실패 시 원문 유지. 저장 완료 후 성공 안내 |
| 사진 | empty, loading, ready, failed | 실패 시 재시도/제거. 사진만 실패해도 글은 유지 |
| 목록 | loading, empty, populated, failed | 기록 없음과 검색 결과 없음의 안내 구분 |
| 다이얼로그 | open, submitting, error | 취소와 삭제 구분, Android 뒤로가기 정의 |

Hover는 터치 기본 상태에 넣지 않으며 포인터 지원 시 별도 확장한다. 모든 축의 조합을 무작정 variant로 만들지 않고 유효 조합만 만든다.

## 1차 라이브러리 범위

- Foundations: primitive / semantic 색, typography, spacing, radius, elevation, motion, 접근성. 밝은/어두운 모드.
- Icons: 24 단위 공통 격자, 한 계열. 캘린더·기록장·여성 건강·진료 준비·추가·뒤로·닫기·검색·사진·수정·삭제·체크·설정·펼침.
- Actions: Button, IconButton, 기록 FAB.
- Forms: TextField, TextArea, Checkbox, Radio, Switch, FilterChip.
- Navigation: TopAppBar, BottomNavigation + item.
- Feedback: Dialog, Snackbar, EmptyState, LoadingState, InlineError.
- Records: CalendarDay, RecordRow, CategoryLabel, AttachmentTile, ReviewPanel.

CalendarMonth와 기록 입력 전체 화면은 위 구성요소가 검증된 뒤 조합한다. 의료 기록 상태와 색은 심각도나 진단을 추론하지 않는다.

## Figma ↔ React Native 계약

1. 토큰은 JSON 원본으로 관리하고 Figma Variables와 TypeScript 테마에서 같은 이름을 사용한다. semantic은 primitive 참조. 간격·모양도 바인딩한다.
2. Figma variant/property와 코드 props를 대응한다. 예: Button emphasis / loading / disabled / label / leadingIcon.
3. 아이콘은 하나의 실제 벡터 원본을 사용하며 Figma 아이콘 교체 속성과 코드 icon 이름을 대응한다.
4. React Native 컴포넌트 카탈로그에서 각 상태를 직접 확인한다. 웹 화면을 모바일 기준으로 삼지 않는다.
5. Code Connect 사용 가능 여부는 계정·파일 라이브러리 상태를 확인한 후 결정한다. 불가능해도 토큰 원본과 컴포넌트 매핑 문서로 연결을 유지한다. 자동 양방향 동기화를 약속하지 않는다.
6. GitHub 저장소 연결 전까지 소스 경로는 로컬로 기록한다. 존재하지 않는 저장소 URL이나 Figma 노드 ID를 생성하지 않는다.

## 완료 기준

- 범위 내 컴포넌트의 상태, 유효 조합, 콘텐츠 길이, 오류와 비활성 동작 정의.
- Figma Variables 바인딩, text styles, Auto Layout, variant/property 검증.
- 실제 한국어와 큰 글씨·긴 문장·아이콘 없는 경우 검토.
- 터치 영역 최소 48dp, 본문 16sp 중심. 색+문자/형태로 상태 전달.
- 같은 속성값으로 Figma와 네이티브 카탈로그를 비교.
- 화면 작업은 공통 기본 컴포넌트의 시각 방향을 확인한 뒤 진행.

## 확정된 이름

- 한글: 힐스토리
- 영문: Healstory
- 이름의 의도: 건강과 기록(History/Story)을 함께 담는 개인 건강 기록 서비스.
- 확정일: 2026-10-02, 사용자 선택.
- 상표·스토어 중복 확인은 별도 미완료 항목이며 이름 선정과 구분한다.
- 기존 기록 접근을 유지하도록 데이터베이스·저장 키는 변경하지 않는다.
