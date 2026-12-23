# 첫 방문 힌트·캘린더 필터·채팅 힌트·상단바 빈 설정 아이콘 정리 (2026-12-19)

## 커밋

| 해시 | 내용 |
|---|---|
| `8738fe6` | fix: 첫 방문 힌트·캘린더 CategoryFilter·채팅 첫 기록 힌트 닫기·상단 빈 설정 아이콘 제거 |
| `a740d6c` | fix: FAB 첫 방문 힌트가 온보딩·저장 방식 선택 중 시작되지 않고 메인 진입 때 표시되도록 보정 |
| `027276f` | docs: 첫 방문 힌트·캘린더 CategoryFilter·채팅 힌트 닫기·상단바 정리 검증 기록 |
| `51bd8e1` | fix: 첫 로드에 이미 기록이 있던 사용자는 모두 삭제해도 FAB 힌트를 다시 띄우지 않도록 보정 |

`main` 푸시 → Vercel 자동 배포 성공(`51bd8e1` `Vercel: success`, 배포 `https://vercel.com/lena18/health-record-app/26bN33KF49JthAZfQtTrK1U3UQsj`). 직전 `a740d6c` 배포는 `https://vercel.com/lena18/health-record-app/25Usx3h73iYZ48mKx7CPMBHbHj2K`이며 실브라우저 검증은 `a740d6c` 배포에서 수행했다(`51bd8e1`은 기록이 있던 사용자가 모두 삭제하는 경우만 추가로 막는 변경).

## 1) 홈 FAB `'기억나는 내용을 남겨보세요'` 말풍선 — 첫 접속 1회만, 서서히 사라짐

### 원인
- `src/App.tsx`에서 `records.length===0`이면 탭 전환·재접속과 무관하게 말풍선이 계속 렌더됐다.

### 수정 (`src/App.tsx`)
- `localStorage` 키 `healstory.fab_hint.seen`이 없고 `records.length===0`인 첫 접속에만 표시한다.
- 실제 메인 화면이 표시되는 시점(인증·온보딩·저장 방식 선택 게이트 통과, `inMain`)에만 타이머를 시작한다. 표시가 시작되면 즉시 키를 `'1'`로 기록한다.
- 표시 3.2초 뒤 `fading`(opacity 0 + `transition: opacity 0.6s ease`), 3.8초 뒤 렌더에서 제거한다. 타이머는 ref로 관리하며 화면이 언마운트될 때만 정리한다.
- 온보딩·저장 방식 선택 화면에서 시간을 보내도(4.5초 이상) 타이머가 미리 시작되지 않아 메인 진입 순간부터 보인다.
- 첫 로드 때 이미 기록이 있던 사용자는 나중에 기록을 모두 삭제해도 힌트를 다시 띄우지 않고 키도 기록하지 않는다.

## 2) 캘린더 필터 탭 — Figma 등록 `CategoryFilter` 컴포넌트로 교체

### 수정 (`src/App.tsx`, `src/components/CategoryFilter.tsx`)
- `CalendarScreen`의 임시 `CalPill`(borderRadius 9999)을 제거하고 `CategoryFilter`(Figma 99:26)를 사용한다.
- `CategoryFilter`를 터치 래퍼 48px(`button` height 48, padding 0) + 시각 외형 32px(`span`, `radius sm` 8px, `padding` 4/8, `gap` 4, 라벨 16px/24 500) 구조로 정리했다. Figma 상태(Default: circle 아이콘+카테고리 색 / Selected: check 아이콘+카테고리 색 배경+on-primary)는 유지한다.
- `'전체'`의 중립색은 `--color-on-surface-variant`를 사용한다. 카테고리 색은 기존 `CAT_COLORS`를 그대로 쓴다.
- 필터 줄은 `gap:4`, 접힘 1줄 3개(`전체`, `일상·증상`, `여성 건강`), 펼침(우측 상단 `tune` 버튼 또는 필터 바의 화살표) 2줄째 `치과·교정`, `검사·치료`.
- `tune` 버튼에 `actionLabel="카테고리 필터"`를 넘겨 접근성 이름을 바로잡았고, 필터 바의 화살표 버튼에도 `aria-label`을 추가했다.

### 390px 실측 (프로덕션, 앱 셸 폭 390px)
- 필터 줄 컨테이너 폭 326px(390 - 좌 16 - 화살표 48), `scrollWidth 326 = clientWidth 326` → 가로 넘침 없음.
- 1줄: 전체 64px(x 774–838), 일상·증상 98px(841–939), 여성 건강 97px(943–1040) → 우측 여유 60px.
- 2줄째: 치과·교정 98px(774–872), 검사·치료 98px(875–973) → 우측 여유 127px.
- 각 버튼 터치 높이 48px, 외형 32px, `border-radius: 8px`, `font-size: 16px`.

## 3) 채팅 `'오늘의 첫 기록을 해보세요'` 힌트 — 기록 0건 첫 사용자만 + 닫기 버튼

