# 바텀시트 좌우 꽉 차게 수정 & OG 썸네일 가로형(1200×630) 교체 (2026-12-21)

## 커밋

| 해시 | 내용 |
|---|---|
| `cd9e894` | fix: 바텀시트 좌우 꽉 차게 flex 중앙 정렬 통일, OG 썸네일 가로형(1200×630) 교체 |

`main` 푸시 → Vercel 자동 배포 성공(`Vercel: success`, 2026-12-20T16:30:52Z, 배포 `https://vercel.com/lena18/health-record-app/GKfW5VwUDWdMtKM2ZwDsnrJovHVR`).

## 1) 바텀시트가 앱 셸 좌우와 어긋나던 문제

### 원인
- `RecordGroupSheet` 루트(`data-record-sheet-root`)는 `position:fixed; inset:0`, 시트 본체는 그 안에서 `left:50%; transform:translateX(-50%)`로 중앙 정렬했다.
- 프로덕션(Windows Chrome, 뷰포트 1920px, 세로 스크롤바 15px → `clientWidth 1905`)에서 앱 셸(`maxWidth:390; margin:0 auto`)과 고정 레이어의 중앙 기준이 어긋나, `05-record-popup.png` 캡처에서 시트 우측이 셸보다 약 6px 안쪽으로 잘려 보였다(시트 흰 영역 0~383px / 390px).
- `SpecialtyCardSheet`에도 같은 `left:50%; translateX(-50%)` 오프셋이 있었다. `CatSheet`는 시트 두 개(메인·추가 모달)를 각각 `position:fixed; left:50%`로 띄우고 있었다.

### 수정 (`src/App.tsx`)
- `RecordGroupSheet` 루트: `position:'fixed'; inset:0; zIndex:45; display:'flex'; justifyContent:'center'; alignItems:'flex-end'`. 시트 본체: `position:'relative'; width:'100%'; maxWidth:390; boxSizing:'border-box'; maxHeight:'82vh'`(오프셋 제거).
- `SpecialtyCardSheet` 루트·본체도 같은 flex 중앙 정렬(`maxWidth:390`, `maxHeight:88vh`, `boxSizing:'border-box'`).
- `CatSheet`: 스크림 아래 `zIndex:51`의 fixed flex 레이어(`justifyContent:'center'; alignItems:'flex-end'; pointerEvents:'none'`) 안에 시트를 `position:'relative'; width:'100%'; maxWidth:430(← 문서화된 390 셸 예외); boxSizing:'border-box'; pointerEvents:'auto'`로 배치. 포인터 드래그(`startCatPointer`/`moveCatPointer`, `getBoundingClientRect` 기반)는 그대로 동작.

### 검증
- `node build.cjs` 성공, `npm test` 전체 PASS(28개 PASS; `uiPolishUi`·`healthCardExtUi`·`categorySheetUi`에 flex 중앙 정렬·`maxWidth`·`boxSizing`·`translateX` 제거 검증 추가).
- 프로덕션 실측(1920px, `clientWidth 1905`, 앱 셸 757.5~1147.5px):
  - `RecordGroupSheet`(치과·교정 3건): 시트 757.5~1147.5px, `diffLeft 0 / diffRight 0`, `transform: none`.
  - `SpecialtyCardSheet`: 시트 757.5~1147.5px, `diffLeft 0 / diffRight 0`.
  - `CatSheet`: 430px 시트 737.5~1167.5px(중심 952.5 = 셸 중심 952.5, 중심 오차 0px). 프로덕션에서 `여성 건강 ↔ 일상·증상` 핸들 드래그로 순서 변경·복원 확인.
- `downloads/healstory-keyscreens/05-record-popup.png` 재캡처(390×945): 시트 흰 영역이 좌우 끝 0~389px까지 꽉 차고 잘림 없음.

## 2) OG 썸네일 가로형(1200×630) 교체

- `src/assets/og-thumbnail.png`를 `downloads/og-preview-1200x630.png`(1200×630, 구르미 베레모·얼굴·노트 포함)로 교체.
- `index.html`의 `og:image:width`를 `1200`, `og:image:height`를 `630`으로 수정.
- 프로덕션 확인: `/` HTML에 `og:image:width 1200 / og:image:height 630`, `/assets/og-thumbnail.png` 200 `image/png` 1200×630(465,988 bytes).
