-- 힐스토리(healstory) 이메일 가입 사전 중복 확인 RPC
-- Supabase 대시보드 → SQL Editor 에서 한 번 실행하세요.
-- 실행 전에도 앱은 signUp 응답의 identities 가 비어 있는지로 중복을 판별하는 fallback 으로 동작합니다.
--
-- 반환값
--   false = 이미 가입된 이메일 → 앱은 인증 메일을 보내지 않고 로그인 화면으로 이동
--   true  = 가입 가능(또는 이메일 인증을 마치지 않은 계정 → 재가입·인증 코드 재발송 허용)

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
