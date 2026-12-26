-- 힐스토리(healstory) AI 일일 사용량 상한 — 계정당(채팅 50 · 음성 50 · 건강카드 15) + 서비스 전체 하루 1,000회
-- Supabase 대시보드 → SQL Editor 에서 실행하세요.
--
-- 바뀌는 것
-- - public.ai_usage_daily 테이블: (user_id, usage_date, kind) 별 사용 횟수를 KST 날짜 기준으로 저장한다.
--   · kind 허용값: 'chat' | 'transcribe' | 'health_card'
--   · 날짜는 매 요청 시 (now() at time zone 'Asia/Seoul')::date 로 계산하므로 매일 00:00 KST에 자동으로 새 날짜가 된다.
-- - public.ai_usage_exempt 테이블: 테스트/관리자 계정 한도 면제 명단. 여기 등록된 계정은 개인 50회·전체 1,000회
--   상한을 받지 않는다(무제한, unlimited: true). 사용 횟수(count)는 계속 기록되어 오늘 몇 번 썼는지 볼 수 있다.
--   비로그인 차단(401)과 분당 20회 rate limit은 면제 계정에도 그대로 적용된다.
--   면제 행은 클라이언트가 넣을 수 없다(쓰기 정책 없음) — Supabase SQL Editor(관리자)에서만 관리한다.
-- - RLS: 로그인 사용자는 본인 행의 SELECT만 가능하다. 클라이언트가 직접 INSERT/UPDATE/DELETE 할 정책은 두지 않는다.
--   → 사용량 증가는 SECURITY DEFINER RPC(increment_ai_usage)로만 일어나므로 클라이언트가 사용량을 0으로 되돌릴 수 없다.
-- - RPC(모두 authenticated 전용, anon·public 실행 권한 회수):
--   · public.get_my_ai_usage_today()      : 오늘(KST) 본인 chat/transcribe/health_card 사용량 + 한도 + 남은 횟수(면제면 unlimited: true)
--   · public.check_ai_usage(p_kind)       : Gemini 호출 전 사전 차단용. 계정당 한도·전체 한도 확인(차감 없음)
--   · public.increment_ai_usage(p_kind)   : Gemini 응답이 성공했을 때만 +1 차감
-- - 한도는 RPC 안에 고정되어 있다(chat 50 · transcribe 50 · health_card 15 · 전체 1000).
--   클라이언트가 한도를 인자로 넘길 수 없게 해서 임의로 상한을 풀 수 없도록 했다.
-- - 한 번의 upsert(+1)와 전체 합산 확인은 같은 트랜잭션 안에서 날짜별 advisory lock 으로 직렬화한다.
--
-- 안전하게 다시 실행할 수 있는(if not exists / create or replace / drop policy if exists) 변경이다.
-- 기존 테이블·정책은 바꾸지 않는다. 이 SQL을 실행하기 전에는 서버 AI API가 503으로 차단된다(fail-closed).

create table if not exists public.ai_usage_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null,
  kind text not null check (kind in ('chat', 'transcribe', 'health_card')),
  count integer not null default 0 check (count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date, kind)
);

alter table public.ai_usage_daily enable row level security;

-- 직접 쓰기 권한은 주지 않는다. 읽기도 본인 행 SELECT만 허용한다(RLS 정책).
revoke all on table public.ai_usage_daily from anon;
revoke insert, update, delete, truncate on table public.ai_usage_daily from authenticated;
grant select on table public.ai_usage_daily to authenticated;

drop policy if exists "ai_usage_daily_select_own" on public.ai_usage_daily;
create policy "ai_usage_daily_select_own"
  on public.ai_usage_daily
  for select
  to authenticated
  using (auth.uid() = user_id);

-- ── 테스트/관리자 계정 한도 면제 명단 ─────────────────────────────
create table if not exists public.ai_usage_exempt (
  user_id uuid primary key references auth.users(id) on delete cascade,
  note text,
  created_at timestamptz not null default now()
);

alter table public.ai_usage_exempt enable row level security;

