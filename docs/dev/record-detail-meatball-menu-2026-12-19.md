# 기록 상세 카드 미트볼(수정하기·삭제하기) 메뉴 추가 및 하단 삭제 버튼 제거 (2026-12-19)

## 커밋

| 해시 | 내용 |
|---|---|
| `8dbb61c` | fix: 기록 상세 카드 내 미트볼(수정하기·삭제하기) 메뉴 추가 및 하단 삭제 버튼 제거 |

`main` 푸시 → Vercel 자동 배포 성공(`8dbb61c` `Vercel: success`, 배포 `https://vercel.com/lena18/health-record-app/CZMJu9nCVGSeDmyfk5K6TVLCBgTr`, 프로덕션 `https://health-record-app-three.vercel.app`).

## 변경 내용 (`src/App.tsx` `DetailOverlay`)

- **하단 버튼**: 보기 모드(`!isEditing`) 하단에서 빨간 `이 기록 삭제하기` 버튼을 제거하고 테두리형 `수정하기` 버튼만 유지했다. 하단 `수정하기`는 메뉴를 닫고 `setDetailEditing(true)`로 수정 모드에 들어간다.
- **상단바**: `TopAppBar`는 기존대로 `hideAction`을 유지해 헤더 우측 빈 미트볼(`more_vert`/`더 보기`)이 없다.
- **본문 카드 우측 상단 미트볼**: 기록 필드(`날짜`·`병원`·`비용`·`내용`)가 들어 있는 흰색 본문 카드(`background: var(--color-surface)`, `border-radius: var(--radius-lg)`, `border: 1px solid var(--color-outline)`)를 `position: relative`로 바꾸고, 카드 안 우측 상단(`top/right: var(--spacing-xs)` = 4px)에 48×48px `more_vert` 버튼을 추가했다.
  - 접근성: `aria-label="기록 메뉴"`, `aria-haspopup="menu"`, `aria-expanded={detailMenuOpen}`, 아이콘 24px `more_vert`(on-surface-variant).
  - 겹침 방지: 첫 `RecordField`(`날짜`)에 우측 여백 `var(--spacing-3xl)`(48px)을 줘 버튼 영역(카드 우측 4~52px)과 값이 겹치지 않게 했다. `날짜` 행 아래(`병원`·`내용`)는 버튼 하단(카드 상단에서 52px) 아래에서 시작한다.
  - 수정 모드(`isEditing === true`)에서는 미트볼 버튼과 메뉴를 렌더하지 않는다.
- **메뉴**: 미트볼 클릭 시 버튼 아래(`top: calc(100% + 4px)`, 우측 정렬)에 작은 드롭다운(`role="menu"`, `aria-label="기록 메뉴"`, `min-width 160px`, `elevated-surface` 배경, `outline-variant` 1px 테두리, `radius md` 12px, 그림자, 패딩 4px)이 열린다. 항목은 높이 48px `role="menuitem"` 두 개다.
  - `수정하기`(on-surface): 메뉴를 닫고 `setDetailEditing(true)`.
  - `삭제하기`(`color/error`): 메뉴를 닫고 `setRecordDeleteConfirm(detail)` — 기존 삭제 확인 다이얼로그(`이 기록을 삭제할까요?`)를 연다.
  - 닫힘: 미트볼 토글(다시 클릭), 바깥 영역 클릭(`mousedown`/`click` 문서 리스너, `detailMenuRef.contains(target)` 밖), `Escape`(`keydown` 문서 리스너). 상세 대상(`detail?.id`)이 바뀌거나 `detailEditing`이 켜지면 `useEffect`로 닫힌다.
- `design.md`에 같은 내용을 기록했다.

## 테스트 (`tests/uiHintsUi.cjs`)

- 4-1 기록 상세 점검을 새 동작에 맞게 갱신: 상단바 `TopAppBar` 버튼은 `뒤로가기` 1개뿐이고 `more_vert`/`더 보기` 라벨이 없으며, 본문 카드 안에 라벨 있는 `기록 메뉴` 버튼이 있음을 확인.
- 5) 기록 상세 카드 미트볼 메뉴 통합 검증 추가:
  - 하단 `수정하기` 유지·`이 기록 삭제하기` 버튼/문구 미노출.
  - 미트볼 버튼 `aria-label="기록 메뉴"`·`more_vert` 아이콘·48×48px·`aria-haspopup="menu"`·초기 `aria-expanded="false"`, 흰색 본문 카드(`var(--color-surface)` + `border-radius`) 안에 있고 카드에 `날짜`·`내용` 필드가 함께 있음.
  - 클릭 시 `role="menu"` 열림, 항목은 `수정하기`·`삭제하기` 순서의 `role="menuitem"`(높이 48px).
  - `Escape`로 닫힘, 미트볼 다시 클릭(토글)으로 닫힘, 바깥(제목 `h1`) 클릭으로 닫힘.
  - 메뉴 `수정하기` → 메뉴 닫힘 + `기록 수정` 모드 진입 + `저장하기` 노출 + 미트볼 버튼 숨김 + 삭제 버튼 없음. 뒤로가기로 보기 모드 복귀 시 미트볼 재노출·메뉴 닫힘.
  - 하단 `수정하기`로도 수정 모드 진입·미트볼 숨김.
  - 메뉴 `삭제하기` → 메뉴 닫힘 + 기존 삭제 확인 다이얼로그(`이 기록을 삭제할까요?`) 열림, `취소` 시 다이얼로그만 닫히고 상세·미트볼 유지.
  - `삭제하기` → 다이얼로그 `삭제` 확정 시 다이얼로그·상세 닫힘, 기기 저장 기록 삭제 반영.

