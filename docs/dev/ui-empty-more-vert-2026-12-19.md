# 서브화면 상단바 빈 more_vert(더 보기) 아이콘 일괄 제거 (2026-12-19)

## 커밋

| 해시 | 내용 |
|---|---|
| `854a5ce` | fix: 서브화면 상단바의 빈 more_vert(더 보기) 아이콘 일괄 제거 |

`main` 푸시 → Vercel 자동 배포 성공(`854a5ce` `Vercel: success`, 배포 `https://vercel.com/lena18/health-record-app/Guw3mAx2z3oy93UFkNuatsRU1V9T`).

## 원인

- `TopAppBar`는 `hideAction`이 없으면 `trailingLabel`이 없는 한 기본 우측 액션 버튼(`Back`/`Close`는 `more_vert` '더 보기', `Root`는 `settings` '설정')을 그린다.
- 직전 수정(`8738fe6`)에서 메인 `Root` 상단바(홈·건강카드·MY·캘린더)만 `hideAction`을 적용했고, `src/App.tsx`의 `type="Back"` 서브화면 8곳에는 `onAction`·`trailingLabel`이 없는데도 `more_vert`가 그려져 눌러도 반응이 없었다.

## 수정 (`src/App.tsx`)

`src/App.tsx`의 모든 `TopAppBar` 호출부 9곳 전수 점검 후, 동작 있는 버튼이 없는 `Back` 호출부 전부에 `hideAction`을 적용했다.

| 화면 | 호출부 | 적용 |
|---|---|---|
| 기본 건강 정보 | `CommonInfoOverlay` | `hideAction` |
| 내 데이터 관리 | `DataManagementScreen` | `hideAction` |
| 문의가 접수됐어요 | `SupportScreen` step `done` | `hideAction` |
| 문의 작성 | `SupportScreen` step `form` | `hideAction` |
| 고객센터 | `SupportScreen` main | `hideAction` |
| 기록하기(채팅) | `ChatOverlay` | `hideAction` |
| 약관 전문(개인정보처리방침·이용약관·오픈소스 라이선스) | `PolicyOverlay` | `hideAction` |
| 기록 상세·기록 수정 | `DetailOverlay` | `hideAction` |
| 메인(홈·건강카드·MY·캘린더) | `Root` | 기존 유지: 캘린더만 `tune`('카테고리 관리'), 나머지 `hideAction` |

- `TopAppBar.tsx` 기본값(`hideAction=false`)은 바꾸지 않아 디자인시스템 카탈로그(`app/design-system.tsx`, `src/TestPage.tsx`)와 컴포넌트 기본 동작(Root `settings`/Back `more_vert`) 호환을 유지했다.

## 테스트 (`tests/uiHintsUi.cjs`)

- 서브화면별 빈 액션 아이콘 미노출 검증 추가: 기록하기(채팅)·기록 상세·내 데이터 관리·고객센터·문의 작성·약관 전문(개인정보처리방침)·기본 건강 정보에서 `더 보기` 라벨/`more_vert` 글리프 버튼이 0개이고 `뒤로가기` 버튼은 유지됨을 확인.
- 캘린더는 `카테고리 관리`(`tune`) 버튼이 유지되고 빈 `더 보기`가 없음을 확인.
- 함께 들어 있던 `61c3c37`(캘린더 카테고리 관리 바텀시트) 변경에 맞춰 기존 uiHintsUi의 카테고리 필터 기대값을 갱신했다: `tune` 라벨 `카테고리 관리`, 필터 pills 단일 행 5개(`전체`+기본 카테고리 4개), `tune` 클릭 시 `본인의 순서를 관리해요` 시트 열림·`close`로 닫힘.

## 검증

- `node build.cjs`: 성공(`Built local browser preview`).
- `npm test`: 전체 PASS(8개 테스트 파일).
- `npx tsc --noEmit`: 기존 오류 57건 그대로(새 오류 없음, 줄 번호 이동만).

### 프로덕션 실브라우저 확인 (1920 뷰포트, 앱 셸 390px 고정, `https://health-record-app-three.vercel.app`)

- 홈·건강카드·MY 상단: 동작 아이콘 없음(`설정`/`settings` 없음).
- 내 데이터 관리: 상단 `뒤로가기` + 제목만, 우측 `더 보기`/`more_vert` 없음.
- 고객센터·문의 작성·개인정보처리방침·기본 건강 정보·기록 상세·기록하기(채팅): 각각 `뒤로가기`만 있고 `더 보기`/`more_vert` 없음.
- 캘린더: 상단 `tune`('카테고리 관리', 48×48px) 유지, 누르면 카테고리 관리 바텀시트 정상 열림·`close`로 닫힘. 상단바 폭 390px, 문서 내 `more_vert` 0건.
- 스크린샷: `downloads/healstory-empty-action-verify/`(`healstory-data-management-390-2026-12-19-2026-12-19-154633.png`, `healstory-support-390-2026-12-19-2026-12-19-154642.png`, `healstory-chat-topbar-390-2026-12-19-2026-12-19-154722.png`, `healstory-calendar-tune-390-2026-12-19-2026-12-19-154731.png`).

### 확인하지 못한 것 / 참고

- 문의 접수 완료 화면(`문의가 접수됐어요`)은 실제 문의 전송을 하지 않아 프로덕션 실브라우저에서는 직접 열어 보지 못했고, 코드 점검(`hideAction` 적용)으로만 확인했다.
- 실브라우저는 1920px 뷰포트에서 앱 셸(최대 390px) 기준으로 측정했다.
