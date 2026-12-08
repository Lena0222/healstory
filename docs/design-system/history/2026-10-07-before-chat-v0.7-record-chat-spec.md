# Healstory 기록 채팅 v0.6

2026-10-07 · Figma 목표 UX · 실제 앱 구현 전

## 목적과 범위

사용자가 먼저 기억나는 내용을 말하거나 적는다. 분류·날짜·병원 선택을 진입 장벽으로 두지 않는다. 부족한 내용은 선택적으로 묻고, 사용자가 정리본을 확인한 뒤 저장한다. 상세한 원문과 간단한 구조화 정보를 함께 보관한다.

이 시안은 AI 연결 후의 목표 흐름이다. 가상의 치과 방문, 날짜가 불명확한 손톱 변화, 미래 검사 예약으로 구성했다. 실제 사용자 의료정보를 예시 화면에 넣지 않았다. 버튼을 누르면 정해진 화면으로 이동하며 실시간 타이핑·AI 호출·사진 선택·저장은 수행하지 않는다.

## 기본 경로

1. 홈 또는 캘린더의 공통 기록하기 FAB → 전체 화면 채팅.
2. 자연어를 입력하고 보낸다. 빈 입력에서는 보내기를 비활성화한다.
3. 필요한 질문을 한 묶음으로 제시한다. 모두 답할 필요는 없으며 ‘이 정도만 기록’으로 진행할 수 있다.
4. 날짜·병원·처치·몸 상태·비용 등 정리된 내용을 보여준다. 기존 병원과의 연결은 확인 전까지 미확인으로 둔다.
5. 카드 바로 아래 취소 / 수정하기 / 기록하기. 별도 저장 확인 팝업은 없다.
6. 저장 중 중복 요청을 막는다. 성공하면 날짜별 기록 목록 → 상세 → 작성 원문을 확인한다.

## 상태와 데이터 보존

| 상태 / 동작 | 기대 결과 |
| --- | --- |
| 선택 질문 | 미답변을 허용한다. 답하지 않은 값을 채우지 않는다. |
| 제안 취소 | 제안만 취소하고 원문·사진·초안을 보존한다. 다시 정리 가능. |
| 수정하기 | 항목별 편집 화면. 정리본 수정과 원문 변경을 구분한다. |
| 수정 취소 | 직전 정리본으로 돌아간다. |
| 수정 반영 | 반영된 정리본을 보여주고 최종 기록은 별도로 실행한다. |
| 사진 첨부 | 시스템 선택기로 직접 선택. 원문·정리값·기록일을 변경하지 않는다. |
| 뒤로가기 | 초안을 보존한다. 앱 종료 후 복구는 기기 저장 구현 때 검증한다. |
| 저장 실패 | 같은 원문·정리값·사진을 유지하고 오른쪽 재시도 제공. |
| 저장 성공 | 성공한 저장 결과만 안내. 수정값과 첨부가 상세에서도 유지된다. |
| 날짜 미확인 | ‘2024년 봄 무렵’ 같은 표현을 유지. 임의 날짜에 배치하지 않는다. |
| 예정 | 시행한 검사와 구분. 시간이 지나도 자동 완료 처리하지 않는다. |
| 본인 추정 | 사용자의 추정임을 명시하며 의학적 원인으로 확정하지 않는다. |

약 이름·용량·단위·진단명도 추측으로 보완하지 않는다. 사진 촬영일과 건강 사건 날짜를 동일시하지 않는다. 여러 날짜·사건을 포함한 긴 입력의 분리와 일괄 확인은 별도 후속 설계다.

## 시각 및 컴포넌트 계약

- Noto Sans KR 유지. 본문16/24, 주요 제목18 이상, 보조14 이상. Pretendard 변경은 별도 검수 후 적용한다.
- 화면 좌우16. 카드 내부16, 주요 블록 사이16, 필드 라벨–값 사이12. 관련 설명은 같은 세로 묶음에 둔다.
- 입력창과 카드 내부는 Fill 너비, 텍스트는 자동 높이. 버튼 라벨은 중앙 정렬하고 텍스트 액션 터치 높이는48이다.
- 입력창은 키보드 위에 고정한다. 긴 입력은 일정 높이까지 확장 후 내부 스크롤. 대화 영역은 별도 세로 스크롤. 키보드·안전영역은 앱에서 검증한다.
- 기존 Foundations 토큰과 Text 버튼 / Top App Bar / List Item을 사용한다. 원본 분리 없이 인스턴스를 배치한다.
- 추가 원본: Chat message(User/Guide), Chat composer(Empty/Filled), Record field, Record preview, Record review actions, Record attachment, Record edit field.
- 첨부는 현재 파일 아이콘·파일명으로 표현한다. 실제 의료사진이나 완성된 사진 비교 UI를 뜻하지 않는다.

## Figma 검토 링크

- [시작](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=155-2709)
- [정리 확인](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=155-2769)
- [내용 수정](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=155-2789)
- [사진 첨부 후 저장 실패](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=157-4383)
- [사진을 포함한 기록 상세](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=157-3716)
- [날짜 미확인](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=155-2897)
- [미래 예약](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=155-2917)
- [저장 후 캘린더](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=159-2964)
- [320px 확인 화면](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=157-4473) · [360px 수정 화면](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=157-4496)

저장 후 달력은 문맥별 고정 예시다. 이 경로에서는 다른 날짜·필터 조합을 전환하지 않는다. 기존 홈·캘린더 v0.5가 기본 화면이며 저장한 날짜의 표시 상태만 별도로 추가했다. 오류 화면은 독립적으로 열어 검토한다. 추가 답변 입력, 자유로운 첨부 조합은 앱 구현 대상이며 클릭이 없는 버튼을 구현 완료로 보지 않는다.

## 검수 결과와 사용자의 확인 항목

제작 중 확인: 고정 예시 간 연결 대상 존재, 문맥별 원문·수정값·첨부 유지, 320px 확인/360px 수정 화면의 가독성, 48 높이 오른쪽 재시도, 저장 후 달력 표시. 기기 테스트나 실제 저장 테스트를 수행한 것은 아니다.

사용자 검토:

- [ ] 질문이 많아도 ‘이 정도만 기록’으로 쉽게 끝낼 수 있는가?
- [ ] 날짜·병원·몸 상태·금액을 확인하고 고칠 부분이 바로 보이는가?
- [ ] 취소와 뒤로가기에서 무엇이 남는지 이해되는가?
- [ ] 사진을 추가하고 원문을 다시 찾는 위치가 자연스러운가?
- [ ] 예정과 날짜 미확인이 진료를 받은 기록으로 오해되지 않는가?

실제 앱 구현 후 별도 검증: 키보드 열림, 긴 한국어 입력, 200% 글자 확대, TalkBack 순서, 412dp 화면, 권한 거절, 사진 선택 취소, 오프라인, 저장 실패/재시도/중복 저장, 앱 종료 후 초안 복구.

## 이력과 다음 단계

기존 3단계 흐름 및 진입 화면은 [Trash / History](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=153-2)에 고정 보관했다. 이전 design.md·기획서는 history/2026-10-07-before-chat-v0.6-* 사본으로 남겼다. 중복된 저장 완료 초안도 히스토리로 이동했다.

다음: 건강카드의 진료과별 우선순위와 설명용 요약, 저장 후 수정·삭제 이력, 실제 사진 열람·비교. 앱 구현은 Figma 확인과 별도 진행한다.