### 수정 (`src/App.tsx`, `src/components/ChatComposerFilled.tsx`)
- 표시 조건을 `chatStep==='greeting' && records.length===0 && !chatHintDismissed`로 변경했다(기존 `todayRecordCount===0` 조건 제거). 이미 기록이 있는 유저에게는 오늘 기록이 없어도 뜨지 않는다.
- `ChatComposerFilled`에 `onDismissHint` prop을 추가해 힌트 우측에 48×48 닫기 버튼(`close` 아이콘, `aria-label="힌트 닫기"`)을 표시한다. 누르면 즉시 닫히고 `localStorage` `healstory.chat_hint.dismissed='1'`을 저장해 재진입·새로고침에도 다시 뜨지 않는다.
- `healthcard` 모드 힌트(`복용 중인 약, 알레르기, 진단·부작용`)는 닫기 버튼 없이 기존대로 유지한다.

## 4) 홈·건강카드·MY 상단 빈 `settings` 아이콘 제거

### 수정 (`src/components/TopAppBar.tsx`, `src/App.tsx`)
- `TopAppBar`에 `hideAction?: boolean`, `actionLabel?: string`을 추가했다. 기본값(`hideAction=false`)에서는 기존처럼 Root가 `settings`를 그려 다른 컴포넌트·디자인시스템 페이지 호환을 유지한다.
- 메인 `TopAppBar`는 `hideAction={screen!=='calendar'}`로 캘린더에만 `tune`(`actionLabel="카테고리 필터"`)을 남기고 홈·건강카드·MY의 우측 액션 버튼을 렌더하지 않는다.

## 검증

- `node build.cjs`: 성공.
- `npm test`: 전체 PASS. `tests/uiHintsUi.cjs` 추가, `package.json` `test:ui`에 포함.
  - 기록 있는 유저: FAB 힌트 없음, 채팅 첫 기록 힌트 없음, 내 데이터 관리에서 기기 기록을 모두 삭제해도 FAB 힌트를 다시 띄우지 않음.
  - 온보딩 4초 체류 → 기기 저장 선택 → 메인 진입 시점부터 힌트 `shown` 및 `fab_hint.seen='1'` 기록, 약 3.2초 뒤 `fading`(opacity 0, `opacity 0.6s ease`), 종료 후 렌더 제거, 새로고침·탭 전환 시 미노출.
  - 캘린더: 접힘 3개/펼침 5개, `aria-pressed`, 48px 래퍼·32px 외형·8px 라운드·16px 라벨(`9999` 제거), `tune` 토글.
  - 채팅: 기록 0건 유저에게만 힌트 + 48px 닫기 버튼 → 즉시 닫힘 + `chat_hint.dismissed='1'` → 재진입·재방문 미노출. 기록 있는 유저·healthcard 모드 동작 확인.
  - 상단바: 홈·건강카드·MY에 `설정`/`settings` 없음, 캘린더 `카테고리 필터`/`tune` 존재, 기본 `TopAppBar`(Root)는 `설정` 유지, `hideAction` 시 버튼 0개.
- `npx tsc --noEmit`: 기존 오류만 존재(새 오류 없음).

### 프로덕션 실브라우저 확인 (1920 뷰포트, 앱 셸 390px 고정)
- 첫 방문 상태의 다른 오리진(`https://health-record-app-git-main-lena18.vercel.app`, 같은 `main` 배포)에서 온보딩 → 기기 저장 선택 → 홈 진입: 상단 우측 아이콘 없음, FAB 위 `기억나는 내용을 남겨보세요` 노출 확인. 잠시 뒤 같은 페이지에서 문구 없음 확인, 새로고침 후에도 없음.
- 같은 오리진 캘린더: `check 전체`(pressed), `circle 일상·증상`, `circle 여성 건강` 1줄 + 상단 `tune`(카테고리 필터). `tune`으로 펼치면 `치과·교정`, `검사·치료` 2줄째 표시, 다시 누르면 접힘. `일상·증상` 선택 시 pressed 상태 변경 및 상세 `일상·증상 · 기록 0개` 반영.
- 같은 오리진 채팅: `오늘의 첫 기록을 해보세요` + `힌트 닫기`(X) 노출 → 닫기 → 즉시 사라짐 → 새로고침 후 채팅 재진입 시 미노출. 건강카드·MY 상단 `설정` 없음.
- 프로덕션 메인 오리진(`https://health-record-app-three.vercel.app`, 기존 기록 7건 보유): 홈 `설정` 없음·FAB 힌트 없음, 채팅을 열어도 `오늘의 첫 기록을 해보세요` 미노출, 캘린더에서 `CategoryFilter` 5개·`tune` 토글 정상.
- 스크린샷: `downloads/healstory-ui-fix-verify/`(`healstory-fab-hint-first-visit-390-2026-12-19-144356.png`, `healstory-calendar-categoryfilter-collapsed-390-2026-12-19-144417.png`, `healstory-calendar-categoryfilter-expanded-390-2026-12-19-144429.png`, `healstory-chat-first-record-hint-390-2026-12-19-144445.png`).

### 확인하지 못한 것 / 참고
- 실브라우저에서 페이드 전환(0.6초)의 중간 프레임은 정지 화면 캡처로 직접 검증하지 못했다(노출 → 사라짐은 확인, `opacity` 전환 스타일과 3.2초/3.8초 단계는 jsdom 테스트로 확인).
- Figma 파일의 Trash / History 보관본 갱신은 이 환경에서 Figma 편집 권한이 없어 하지 않았다. 코드는 Figma 등록 `CategoryFilter`(99:26) 컴포넌트를 그대로 사용하며, 디자인 규칙은 `design.md`에 기록했다.
