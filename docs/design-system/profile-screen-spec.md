# Healstory 프로필 화면

v0.1 · 2026-11-06 · Figma 시안 / Android 앱 미구현

[프로필390](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=201-3907) · [프로필320](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=201-3970) · [내 데이터 관리](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=201-4033) · [전체 삭제 확인](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=203-4231)

## 구성

기기 내 저장 안내를 녹색 영역으로 강조하고, 내 데이터 관리와 정책·문의 목록을 흰 표면으로 분리했다. 개인정보 최소화를 위해 이름·생년월일·성별 입력과 계정 메뉴를 추가하지 않았다. 병력·약은 건강카드에 유지하며 프로필에는 기록 FAB가 없다.

기존 Top App Bar, GNB(Profile), List Item, Dialog(Destructive), Text Button과 색·간격·모양 변수, Noto Sans KR 텍스트 스타일을 재사용했다. 의미 있는 화살표는 on-surface-variant로 대비를 보완했다.

## 연결 범위

홈105:761, 캘린더100:1430, 건강카드169:3859/169:3788의 프로필 탭은 프로필390으로, 건강카드320(169:4094)은 프로필320으로 연결한다. 두 프로필 → 데이터 관리 → 전체 삭제 확인, 확인창 취소 → 데이터 관리. 프로필의 다른 탭은 대표 홈·캘린더·건강카드로 연결한다. 기존 모든 비교 화면의 GNB를 일괄 갱신한 것은 아니다.

- 개인정보처리방침·이용약관·운영자/문의·오픈소스 라이선스는 메뉴 위치만 설계했다. 상세·외부 URL은 미연결이며 정책 본문·운영자·문의처를 임의로 만들지 않았다.
- 전체 삭제는 대상(원문·정리본·사진·초안·진료 메모)과 복구 불가를 설명한다. 모두 삭제 실행·처리 중·성공·실패는 미연결이다. Figma에서 실제 데이터를 삭제하지 않는다.
- 데이터 관리의 저장·백업 안내는 현재 로컬 우선 제품 범위다. 암호화 검증 완료를 주장하지 않는다.

## 검수

- [x] 390·320, 데이터 관리·삭제 확인 스크린샷 확인
- [x] 최소 글자14, Noto Sans KR/Material Symbols Rounded, 가로 넘침 없음
- [x] 편집 가능한 레이어·인스턴스, 화면 전체 이미지 없음
- [x] 연결한 프로토타입 대상 존재 확인
- [ ] 사용자 시각 검토
- [ ] 정책/문의/라이선스 콘텐츠 및 링크, 전체 삭제 상태 흐름
- [ ] 360/375/412, 200% 확대, TalkBack·외장 키보드·Android 실제 기기 검증
- [ ] 실제 저장·삭제·복구·암호화 검증 및 앱 구현

## 보관

탐색안: Trash / History 203:2, 203:105, 203:208. 프로필 연결 전 홈·캘린더·건강카드: 204:2, 204:157, 204:605, 204:842, 204:992. 확인창 보완 전: 204:1226. 보관본은 인스턴스·스타일·변수·프로토타입 연결을 해제했다.

화면은 Screens의 프로필 섹션208:4004에 있다. 전체 섹션 구조는 screen-sections.json을 따른다. 실행 계획은 ../privacy-and-release-actions.md를 참조한다. 이번 작업은 Figma·문서 변경이며 앱 코드 변경이나 출시 준비 완료를 뜻하지 않는다.
