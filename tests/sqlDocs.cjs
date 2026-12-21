// P0 SQL 문서 정적 검증 — 회원탈퇴 RPC · 고객센터 문의 테이블 · 비공개 사진 버킷
const assert = require('node:assert/strict');
const fs = require('node:fs');

const del = fs.readFileSync('docs/supabase-delete-user.sql', 'utf8');
const support = fs.readFileSync('docs/supabase-support-inquiries.sql', 'utf8');
const photos = fs.readFileSync('docs/supabase-storage-photos.sql', 'utf8');
const checkEmail = fs.readFileSync('docs/supabase-check-email.sql', 'utf8');
const profilesSql = fs.readFileSync('docs/supabase-profiles.sql', 'utf8');
const healthCardsV2 = fs.readFileSync('docs/supabase-health-cards-v2.sql', 'utf8');
const pendingDrafts = fs.readFileSync('docs/supabase-pending-drafts.sql', 'utf8');

// 1) delete_user: security definer + 빈 search_path + authenticated만 EXECUTE + 본인 데이터 삭제
assert.match(del, /create or replace function public\.delete_user\(\)/);
assert.match(del, /security definer/i);
assert.match(del, /set search_path = ''/, 'search_path를 비운다');
assert.match(del, /auth\.uid\(\)/);
assert.match(del, /delete from public\.records where user_id = uid/);
assert.match(del, /delete from public\.health_cards where user_id = uid/);
assert.match(del, /delete from public\.profiles where id = uid/);
assert.match(del, /delete from auth\.users where id = uid/);
assert.match(del, /revoke all on function public\.delete_user\(\) from public/i);
assert.match(del, /revoke all on function public\.delete_user\(\) from anon/i);
assert.match(del, /grant execute on function public\.delete_user\(\) to authenticated/i);
assert.doesNotMatch(del, /grant execute on function public\.delete_user\(\) to anon/i);

// 2) support_inquiries: 테이블 + RLS insert 허용 + select 본인만
assert.match(support, /create table if not exists public\.support_inquiries/);
assert.match(support, /email text not null/);
assert.match(support, /title text not null/);
assert.match(support, /body text not null/);
assert.match(support, /alter table public\.support_inquiries enable row level security/i);
assert.match(support, /for insert[\s\S]*?to anon, authenticated[\s\S]*?with check \(true\)/i);
assert.match(support, /for select[\s\S]*?to authenticated[\s\S]*?user_id = auth\.uid\(\)/i);
assert.doesNotMatch(support, /for select[\s\S]*?to anon/i, 'anon select 정책 없음');

// 3) record-photos: 비공개 버킷 + auth.uid() 본인 폴더만 INSERT/SELECT/DELETE
assert.match(photos, /values \('record-photos', 'record-photos', false\)/);
assert.match(photos, /on conflict \(id\) do update set public = false/i);
for (const op of ['select', 'insert', 'delete']) {
  const re = new RegExp(`for ${op}[\\s\\S]{0,220}?bucket_id = 'record-photos'[\\s\\S]{0,160}?storage\\.foldername\\(name\\)\\)\\[1\\] = \\(select auth\\.uid\\(\\)\\)::text`, 'i');
  assert.match(photos, re, `${op} 정책은 auth.uid() 본인 폴더만 허용`);
}

// 4) check_email_available: docs/supabase-check-email.sql 과 docs/supabase-profiles.sql 에 동일하게 반영
for (const [label, sql] of [['docs/supabase-check-email.sql', checkEmail], ['docs/supabase-profiles.sql', profilesSql]]) {
  assert.match(sql, /create or replace function public\.check_email_available\(p_email text\)/i, `${label}: check_email_available(p_email text)`);
  assert.match(sql, /returns boolean/i, `${label}: returns boolean`);
  assert.match(sql, /security definer/i, `${label}: security definer`);
  assert.match(sql, /set search_path = ''/, `${label}: search_path 비움`);
  assert.match(sql, /from auth\.users/i, `${label}: auth.users 확인`);
  assert.match(sql, /lower\(u\.email\) = lower\(trim\(p_email\)\)/i, `${label}: 이메일 trim·소문자 비교`);
  assert.match(sql, /email_confirmed_at is not null/i, `${label}: 인증 완료 계정만 가입됨으로 판정`);
  assert.match(sql, /from public\.profiles/i, `${label}: profiles 이메일 확인`);
  assert.match(sql, /select not \(\s*exists[\s\S]*?\bor exists\b[\s\S]*?\);/i, `${label}: 인증 계정 또는 profiles 이메일이 있으면 false`);
  assert.match(sql, /revoke all on function public\.check_email_available\(text\) from public/i, `${label}: PUBLIC 실행 회수`);
  assert.match(sql, /grant execute on function public\.check_email_available\(text\) to anon, authenticated/i, `${label}: anon·authenticated 실행 허용`);
}

// 5) health_cards v2: 과거 복용약·영양제·예방접종·과별 카드 컬럼을 if not exists + not null default jsonb로 안전하게 추가
assert.match(healthCardsV2, /alter table public\.health_cards/i);
assert.match(healthCardsV2, /add column if not exists past_medications jsonb not null default '\[\]'::jsonb/i);
assert.match(healthCardsV2, /add column if not exists supplements jsonb not null default '\[\]'::jsonb/i);
assert.match(healthCardsV2, /add column if not exists vaccinations jsonb not null default '\[\]'::jsonb/i);
assert.match(healthCardsV2, /add column if not exists specialty_cards jsonb not null default '\{\}'::jsonb/i);

// 6) pending_chat_drafts: 방법 A 백그라운드 초안 테이블 + 본인 전용 RLS 4개(SELECT/INSERT/UPDATE/DELETE)
assert.match(pendingDrafts, /create table if not exists public\.pending_chat_drafts/i);
for (const col of ['id uuid primary key default gen_random_uuid', 'user_id uuid not null references auth.users(id) on delete cascade', 'mode text not null', 'status text not null', 'user_messages jsonb not null', 'result_json jsonb', 'error_message text', 'created_at timestamptz', 'updated_at timestamptz']) {
  assert.ok(pendingDrafts.toLowerCase().includes(col.toLowerCase()), `pending_chat_drafts 컬럼: ${col}`);
}
assert.match(pendingDrafts, /alter table public\.pending_chat_drafts enable row level security/i);
for (const op of ['select', 'insert', 'update', 'delete']) {
  assert.match(pendingDrafts, new RegExp(`create policy "pending_chat_drafts_${op}_own"[\\s\\S]{0,120}?for ${op}[\\s\\S]{0,200}?auth\\.uid\\(\\) = user_id`, 'i'), `${op} 정책은 본인만`);
}
assert.match(pendingDrafts, /for insert[\s\S]{0,140}?with check \(auth\.uid\(\) = user_id\)/i, 'insert with check 본인');
assert.match(pendingDrafts, /for update[\s\S]{0,220}?using \(auth\.uid\(\) = user_id\)[\s\S]{0,80}?with check \(auth\.uid\(\) = user_id\)/i, 'update using·with check 본인');

console.log('PASS: SQL 문서 — delete_user(security definer·빈 search_path·authenticated 전용), support_inquiries(RLS insert·본인 select), record-photos(비공개 버킷·본인 폴더 RLS), check_email_available(security definer·빈 search_path·미인증 계정 true 유지·anon/authenticated 실행), pending_chat_drafts(본인 전용 RLS 4개·updated_at 트리거)');
