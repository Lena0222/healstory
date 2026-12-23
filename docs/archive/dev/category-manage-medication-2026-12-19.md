# 캘린더 카테고리 관리(삭제·터치이동·저장) 및 복용약 루틴/간헐 연동 (2026-12-19)

## 커밋

| 해시 | 내용 |
|---|---|
| `f627311` | feat: 캘린더 카테고리 삭제·터치/포인터 순서이동·저장 및 복용약 루틴/간헐 추출·건강카드 연동 |

`main` 푸시 → Vercel 자동 배포 성공(`f627311` `Vercel: success`, 배포 `https://vercel.com/lena18/health-record-app/4z6kmwMZS5tpQQXqNFSatNbFBbTd`, 프로덕션 `https://health-record-app-three.vercel.app`). 직전 커밋 `d0e9854`(Gemini 음성인식 `/api/transcribe`·채팅 마이크 MediaRecorder)도 프로덕션에 반영되어 있는 것을 함께 확인했다.

## 변경 내용

### 묶음 A — 캘린더 카테고리 관리 바텀시트 (`src/App.tsx`)

1. **안내 문구**: `본인의 순서를 관리해요` → **`카테고리를 추가하고 순서를 바꿀 수 있어요`**.
2. **카테고리 삭제**:
   - 각 행 오른쪽에 삭제 버튼(`delete_outline` 아이콘, 44×48px 터치 영역, `aria-label="${cat.name} 삭제"`, `data-cat-delete`).
   - 최소 1개 유지: 마지막 1개일 때 삭제를 막고 스낵바 `카테고리는 최소 1개는 남겨 두어야 해요.` 표시.
   - 삭제 시 `"${cat.name}" 카테고리를 삭제했어요.` 스낵바. 현재 선택된 `calCat`이 삭제되면 `'전체'`로 리셋. 기존 기록의 `r.category` 값·`CAT_COLORS` fallback은 그대로 두어 캘린더/상세가 깨지지 않는다.
   - 스낵바가 바텀시트(z-index 51)에 가리지 않도록 `Snackbar` z-index를 50 → 95로 올렸다(채팅 오버레이 위에서도 보임).
3. **포인터/터치 드래그 순서 이동**:
   - HTML5 `draggable`·`onDragStart`·`onDragOver`·`onDrop` 제거 → `onPointerDown/Move/Up/Cancel`으로 교체(PC 마우스·모바일 터치 공통).
   - 우측 `drag_indicator` 핸들(`data-drag-handle`, `aria-label="${cat.name} 순서 이동"`)은 pointerdown 즉시 드래그, 행을 꾹 누르면(250ms 롱프레스) 드래그 시작. 짧은 탭·스와이프는 순서를 바꾸지 않는다.
   - 드래그 중인 행에 강조 스타일(`background: var(--color-primary-container)`, `box-shadow: 0 6px 18px rgba(0,0,0,0.18)`, `transform: scale(1.02) translateY(-2px)`, `z-index: 2`, `cursor: grabbing`)과 `touch-action: none`, `user-select: none`, `data-dragging="true"`. 이웃 행의 중심선을 넘을 때마다 한 칸씩 자리를 바꾼다.
   - `setPointerCapture`(가능한 환경) + `document` pointerup/pointercancel 리스너로 시트 밖으로 나가도 드래그 종료. 시트를 닫거나 카테고리를 삭제하면 드래그 상태를 정리한다.
4. **영구 저장·캘린더 반영**:
   - `catList` 초기값을 `loadCatList()`로 `localStorage['healstory.categories']`에서 복원(깨진 값이면 기본 목록). `catList` 변경 시마다 `useEffect`로 저장.
   - `catList` 상태를 캘린더 상단 `CategoryFilter`가 그대로 읽으므로 순서 변경·추가·삭제가 즉시 반영되고 새로고침 후에도 유지된다.

### 묶음 B — 복용약 루틴/간헐 구분·일정 등록 연동 (`api/chat.js`, `src/lib/medication.ts`, `src/App.tsx`)

1. **AI 프롬프트 (`api/chat.js`)** — `SYSTEM`·`PAST_SYSTEM` 공통 `MED_RULES`:
   - 진료·일정·증상 기록에 복용·처방 약이 언급되면 `new_medications: [{ "name": "약이름", "frequency": "routine" | "occasional" }]`로 추출(없으면 `[]`).
   - `routine`(라벨 `[루틴]`): 매일/꾸준히 먹는 약(혈압약, 갑상선약, 당뇨약, 매일 먹는 영양제, 장기 처방약). `occasional`(라벨 `[간헐]`): 아플 때만/단기/필요 시(진통제, 두통약, 항생제 3일치, 감기약, 알레르기약).
   - 문맥이 분명하면 바로 추출(`"두통 있어서 타이레놀 먹음"` → occasional, `"매일 먹는 혈압약 처방받음"` → routine). 전혀 알 수 없으면 한 번 가볍게 묻는다(`"말씀하신 약은 매일 드시는 루틴 약인가요, 필요할 때만 드시는 약인가요?"`).
   - `body`에도 복용·처방 약 정보를 자연스럽게 포함해 기록 상세에서 어떤 약 관련 기록인지 한눈에 보이게 한다.
