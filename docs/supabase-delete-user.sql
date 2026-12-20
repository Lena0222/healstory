-- 힐스토리(healstory) 회원탈퇴 RPC — P0-2
-- Supabase 대시보드 → SQL Editor 에서 실행하세요.
--
-- 앱의 MY > 회원탈퇴는 supabase.rpc('delete_user') 를 호출한다.
-- - security definer 로 auth.users 삭제 권한을 우회한다.
-- - SET search_path = '' 로 함수 검색 경로를 비워 search_path 하이재킹을 막는다(모든 객체는 스키마 명시).
-- - 실행 권한(EXECUTE)은 authenticated 역할에게만 준다(anon/public 제외).
-- - 함수는 로그인한 본인(auth.uid())의 데이터만 지운다. 비로그인 호출은 예외로 거절한다.

create or replace function public.delete_user()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;

  -- 본인 데이터만 삭제
  delete from public.records where user_id = uid;
  delete from public.health_cards where user_id = uid;
  delete from public.profiles where id = uid;
  delete from auth.users where id = uid;
end;
$$;

-- PUBLIC/anon 에서는 실행하지 못하게 하고, 로그인 사용자(authenticated)에게만 허용
revoke all on function public.delete_user() from public;
revoke all on function public.delete_user() from anon;
grant execute on function public.delete_user() to authenticated;
