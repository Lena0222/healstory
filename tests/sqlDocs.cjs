// P0 SQL 문서 정적 검증 — 회원탈퇴 RPC · 고객센터 문의 테이블 · 비공개 사진 버킷
const assert = require('node:assert/strict');
const fs = require('node:fs');

const del = fs.readFileSync('docs/supabase-delete-user.sql', 'utf8');
const support = fs.readFileSync('docs/supabase-support-inquiries.sql', 'utf8');
const photos = fs.readFileSync('docs/supabase-storage-photos.sql', 'utf8');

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

console.log('PASS: SQL 문서 — delete_user(security definer·빈 search_path·authenticated 전용), support_inquiries(RLS insert·본인 select), record-photos(비공개 버킷·본인 폴더 RLS)');