2. **응답 방어 (`api/chat.js`)**:
   - `new_medications`를 `normalizeNewMedications`로 항상 `[{name, frequency}]`로 정규화(구버전 문자열 배열, `[루틴]`/`[간헐]` 라벨, 한글 frequency, 누락 시 키워드 추정).
   - 추출 대상(`extracted` 또는 `items` 1건)의 `body`에 약 이름이 없으면 `"[복용약] 혈압약(루틴), 타이레놀(간헐)"` 줄을 덧붙이고, 기존 `[복용약]` 줄은 교체한다.
3. **프론트엔드 (`src/lib/medication.ts`, `src/App.tsx`)**:
   - `parseNewMedications`·`formatMedicationEntry`·`parseMedicationEntry`·`isMedNameInCard`·`appendMedicationNote` 순수 함수 모듈 추가.
   - `newMedSuggestion` 상태를 `{name, frequency}[]`로 확장(문자열 배열 응답도 파싱 호환). 미리보기 생성 시 기록 `body`에 `[복용약] ...` 줄을 보강하고 저장 직전 한 번 더 반영.
   - 미리보기 아래 `복용약 카드에 추가할까요?` 영역: 약마다 `[루틴]`(primary 채움) / `[간헐]`(테두리) 배지 버튼을 탭해 빈도를 토글(토글 시 기록 body의 `[복용약]` 줄도 갱신), `추가` 버튼으로 `healthCard.medications`에 `"[루틴] 약이름"` / `"[간헐] 약이름"` 저장(같은 이름이 이미 있으면 중복 저장 안 함·이미 카드에 있는 약은 제안에서 숨김), `괜찮아요`로 제안 닫기.
   - 건강카드 탭의 현재 복용 중인 약 칩과 `기본 건강 정보` 수정 화면에서 `[루틴]`/`[간헐]` 접두사를 배지 + 이름으로 표시(접두사 없는 기존 항목은 그대로). 건강카드 온보딩 미리보기에서도 `[루틴]/[간헐] 이름`으로 표시.

## 테스트

- `node build.cjs`: 성공(`Built local browser preview`).
- `npm test`: 전체 PASS(11개 테스트 파일). `package.json`에 `test:category`·`test:meds` 추가 후 `test`에 연결.
  - `tests/categorySheetUi.cjs`(신규): 새 안내 문구·이전 문구 미노출, 삭제 버튼 aria-label·아이콘, 선택된 `calCat` 삭제 시 `전체` 복귀·삭제 스낵바·필터 즉시 반영·localStorage 제거, 핸들 즉시 pointer 드래그로 두 칸 이동·드래그 강조(배경·그림자·transform·touchAction none)·pointerup 종료, 250ms 롱프레스 전에는 시작 안 함·이후 시작·위로 이동, 짧은 탭은 순서 유지, 최소 1개 방어 스낵바, 카테고리 추가·삭제와 저장, 리마운트(새로고침) 후 순서 유지, 깨진 저장값 기본 목록 복원.
  - `tests/chatMedsApi.cjs`(신규): `SYSTEM`·`PAST_SYSTEM`의 `new_medications` 루틴/간헐 규칙·예시·질문 문구·body 포함 규칙, 객체/문자열/한글 frequency 정규화, body `[복용약]` 줄 보강·중복 방지·기존 줄 교체, `items` 1건 경로.
  - `tests/medicationUi.cjs`(신규): 순수 함수(파싱·포맷·append), 미리보기 제안 영역·`[루틴]`/`[간헐]` 배지·토글·추가·이미 카드에 있는 약 숨김·추가 스낵바·기록 body `[복용약]` 줄(토글 반영), 건강카드 탭·기본 건강 정보 화면 배지 표시, 구버전 문자열 배열 호환, `괜찮아요`, body에 약 이름이 이미 있으면 `[복용약]` 줄 미추가.
  - `tests/uiHintsUi.cjs`: 카테고리 시트 문구·닫기 버튼 셀렉터를 새 UI에 맞게 갱신.
- `npx tsc --noEmit`: 기존 오류 57건 그대로(새 오류 없음).

