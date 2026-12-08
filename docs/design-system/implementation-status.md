# 힐스토리 디자인 시스템 작업 현황

2026-10-03 · Figma 파일 kvrcoRrzltyqL7tgGW6K41

## 이번 반영

기존 사용자·Claude Code 작업을 유지하고 Bottom Sheet(3), Dialog(2), Snackbar(2), Top App Bar(3), Table(4)를 추가했다. 기존 Button에 Pressed, Focused, Loading을 추가해 15개로 확장했다. 총 13개 세트, 58개 variant. 변수 98개와 Elevation 0~3을 사용한다.

Components의 본문 텍스트 스타일 누락 0, 단색 채우기·테두리 변수 바인딩 누락 0을 확인했다. 모든 수치 바인딩이나 모든 상태 조합의 완성을 뜻하지 않는다. Utilities에서 밝은/어두운 테마와 상태를 시각 확인했다. 입력창 배경과 미리보기 잘림을 수정했다.

## 코드 연결

### 2026-10-10 건강카드

Figma 내과·산부인과/유방·공통 상세·원문·빈 상태·320폭 초안과 클릭 연결을 추가했다. 390/320 및 긴 내용 검수 완료. 기존 Button / Record field / GNB / Top App Bar / FAB 인스턴스를 재사용했다. 실제 앱 소스·데이터 모델·저장 동작은 이번 작업에서 변경하지 않았다. 포함 기록 편집·다른 진료과·실기기 접근성은 후속 항목이다. `health-card-screen-spec.md` 참조.

- `src/design-system/figma-tokens.json`: Figma에서 추출한 색·수치·타이포·효과. 토큰을 바꾸면 재수출 필요.
- `src/design-system/tokens.ts`: TypeScript 조회 함수.
- `src/native/theme.ts`: Figma 색을 사용하는 앱 테마.
- `src/design-system/components.tsx`: 신규 공통 5종과 보조 버튼. 화면에 모두 적용한 상태는 아니다.
- `app/design-system.tsx`: React Native 상태 카탈로그. `/design-system` 개발 경로.
- `component-map.json`: 노드와 컴포넌트 대응표.

공식 Code Connect는 게시하지 않았다. 현재 계정의 플랜과 파일 라이브러리 상태로는 사용 조건을 충족하지 않아 로컬 매핑으로 연결했다. 자동 양방향 동기화는 아니다.

## 남은 차이

1. Pretendard: 로컬 설치 확인, Figma 도구 조회 불가. 현재 Figma Noto Sans KR / 앱 시스템 폰트. 교체 후 한국어 줄바꿈 재검수 필요.
2. 아이콘: Figma Material Symbols Rounded / 코드 Paper 기본 아이콘 계열. 동일 벡터 원본으로 통일 필요.
3. 캘린더: 오늘+선택+기록 있음의 복합 상태 확장 필요. 현재 5개 단일 상태를 보존했다.
4. GNB: Figma와 기존 앱 구조 차이, 사용자 결정 대기.
5. Label/Small 11을 12 이상으로 보완 필요. 전체 대비·큰 글씨 검수 완료 아님.
6. 바텀시트: 닫기 버튼·배경·Android 뒤로가기 지원. 드래그 스냅, TalkBack 포커스 복귀는 미구현/미검증.
7. 그림자: Figma 효과는 토큰으로 수출했으며 네이티브 그림자 적용은 남아 있다.
8. 버튼: 네이티브 보조 버튼은 모든 Figma 15개 상태와 일대일 구현이 끝나지 않았다.

## 사용자 기기 테스트

- 밝은/어두운 테마, 글자 크기 100/150/200%, 긴 한국어 문장.
- TalkBack의 제목·버튼·선택 상태, 모달 안으로 포커스 이동 및 닫은 뒤 복귀.
- 키보드가 올라왔을 때 시트 내용과 저장 동작 접근, 시스템 뒤로가기.
- 다이얼로그 취소·삭제·처리 중 중복 실행 차단.
- Snackbar 성공 자동 닫힘, 오류 지속 및 재시도.
- Table 빈 상태·로딩·실패·긴 결과·단위·가로 스크롤.
- 실제 건강 기록 대신 샘플로 먼저 확인. 기존 기록 데이터 구조는 변경하지 않았다.

## 자동 확인

TypeScript 검사와 Android 번들 생성 성공. 실제 Android 기기 실행 및 스토어 출시 심사를 통과했다는 의미는 아니다.
