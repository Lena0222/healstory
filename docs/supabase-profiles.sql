-- 힐스토리(healstory) 회원 프로필 · 아이디 중복 확인 · 아이디 찾기
-- Supabase 대시보드 → SQL Editor 에서 한 번 실행하세요.
-- 실행 전에도 앱은 user_metadata + localStorage fallback 으로 정상 동작합니다.

-- 1) profiles 테이블
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  username text unique,
  nickname text,
  terms_agreed_at timestamptz,
  sensitive_agreed_at timestamptz,
  ai_transfer_agreed boolean not null default false,
  marketing_agreed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) RLS: 본인 행만 조회·삽입·수정
alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- 3) updated_at 자동 갱신
create or replace function public.set_profiles_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_profiles_updated_at();

-- 4) 아이디 중복 확인 RPC (가입 전 비로그인 상태에서도 호출)
create or replace function public.check_username_available(target_username text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.profiles
    where lower(username) = lower(trim(target_username))
  );
$$;

-- 5) 아이디 찾기 RPC (가입한 이메일로 아이디 조회)
create or replace function public.find_username_by_email(target_email text)
returns text
language sql
security definer
set search_path = public
as $$
  select username
  from public.profiles
  where lower(email) = lower(trim(target_email))
  order by created_at asc
  limit 1;
$$;

-- 6) 실행 권한: 로그인 전(anon)에도 아이디 중복 확인·찾기를 쓸 수 있게, 다만 공개 실행은 막고 제한 부여
revoke all on function public.check_username_available(text) from public;
grant execute on function public.check_username_available(text) to anon, authenticated;

revoke all on function public.find_username_by_email(text) from public;
grant execute on function public.find_username_by_email(text) to anon, authenticated;

-- 7) (선택) 기존 회원 프로필 백필 — 이미 가입한 계정이 있다면 auth.users 메타데이터 기준으로 채워 둔다.
--    기존 회원은 가입 완료 정보가 없어도 앱에서 그대로 로그인되며, 아래는 있으면 username/닉네임 표시에 도움이 된다.
insert into public.profiles (id, email, username, nickname, terms_agreed_at, sensitive_agreed_at, ai_transfer_agreed, marketing_agreed)
select
  u.id,
  u.email,
  nullif(lower(trim(u.raw_user_meta_data->>'username')), ''),
  nullif(trim(coalesce(u.raw_user_meta_data->>'nickname', u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name')), ''),
  nullif(u.raw_user_meta_data->>'terms_agreed_at', '')::timestamptz,
  nullif(u.raw_user_meta_data->>'sensitive_agreed_at', '')::timestamptz,
  coalesce((u.raw_user_meta_data->>'ai_transfer_agreed')::boolean, false),
  coalesce((u.raw_user_meta_data->>'marketing_agreed')::boolean, false)
from auth.users u
on conflict do nothing;

-- 8) 이메일 가입 사전 중복 확인 RPC (가입 전 비로그인 상태에서도 호출)
--    docs/supabase-check-email.sql 과 같은 정의입니다.
--    auth.users 에서 이메일 인증을 마친 계정이 있거나 profiles 에 해당 이메일이 있으면 false(이미 가입됨),
--    없으면 true. 이메일 인증을 마치지 않은 계정은 재가입·인증 코드 재발송이 가능하도록 true 로 둔다.
create or replace function public.check_email_available(p_email text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select not (
    exists (
      select 1
      from auth.users u
      where lower(u.email) = lower(trim(p_email))
        and u.email_confirmed_at is not null
    )
    or exists (
      select 1
      from public.profiles p
      where lower(p.email) = lower(trim(p_email))
    )
  );
$$;

revoke all on function public.check_email_available(text) from public;
grant execute on function public.check_email_available(text) to anon, authenticated;