### 프로덕션 실브라우저 확인 (1920 뷰포트, 앱 셸 390px 고정, `https://health-record-app-three.vercel.app`, 게스트/기기 모드)

- **① 카테고리 바텀시트**: 캘린더 → `tune` → 시트에 새 문구 `카테고리를 추가하고 순서를 바꿀 수 있어요`, 각 행 `delete_outline` 삭제 버튼·`drag_indicator` 핸들. `일상·증상` 핸들을 `치과·교정` 행으로 마우스 드래그 → 순서가 `여성 건강, 치과·교정, 일상·증상, 검사·치료`로 바뀜(캘린더 상단 필터에도 즉시 같은 순서). `치과·교정 삭제` 클릭 → 시트 위로 스낵바 `"치과·교정" 카테고리를 삭제했어요.`가 보이고 필터에서도 제거. 새로고침 후 필터 순서 `전체, 여성 건강, 일상·증상, 검사·치료`와 삭제 상태 유지 확인.
- **② 채팅 마이크 버튼(`d0e9854`)**: 채팅 열면 `음성 입력` 버튼 존재(`data-mic-button="true"`, 48×48px, `data-recording="false"`). 클릭 시 이 원격 브라우저에는 마이크 장치/권한이 없어 `마이크 권한이 필요해요` 안내 스낵바가 뜨는 것까지 확인(MediaRecorder·`getUserMedia` 경로 진입 확인). 실제 녹음·`/api/transcribe` 변환은 장치가 있는 환경에서 미검증.
- **③ 복용약 루틴/간헐 실동작(프로덕션 `/api/chat` + Gemini)**: `오늘 내과 다녀왔어요. 매일 먹는 혈압약 처방받았고 두통 있어서 타이레놀 먹었어요.` 전송 → (Gemini 503 high demand로 2회 실패 후 `다시 시도`로 성공) 미리보기 `내과 진료 및 혈압약 처방` / `일상·증상 · 다녀온 진료` / `2026년 12월 19일` / `내과`, `복용약 카드에 추가할까요?`에 `혈압약 [루틴]`, `타이레놀 [간헐]`과 각 `추가` 버튼 노출. `혈압약` 배지 탭 → `[간헐]`로 바뀌고 다시 탭 → `[루틴]` 복귀. `추가` → `[루틴] 혈압약을(를) 복용약에 추가했어요.` 스낵바와 함께 `[루틴] 혈압약`, `[간헐] 타이레놀`이 건강카드에 저장. 기록 저장 후 상세 내용은 `내과 다녀옴. 매일 복용하는 혈압약 처방받고 두통으로 타이레놀 복용함.`(AI가 body에 약 정보를 자연스럽게 포함 → `[복용약]` 줄 중복 추가 없음). 건강카드 탭에 `[루틴] 혈압약`(채움 배지)·`[간헐] 타이레놀`(테두리 배지) 칩이 기존 `타이레놀 500mg`·`지르텍`과 함께 표시되고, `기본 건강 정보` 수정 화면에서도 배지 + 이름으로 표시. 새로고침 후에도 유지.
- 스크린샷: `downloads/healstory-category-meds-verify/`(`healstory-cat-sheet-390-2026-12-19-*.png`, `healstory-cat-delete-snackbar-390-2026-12-19-*.png`, `healstory-med-preview-390-2026-12-19-*.png`, `healstory-healthcard-med-badges-top-390-2026-12-19-*.png`, `healstory-commoninfo-med-badges-390-2026-12-19-*.png`).

### 확인하지 못한 것 / 참고

- 프로덕션 실브라우저는 마우스 포인터 드래그로 검증했고, 실제 모바일 터치 롱프레스(250ms)·`setPointerCapture` 동작은 jsdom 통합 테스트(`tests/categorySheetUi.cjs`)로 검증했다. 실제 폰 터치 드래그는 사용자 기기에서 미검증.
- `[복용약]` 줄 자동 보강은 프로덕션 Gemini가 body에 약을 직접 포함해 사례가 나오지 않았고, jsdom/API 테스트로만 검증했다.
- 실브라우저 검증 중 원격 Chrome 프로필의 기기 저장 모드 localStorage에 `내과 진료 및 혈압약 처방` 기록과 건강카드 `[루틴] 혈압약`·`[간헐] 타이레놀`이 남았고, 카테고리에서 `치과·교정`이 삭제된 상태(순서 `여성 건강, 일상·증상, 검사·치료`)다. 사용자 계정(Supabase)에는 저장되지 않았다.
- 검증 중 프로덕션 `/api/chat`이 Gemini 503(high demand)으로 2회 실패(친절한 오류 팝업·`다시 시도` 동작) 후 3번째 시도에 성공했다. 이번 변경과 무관한 Gemini 응답 지연이다.
