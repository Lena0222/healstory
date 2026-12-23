# 건강카드 가족력·알레르기 세분화 + AI 온보딩 2단계 유도 (2026-12-16)

## 커밋

| 해시 | 내용 |
|---|---|
| `8673bca` | feat: 건강카드 가족력·알레르기 유형 확장, AI 온보딩 2단계 유도 질문 |
| `382cc98` | test: 건강카드 온보딩 UI 통합 테스트(jsdom) 추가 |

둘 다 `main` 푸시 → Vercel 배포 `success`, 프로덕션 번들(`/app.js`)에 `familyHistory` 반영 확인.

## 변경 요약

- **데이터 모델**: `HealthCard`에 `familyHistory: string[]` 추가(`src/lib/healthCardFormat.ts`, `src/lib/healthCards.ts`, `src/lib/gemini.ts`, `src/lib/database.types.ts`).
- **Supabase 컬럼 호환 방어**: `family_history` 컬럼이 아직 없어도(`42703` / `PGRST204` / schema cache 오류) 기존 `medications,allergies,conditions`만으로 조회·저장을 재시도하고, 가족력은 localStorage `healstory.health_card.family_history`에 항상 백업·병합한다.
- **편집 시트 UI**: 알레르기 유형 칩(`급성`, `지연성`, `피부·성분`, `약물·음식`, 미선택 시 일반) → `[급성] 새우`, `[지연성] 유제품`, `[피부] 나이아신아마이드` 형식으로 저장·표시. 가족력 섹션/placeholder(`예: 부 - 고혈압, 모 - 당뇨`) 추가.
- **건강카드 탭·온보딩 미리보기**: `가족력` 그룹 추가, 알레르기 태그를 굵게 구분 표시.
- **AI 온보딩 2단계 유도(`/api/health-card`)**:
  - 1차 답변 → 추출분을 `partial`로 보관하고 `done:false`와 유도 질문(`question`) 반환(프리뷰로 넘어가지 않음).
  - 유도 질문 예시: 알레르기 세부(급성·지연성, 피부·화장품 성분), 가족력(집안 내력).
  - 2차 답변 → `previous`와 합쳐 `done:true` 최종 카드 반환. `없어요/됐어요/이대로 저장/그냥 저장`이면 1차 내용 그대로 최종.
  - 1차 답변만으로 알레르기 세부(태그 또는 유형 언급)와 가족력(추출 또는 '없음')까지 답했으면 유도 질문 생략.
  - 서버가 이전 추출분과 모델 응답을 합치고(중복 제거, 알레르기 유형 정정), `[피부·성분]`→`[피부]` 등 태그를 정규화.

## 검증

- `npx tsc --noEmit`: 기존 오류 58건 → 57건(이번 수정으로 새 오류 0, `healthCards.ts` 기존 오류 1건 해소).
- `node build.cjs`: 성공.
- `npm test` (모두 통과):
  - `tests/model.cjs`
  - `tests/healthCard.cjs` — 유형 칩·태그 표기·목록 정규화·컬럼 오류 판별
  - `tests/healthCardApi.cjs` — `/api/health-card` 1차 유도/2차 병합/없음·끝 스킵/태그 정규화 (모델 fetch 모킹)
  - `tests/healthCardsApi.cjs` — 기기 저장, `family_history` 조회·병합, `42703`/`PGRST204` fallback, localStorage 백업 (supabase 모킹)
  - `tests/healthCardOnboardingUi.cjs` — jsdom + React로 App 온보딩 UI 통합 검증(1차 유도 질문·프리뷰 아님 → 2차 병합 프리뷰 → 저장 upsert·백업)
- 프로덕션 실브라우저(원격 Chrome, 게스트/기기 모드): 편집 시트에서 유형 칩으로 `[급성] 새우`, `[지연성] 유제품`, `[피부] 나이아신아마이드`, 미선택 `복숭아`, 가족력 `부 - 고혈압`, `모 - 당뇨` 추가 → 새로고침 후에도 유지·카드에 표시 확인.
- 프로덕션 `/api/health-card` 실 Gemini 호출: 1차 답변 → `done:false` 유도 질문, 2차 답변 → `done:true` 병합(`[급성] 새우`, `[지연성] 유제품`, `[피부] 나이아신아마이드`, `모 - 당뇨`), `없어요` 2차 → 1차 내용 유지, 알레르기 세부+가족력 동시 1차 답변 → 유도 질문 생략 확인.

## Supabase SQL Editor에서 실행할 것 (지현 님)

```sql
alter table public.health_cards add column if not exists family_history jsonb not null default '[]'::jsonb;
```

컬럼 추가 전에도 앱은 기존 컬럼 + localStorage 백업으로 정상 저장·조회되며, 위 SQL 실행 후에는 가족력이 계정(클라우드)에도 함께 저장된다.