## 검증

- `node build.cjs`: 성공(`Built local browser preview`).
- `npm test`: 전체 PASS(9개 테스트 파일).
  - `model`·`healthCard`·`healthCardApi`·`healthCards`·`healthCardOnboardingUi`·`authFlow`·`authFlowUi`·`uiHintsUi`·`chatApi`·`examResultUi` 모두 PASS.
- `npx tsc --noEmit`: 기존 오류 57건 그대로(새 오류 없음, 줄 번호만 이동).

### 프로덕션 실브라우저 확인 (1920 뷰포트, 앱 셸 390px 고정, `https://health-record-app-three.vercel.app`, 기기 모드 게스트)

기존 검증용 기기 저장 기록 `갑상선 초음파 검사`(2026-12-19, 온유내과, 예정) 상세 화면에서 확인했다.

- **① 상단바 빈 버튼 없음**: 상단바(`뒤로가기`의 부모) 버튼은 `뒤로가기` 1개뿐이고 `more_vert` 글리프·`더 보기` 라벨이 없다.
- **② 본문 카드 우측 상단 미트볼 + 메뉴**: 흰색 본문 카드(실측 358×130px, x 781~1139) 안 우측 상단에 `기록 메뉴`(`more_vert`) 버튼이 있다(실측 48×48px, x 1086~1134·y 157~205, 카드 안쪽이며 `날짜` 값 `2026년 12월 19일`과 겹치지 않음). `aria-haspopup="menu"`, 초기 `aria-expanded="false"`.
  - 클릭 → `role="menu"`(`기록 메뉴`, 160×106px)가 열리고 `role="menuitem"` `수정하기`(on-surface)·`삭제하기`(red, `color/error`)가 각각 높이 48px로 노출. `aria-expanded="true"`.
  - 메뉴 `수정하기` 클릭 → 메뉴 닫히고 `기록 수정` 화면(제목·날짜·병원·비용·내용 입력 + `저장하기`)으로 진입, 이때 미트볼 버튼 없음. 상단바 `뒤로가기`로 보기 모드 복귀 시 `기록 메뉴` 다시 노출·메뉴 닫힘.
  - 메뉴 `삭제하기` 클릭 → 메뉴 닫히고 `이 기록을 삭제할까요?` 다이얼로그(`취소`/`삭제`) 열림. `취소` 클릭 시 다이얼로그만 닫히고 기록 상세 유지(기록 삭제 안 함).
  - 바깥 영역(제목 클릭) → 메뉴 닫힘. `Escape` 키 → 메뉴 닫힘.
- **③ 하단 버튼**: 보기 모드 하단에 `수정하기`(358×45.6px)만 있고 `이 기록 삭제하기` 버튼·문구는 문서에 없다. 하단 `수정하기` 클릭 시에도 수정 모드로 들어가고 미트볼이 숨는다.
- 스크린샷: `downloads/healstory-record-detail-menu-verify/`
  - `healstory-detail-before-2026-12-19-164716.png` (변경 전: 하단 `이 기록 삭제하기` 있음)
  - `healstory-detail-menu-closed-2026-12-19-165311.png` (변경 후 보기 모드: 카드 우측 상단 미트볼, 하단 `수정하기`만)
  - `healstory-detail-menu-open-2026-12-19-165316.png` (미트볼 메뉴 열림: `수정하기`·`삭제하기`)
  - `healstory-detail-edit-mode-2026-12-19-165326.png` (수정 모드: 미트볼 숨김)
  - `healstory-detail-delete-dialog-2026-12-19-165352.png` (`삭제하기` → 삭제 확인 다이얼로그)

### 확인하지 못한 것 / 참고

- 실브라우저는 1920×945 뷰포트의 원격 Chrome에서 앱 셸(최대 390px, 상세 오버레이 `maxWidth: 390`) 기준으로 측정했다(이전 검증들과 동일한 방식).
- 프로덕션에서는 다이얼로그 `취소`까지만 확인해 테스트 기록을 유지했고, `삭제` 확정 후 실제 기록 삭제·상세 닫힘은 jsdom 통합 테스트(`tests/uiHintsUi.cjs` 5-⑪)로 검증했다.
- 메뉴는 카드 우측 상단 미트볼 바로 아래에 뜨며, 카드가 짧은 기록에서는 메뉴가 카드 아래 하단 `수정하기` 버튼 위를 일부 덮는다(드롭다운 오버레이로 정상 동작, 클릭 시 닫힘).
