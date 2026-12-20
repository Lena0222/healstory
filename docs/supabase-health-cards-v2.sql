-- 힐스토리(healstory) 건강카드 3단 구조 — health_cards v2 컬럼 추가
-- Supabase 대시보드 → SQL Editor 에서 실행하세요.
--
-- 바뀌는 것
-- - 기본 건강카드 확장: 과거 장기복용 약(past_medications), 자주 먹는 영양제(supplements), 예방접종 이력(vaccinations)
-- - 과별 건강카드(specialty_cards): { "치과·교정": ["임플란트 1개", "교정 치료 2년"], "여성 건강": ["가다실9 접종"] } 형태
--
-- 안전하게 다시 실행할 수 있는(if not exists) alter 문이다. 기존 행은 빈 배열/빈 객체로 채워진다.
-- 이 SQL을 실행하기 전에도 앱은 기존 4개 컬럼 + 기기(localStorage) 백업·병합으로 정상 동작한다.

alter table public.health_cards
  add column if not exists past_medications jsonb not null default '[]'::jsonb,
  add column if not exists supplements jsonb not null default '[]'::jsonb,
  add column if not exists vaccinations jsonb not null default '[]'::jsonb,
  add column if not exists specialty_cards jsonb not null default '{}'::jsonb;

-- 기존 health_cards 테이블의 RLS(본인 행만 select/insert/update)는 컬럼 추가로 바뀌지 않는다.
-- 컬럼 추가 여부와 기본값 확인용(참고)
select column_name, data_type, column_default, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'health_cards'
  and column_name in ('past_medications', 'supplements', 'vaccinations', 'specialty_cards')
order by column_name;

-- PostgREST 스키마 캐시 갱신(컬럼 추가 직후 404/PGRST204가 나면 잠시 뒤 자동 반영되며, 즉시 반영이 필요하면 아래를 실행)
notify pgrst, 'reload schema';
