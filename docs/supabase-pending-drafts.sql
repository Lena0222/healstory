-- 힐스토리(healstory) 백그라운드 채팅 초안(pending_chat_drafts) — 방법 A
-- Supabase 대시보드 → SQL Editor 에서 한 번 실행하세요.
-- 실행 전에도 앱·/api/chat 은 테이블 미존재(PGRST205/42P01)를 조용히 무시하고 정상 동작합니다.
--
-- api/chat.js 가 로그인 사용자의 JWT(Authorization: Bearer <access_token>)로
-- /rest/v1/pending_chat_drafts 에 status: processing → ready/error 를 직접 기록하고,
-- 앱(src/lib/pendingDrafts.ts)은 로그인 사용자의 최신 processing/ready 건을 읽어
-- 앱을 닫았다 와도 "아까 보내신 기록 정리가 끝났어요! 등록할까요?" 안내로 초안을 복원한다.

create table if not exists public.pending_chat_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mode text not null,
  status text not null default 'processing',
  user_messages jsonb not null,
  result_json jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- RLS: 본인(auth.uid() = user_id) 행만 SELECT / INSERT / UPDATE / DELETE
alter table public.pending_chat_drafts enable row level security;

drop policy if exists "pending_chat_drafts_select_own" on public.pending_chat_drafts;
create policy "pending_chat_drafts_select_own" on public.pending_chat_drafts
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "pending_chat_drafts_insert_own" on public.pending_chat_drafts;
create policy "pending_chat_drafts_insert_own" on public.pending_chat_drafts
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "pending_chat_drafts_update_own" on public.pending_chat_drafts;
create policy "pending_chat_drafts_update_own" on public.pending_chat_drafts
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "pending_chat_drafts_delete_own" on public.pending_chat_drafts;
create policy "pending_chat_drafts_delete_own" on public.pending_chat_drafts
  for delete to authenticated
  using (auth.uid() = user_id);

-- updated_at 자동 갱신
create or replace function public.set_pending_chat_drafts_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists pending_chat_drafts_set_updated_at on public.pending_chat_drafts;
create trigger pending_chat_drafts_set_updated_at
  before update on public.pending_chat_drafts
  for each row execute function public.set_pending_chat_drafts_updated_at();

-- 사용자별 최신 processing/ready 조회용 인덱스
create index if not exists pending_chat_drafts_user_status_idx
  on public.pending_chat_drafts (user_id, status, created_at desc);
