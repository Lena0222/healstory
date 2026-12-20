-- 힐스토리(healstory) 고객센터 문의 접수 테이블 — P0-5
-- Supabase 대시보드 → SQL Editor 에서 실행하세요.
--
-- api/support.js 가 /api/support 로 받은 문의를 이 테이블에 실제 insert 하고,
-- 운영자(jgim53722@gmail.com)에게 알림 메일을 보낸다.
-- RLS: 누구나(비로그인 포함) 문의를 insert 할 수 있고, select 는 본인(user_id = auth.uid())만 가능하다.

create table if not exists public.support_inquiries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid null references auth.users(id) on delete set null,
  email text not null,
  title text not null,
  body text not null,
  status text not null default 'new',
  created_at timestamptz not null default now()
);

alter table public.support_inquiries enable row level security;

-- 문의 접수(insert)는 anon/authenticated 모두 허용 — 앱이 서버(service role 또는 anon key)로 insert 한다.
drop policy if exists "support_inquiries_insert_any" on public.support_inquiries;
create policy "support_inquiries_insert_any" on public.support_inquiries
  for insert
  to anon, authenticated
  with check (true);

-- 조회(select)는 본인 문의만. 비로그인/타인의 행은 보이지 않는다.
drop policy if exists "support_inquiries_select_own" on public.support_inquiries;
create policy "support_inquiries_select_own" on public.support_inquiries
  for select
  to authenticated
  using (user_id is not null and user_id = auth.uid());

-- update/delete 정책은 두지 않는다(클라이언트에서 수정·삭제 불가).

create index if not exists support_inquiries_created_at_idx on public.support_inquiries (created_at desc);