-- 본인 행 select만 허용 (insert/update/delete 정책 없음 — Supabase SQL Editor에서만 관리!)
revoke all on table public.ai_usage_exempt from anon;
revoke insert, update, delete, truncate on table public.ai_usage_exempt from authenticated;
grant select on table public.ai_usage_exempt to authenticated;

drop policy if exists "ai_usage_exempt_select_own" on public.ai_usage_exempt;
create policy "ai_usage_exempt_select_own"
  on public.ai_usage_exempt
  for select
  to authenticated
  using (auth.uid() = user_id);

-- ── 오늘(KST) 본인 AI 사용량 조회 ────────────────────────────────
create or replace function public.get_my_ai_usage_today()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_chat integer := 0;
  v_transcribe integer := 0;
  v_health_card integer := 0;
  v_unlimited boolean := false;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select exists (select 1 from public.ai_usage_exempt where user_id = uid)
    into v_unlimited;

  select
    coalesce(sum(count) filter (where kind = 'chat'), 0),
    coalesce(sum(count) filter (where kind = 'transcribe'), 0),
    coalesce(sum(count) filter (where kind = 'health_card'), 0)
  into v_chat, v_transcribe, v_health_card
  from public.ai_usage_daily
  where user_id = uid
    and usage_date = v_today;

  return jsonb_build_object(
    'date', to_char(v_today, 'YYYY-MM-DD'),
    'unlimited', v_unlimited,
    'chat', jsonb_build_object(
      'used', v_chat, 'limit', 50, 'unlimited', v_unlimited,
      'remaining', case when v_unlimited then null else greatest(50 - v_chat, 0) end),
    'transcribe', jsonb_build_object(
      'used', v_transcribe, 'limit', 50, 'unlimited', v_unlimited,
      'remaining', case when v_unlimited then null else greatest(50 - v_transcribe, 0) end),
    'health_card', jsonb_build_object(
      'used', v_health_card, 'limit', 15, 'unlimited', v_unlimited,
      'remaining', case when v_unlimited then null else greatest(15 - v_health_card, 0) end)
  );
end;
$$;

