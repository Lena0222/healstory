-- 힐스토리(healstory) 기간 기록(end_date) — records 테이블 컬럼 추가
-- Supabase 대시보드 → SQL Editor 에서 실행하세요.
--
-- 바뀌는 것
-- - public.records 에 end_date 컬럼을 추가한다. date(시작일) ~ end_date(종료일) 기간 기록을 한 행으로 저장한다.
--   예: "1일부터 3일까지 생리했어" → date = 2026-12-01, end_date = 2026-12-03
-- - end_date 는 기존 date 컬럼과 **같은 타입**으로 추가한다(date/text 어느 쪽이든 information_schema 로 확인해 맞춘다).
-- - 기간이 아닌 하루짜리 기록은 end_date 가 null 이다.
--
-- 안전하게 다시 실행할 수 있는(if not exists) 변경이다. 기존 행은 그대로 두며(end_date 는 null),
-- 기존 records 테이블의 RLS 정책도 바꾸지 않는다.
-- 이 SQL을 실행하기 전에도 앱은 end_date 없는 기존 기록으로 정상 동작한다.
-- (기간 기록을 새로 저장하거나 수정할 때만 이 컬럼이 필요하다. 실행 직후 스키마 캐시 반영을 위해 아래 notify 를 함께 실행한다.)

do $$
declare
  date_type text;
begin
  -- public.records.date 컬럼의 실제 타입을 그대로 읽는다(예: date, text, character varying(10)).
  select pg_catalog.format_type(a.atttypid, a.atttypmod)
    into date_type
  from pg_catalog.pg_attribute a
  join pg_catalog.pg_class c on c.oid = a.attrelid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'records'
    and a.attname = 'date'
    and a.attnum > 0
    and not a.attisdropped;

  if date_type is null then
    raise exception 'public.records.date 컬럼을 찾을 수 없습니다. records 테이블 구조를 먼저 확인해 주세요.';
  end if;

  -- date 와 같은 타입으로 end_date 를 추가한다(이미 있으면 아무 일도 하지 않는다).
  execute format('alter table public.records add column if not exists end_date %s', date_type);
end $$;

-- 기존 records 테이블의 RLS(본인 행만 select/insert/update/delete)는 컬럼 추가로 바뀌지 않는다.
-- 컬럼 추가 여부와 타입 확인용(참고) — date 와 end_date 의 data_type 이 같아야 한다.
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'records'
  and column_name in ('date', 'end_date')
order by column_name;

-- PostgREST 스키마 캐시 갱신(컬럼 추가 직후 404/PGRST204 가 나면 잠시 뒤 자동 반영되며, 즉시 반영이 필요하면 아래를 실행)
notify pgrst, 'reload schema';
