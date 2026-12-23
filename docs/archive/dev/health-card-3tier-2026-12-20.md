# 건강카드 3단 구조 — 기본 확장 · 과별 건강카드 · 내 진료 기록 (2026-12-20)

## 커밋

| 해시 | 내용 |
|---|---|
| `62efc47` | feat: 건강카드 3단 구조 — 기본 확장(과거 복용약·영양제·예방접종), 과별 건강카드, 치료 이력 + AI 추출·컬럼 fallback |

`main` 푸시 → Vercel 프로덕션 배포 완료(`/app.js`에 `data-hc-section` 반영 확인).

## 변경 요약

### 1. 3단 구조 (건강카드 탭)
1. **기본 건강카드** — 기존 4항목(현재 복용 중인 약·알레르기·진단·부작용·가족력) + 확장 3항목(**과거 장기복용 약**, **자주 먹는 영양제**, **예방접종 이력**).
   - 보기 화면: 값이 있는 확장 항목은 모두 칩으로 표시, 비어 있으면 `+ 과거 장기복용 약 · 영양제 · 예방접종 이력 추가` 컴팩트 버튼으로 편집 화면 바로 열기.
   - `기본 건강 정보 수정하기` 오버레이: 기존 4항목과 같은 칩 추가·삭제 편집칸 3개 추가(과거 장기복용 약 `예: 갑상선 저하증 - 씬지로이드 (2년)`, 영양제 `예: 유산균, 비타민D, 오메가3`, 예방접종 `예: 가다실9 접종, 독감`). 최하단 `저장하기` → `저장이 완료됐어요`.
2. **과별 건강카드** (새 섹션, 기본 건강카드 바로 아래) — `치과·교정`, `여성 건강`, `갑상선·내분비`, `피부·기타`, `검사·치료` 등 과별 상시 이력 태그.
   - 각 과 카드에 `편집` 버튼, 섹션 하단 `+ 과별 카드 추가·편집` 버튼 → 바텀시트에서 과 선택(카테고리 목록 + 추천 진료과 + `다른 과 직접 입력`), 빠른 추천 칩(치과: 임플란트 개수·교정 치료 기간·사랑니 제거 / 여성 건강: 가다실 접종·피임약 장기복용 이력 등) 누르면 바로 추가, 직접 입력 추가, × 삭제, `저장하기`.
3. **내 진료 기록** — 기존 과별 `N건` 요약 행 → 클릭 시 연도·월별 팝업 그대로 유지.

### 2. 데이터 모델·Supabase 호환
- `HealthCard`: `pastMedications`, `supplements`, `vaccinations` (`string[]`), `specialtyCards` (`Record<string, string[]>`).
- `docs/supabase-health-cards-v2.sql`: `past_medications` / `supplements` / `vaccinations` (`jsonb not null default '[]'::jsonb`), `specialty_cards` (`jsonb not null default '{}'::jsonb`)를 `add column if not exists`로 추가.
- **컬럼 추가 전에도 안 깨짐**: 조회는 v2 8컬럼 → `family_history` 포함 4컬럼 → 기본 3컬럼 순으로 fallback(`42703`·`PGRST204`), 저장은 v2 전체 → `family_history` 포함 → 기본 3컬럼 순으로 재시도. 확장 필드는 사용자별 localStorage `healstory.health_card.ext.<userId>`(게스트 `healstory.health_card.ext`)에 항상 백업하고 서버 값과 중복 없이 병합.
- `isEmptyCard`가 확장 필드·과별 카드까지 반영.

### 3. AI 추출
- `api/health-card.js`: 시스템 프롬프트에 `pastMedications`(목적-약명(기간)), `supplements`, `vaccinations`, `specialtyCards`(과별 상시 이력 객체) 추출 규칙 추가, 유도 질문에 2개 불릿 추가. 응답은 기존 4항목 그대로 두고 확장 필드는 값이 있을 때만 덧붙여 하위 호환 유지. 서버가 previous와 과별 카드까지 병합.
- `api/chat.js`: SYSTEM·PAST_SYSTEM에 건강카드 확장 필드 해설(영양제·예방접종·과거 장기복용 약·치과/산부인과 상시 이력 이해, 요약 참고, 상시 이력 중복 기록 생성 금지) 추가, context 안내 문구 보강.
- `src/lib/gemini.ts`: 확장 필드가 응답에 있을 때만 extraction 결과에 실어 기존 `previous` 페이로드 형태 유지. 건강카드 온보딩 미리보기에 확장 항목 행 표시.

## 검증

- `node build.cjs`: 성공.
- `npm test` 전체 PASS:
  - `tests/healthCard.cjs` — 과별 카드 정규화·추천 힌트·v2 컬럼 오류 판별
  - `tests/healthCardApi.cjs` — 확장 필드 추출·병합, 과별 카드 정규화·병합, 확장 필드 없을 때 기존 응답 형식 유지
  - `tests/healthCardsApi.cjs` — v2 조회·병합, `42703`/`PGRST204` 3단 fallback, 저장 재시도, 사용자별 확장 백업
  - `tests/healthCardExtUi.cjs` (신규) — 3단 순서, 기본 확장 편집 저장, 과별 카드 선택·추천 칩·직접 입력·삭제·직접 과 추가·저장, 기록 팝업
  - `tests/chatApi.cjs` — SYSTEM/PAST_SYSTEM 확장 필드 안내
  - `tests/sqlDocs.cjs` — `docs/supabase-health-cards-v2.sql` 컬럼 정의 검증
- 프로덕션 실브라우저(원격 Chrome, 게스트/기기 모드): 3단 렌더 확인 → 기본 건강 정보 수정에서 과거 장기복용 약 `갑상선 저하증 - 씬지로이드 (2년)`, 영양제 `유산균`, 예방접종 `가다실9 접종` 추가·저장(`저장이 완료됐어요`) → 과별 건강카드 치과·교정(`임플란트 개수`, `교정 치료 2년`) + 여성 건강(`가다실 접종`, 추천 칩) 저장 → 편집에서 `교정 치료 2년` 삭제·저장 → 내 진료 기록 `치과·교정 1건` 팝업(2026년 11월) 확인 → 새로고침 후에도 확장 항목·과별 카드 2개 유지 확인.
- 로그인(클라우드) 모드 실측은 하지 않음: Supabase `health_cards` v2 컬럼은 `docs/supabase-health-cards-v2.sql` 실행 전까지 fallback(기존 컬럼 + 사용자별 localStorage 백업)으로 동작하며, 이 경로는 단위 테스트로 검증.

## Supabase SQL Editor에서 실행할 것 (지현 님)

`docs/supabase-health-cards-v2.sql` 파일 내용:

```sql
alter table public.health_cards
  add column if not exists past_medications jsonb not null default '[]'::jsonb,
  add column if not exists supplements jsonb not null default '[]'::jsonb,
  add column if not exists vaccinations jsonb not null default '[]'::jsonb,
  add column if not exists specialty_cards jsonb not null default '{}'::jsonb;
```

실행 전에도 앱은 기존처럼 동작하고(확장 필드는 이 기기의 사용자별 백업에 저장·병합), 실행 후에는 확장 필드·과별 카드가 계정(클라우드)에도 함께 저장된다.
