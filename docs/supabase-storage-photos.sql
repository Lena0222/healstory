-- 힐스토리(healstory) 기록 첨부 사진 비공개 버킷 · Storage RLS — P0-8
-- Supabase 대시보드 → SQL Editor 에서 실행하세요.
--
-- - record-photos 버킷을 비공개(public = false)로 만든다.
-- - 로그인 사용자는 본인 폴더({auth.uid()}/...)에만 업로드·조회·삭제할 수 있다.
-- - 앱은 비공개 버킷의 사진을 createSignedUrl(1시간)로 조회하고,
--   records.photos 에는 'storage:<uid>/<recordId>/<file>' 경로 참조를 저장한다.

insert into storage.buckets (id, name, public)
values ('record-photos', 'record-photos', false)
on conflict (id) do update set public = false;

-- 본인 폴더만 조회
drop policy if exists "record_photos_select_own" on storage.objects;
create policy "record_photos_select_own" on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'record-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 본인 폴더에만 업로드
drop policy if exists "record_photos_insert_own" on storage.objects;
create policy "record_photos_insert_own" on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'record-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 본인 폴더만 삭제
drop policy if exists "record_photos_delete_own" on storage.objects;
create policy "record_photos_delete_own" on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'record-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 참고: 예전에 공개 URL로 저장된 사진(.../object/public/record-photos/<uid>/...)은
-- 버킷이 비공개로 바뀐 뒤에는 공개 URL로 열리지 않지만, 앱이 경로를 추출해 서명 URL로 다시 조회한다.
-- (오브젝트 자체는 그대로 남아 있으므로 별도 이관 SQL은 필요 없다. 버킷 정책상 본인 폴더만 조회 가능.)