-- ── 사전 차단: Gemini 호출 전에 상한 확인(차감 없음) ────────────────
create or replace function public.check_ai_usage(p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_limit integer;
  v_used integer := 0;
  v_global_used integer := 0;
  v_global_limit constant integer := 1000;
  v_unlimited boolean := false;
  v_reason text := 'ok';
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  v_limit := case p_kind
    when 'chat' then 50
    when 'transcribe' then 50
    when 'health_card' then 15
    else null
  end;
  if v_limit is null then
    raise exception 'invalid kind: %', p_kind using errcode = '22023';
  end if;

  select exists (select 1 from public.ai_usage_exempt where user_id = uid)
    into v_unlimited;

  select coalesce(sum(count), 0)
    into v_used
  from public.ai_usage_daily
  where user_id = uid
    and usage_date = v_today
    and kind = p_kind;

  select coalesce(sum(count), 0)
    into v_global_used
  from public.ai_usage_daily
  where usage_date = v_today;

  -- 면제 계정은 개인 한도·전체 한도에 걸리지 않는다(사용 횟수만 기록).
  if v_unlimited then
    v_reason := 'ok';
  elsif v_used >= v_limit then
    v_reason := 'user_limit';
  elsif v_global_used >= v_global_limit then
    v_reason := 'global_limit';
  end if;

  return jsonb_build_object(
    'allowed', v_reason = 'ok',
    'reason', v_reason,
    'kind', p_kind,
    'unlimited', v_unlimited,
    'used', v_used,
    'limit', v_limit,
    'remaining', case when v_unlimited then null else greatest(v_limit - v_used, 0) end,
    'global_used', v_global_used,
    'global_limit', v_global_limit,
    'global_remaining', case when v_unlimited then null else greatest(v_global_limit - v_global_used, 0) end,
    'date', to_char(v_today, 'YYYY-MM-DD')
  );
end;
$$;

-- ── 성공 후 차감: Gemini 응답이 성공했을 때만 +1 ────────────────────
create or replace function public.increment_ai_usage(p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_limit integer;
  v_used integer := 0;
  v_new_used integer := 0;
  v_global_used integer := 0;
  v_global_limit constant integer := 1000;
  v_unlimited boolean := false;
  v_incremented boolean := false;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  v_limit := case p_kind
    when 'chat' then 50
    when 'transcribe' then 50
    when 'health_card' then 15
    else null
  end;
  if v_limit is null then
    raise exception 'invalid kind: %', p_kind using errcode = '22023';
  end if;

  -- 같은 날의 차감 요청을 직렬화해 동시 요청이 계정당·전체 상한을 넘기지 않게 한다.
  perform pg_advisory_xact_lock(hashtext('ai_usage_daily:' || to_char(v_today, 'YYYY-MM-DD')));

  select exists (select 1 from public.ai_usage_exempt where user_id = uid)
    into v_unlimited;

  select coalesce(sum(count), 0)
    into v_used
  from public.ai_usage_daily
  where user_id = uid
    and usage_date = v_today
    and kind = p_kind;

  select coalesce(sum(count), 0)
    into v_global_used
  from public.ai_usage_daily
  where usage_date = v_today;

  -- 면제 계정은 한도와 무관하게 횟수만 계속 기록한다. 일반 계정은 한도 안에서만 +1.
  if v_unlimited or (v_used < v_limit and v_global_used < v_global_limit) then
    insert into public.ai_usage_daily as u (user_id, usage_date, kind, count, updated_at)
    values (uid, v_today, p_kind, 1, now())
    on conflict (user_id, usage_date, kind)
    do update set count = u.count + 1, updated_at = now();

    select coalesce(sum(count), 0)
      into v_new_used
    from public.ai_usage_daily
    where user_id = uid
      and usage_date = v_today
      and kind = p_kind;

    select coalesce(sum(count), 0)
      into v_global_used
    from public.ai_usage_daily
    where usage_date = v_today;

    v_incremented := true;
  else
    v_new_used := v_used;
  end if;

  return jsonb_build_object(
    'incremented', v_incremented,
    'kind', p_kind,
    'unlimited', v_unlimited,
    'used', v_new_used,
    'limit', v_limit,
    'remaining', case when v_unlimited then null else greatest(v_limit - v_new_used, 0) end,
    'global_used', v_global_used,
    'global_limit', v_global_limit,
    'global_remaining', case when v_unlimited then null else greatest(v_global_limit - v_global_used, 0) end,
    'date', to_char(v_today, 'YYYY-MM-DD')
  );
end;
$$;

-- ── 실행 권한: authenticated 전용 (anon·public 회수) ───────────────
revoke all on function public.get_my_ai_usage_today() from public;
revoke all on function public.get_my_ai_usage_today() from anon;
grant execute on function public.get_my_ai_usage_today() to authenticated;

revoke all on function public.check_ai_usage(text) from public;
revoke all on function public.check_ai_usage(text) from anon;
grant execute on function public.check_ai_usage(text) to authenticated;

revoke all on function public.increment_ai_usage(text) from public;
revoke all on function public.increment_ai_usage(text) from anon;
grant execute on function public.increment_ai_usage(text) to authenticated;

-- ── 테스트 계정 무제한 등록 (소유자 테스트 계정) ──────────────────
-- 이메일이 없으면 0행 삽입이라 안전하고, 다시 실행해도 on conflict do nothing 으로 멱등이다.
-- 다른 테스트 계정을 추가하려면 아래 이메일만 바꿔 실행하면 된다.
insert into public.ai_usage_exempt (user_id, note)
select id, 'owner test account'
from auth.users
where lower(email) = lower('jgim53722@gmail.com')
on conflict (user_id) do nothing;

-- PostgREST 스키마 캐시 갱신(새 테이블·함수가 바로 보이도록)
notify pgrst, 'reload schema';

-- 확인용: AI 사용량 함수 3개·실행 권한(authenticated만)과 면제 계정 등록 현황 확인
select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef as security_definer, p.proacl as privileges
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('get_my_ai_usage_today', 'check_ai_usage', 'increment_ai_usage')
order by p.proname;
