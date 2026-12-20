// P0-8 · P1-9 비공개 사진 버킷 저장소 테스트 — uploadPhoto / resolvePhotoUrl / deletePhoto / records 연동
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');

function compileTs(file, mocks = {}) {
  const out = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    filename: file, babelrc: false, configFile: false,
    plugins: ['@babel/plugin-transform-typescript', '@babel/plugin-transform-modules-commonjs'],
  });
  const mod = new Module(file);
  mod.filename = path.resolve(file);
  mod.paths = Module._nodeModulePaths(path.dirname(mod.filename));
  mod.require = (name) => (name in mocks ? mocks[name] : require(name));
  mod._compile(out.code, mod.filename);
  return mod.exports;
}

const modelMod = compileTs('src/model.ts');

function makeSupabase() {
  const st = {
    uploads: [], signed: [], removed: [], signFail: false,
    recordsRows: [], upserts: [], selects: 0,
  };
  const supabase = {
    st,
    auth: {getUser: async () => ({data: {user: {id: 'user-1'}}})},
    storage: {
      from(bucket) {
        assert.equal(bucket, 'record-photos');
        return {
          upload: async (p, file, opts) => {st.uploads.push({path: p, file, opts}); return {error: null};},
          createSignedUrl: async (p, ttl) => {
            st.signed.push({path: p, ttl});
            if (st.signFail) return {data: null, error: {message: 'sign fail'}};
            return {data: {signedUrl: `https://signed.example/${p}?token=sig`}, error: null};
          },
          getPublicUrl: (p) => ({data: {publicUrl: `https://xyz.supabase.co/storage/v1/object/public/record-photos/${p}`}}),
          remove: async (paths) => {st.removed.push(...paths); return {error: null};},
        };
      },
    },
    from(table) {
      assert.equal(table, 'records');
      return {
        select() {st.selects++; return {order: async () => ({data: st.recordsRows, error: null})};},
        upsert: async (row, opts) => {st.upserts.push({row, opts}); return {error: null};},
        delete: () => ({eq: async () => ({error: null})}),
      };
    },
  };
  return supabase;
}

(async () => {
  let supabase = makeSupabase();
  let storage = compileTs('src/lib/storage.ts', {'./supabase': {supabase}});

  // ── 1) 경로 추출 (저장 참조 · 공개 URL · 서명 URL · data URL) ──
  assert.equal(storage.photoStoragePath('storage:user-1/rec-1/a.png'), 'user-1/rec-1/a.png');
  assert.equal(storage.photoStoragePath('https://xyz.supabase.co/storage/v1/object/public/record-photos/user-1/rec-1/b.jpg?t=1'), 'user-1/rec-1/b.jpg');
  assert.equal(storage.photoStoragePath('https://xyz.supabase.co/storage/v1/object/sign/record-photos/user-1/rec-1/c%20d.pdf?token=abc'), 'user-1/rec-1/c d.pdf');
  assert.equal(storage.photoStoragePath('data:image/png;base64,AAAA'), null);
  assert.equal(storage.photoStoragePath('blob:https://x/1'), null);
  assert.equal(storage.photoStoragePath(''), null);

  // ── 2) uploadPhoto: 비공개 버킷 업로드 + 서명 URL과 경로 참조 반환 ──
  const res = await storage.uploadPhoto({name: '진료비.png'}, 'rec-1');
  assert.equal(supabase.st.uploads.length, 1);
  assert.match(supabase.st.uploads[0].path, /^user-1\/rec-1\/\d+\.png$/);
  assert.equal(supabase.st.uploads[0].opts.upsert, false);
  assert.equal(supabase.st.signed.length, 1);
  assert.equal(supabase.st.signed[0].ttl, storage.SIGNED_URL_TTL_SECONDS);
  assert.equal(res.url, `https://signed.example/${supabase.st.uploads[0].path}?token=sig`);
  assert.equal(res.path, `storage:${supabase.st.uploads[0].path}`);
  assert.equal(storage.SIGNED_URL_TTL_SECONDS, 3600);
  assert.equal(storage.PHOTO_BUCKET, 'record-photos');

  // 서명 URL 생성 실패 시 공개 URL fallback(버킷 비공개 전환 전 하위 호환), 저장 참조는 그대로
  supabase.st.signFail = true;
  const res2 = await storage.uploadPhoto({name: 'scan.pdf'}, 'rec-2');
  assert.match(res2.url, /\/storage\/v1\/object\/public\/record-photos\/user-1\/rec-2\/\d+\.pdf$/);
  assert.match(res2.path, /^storage:user-1\/rec-2\/\d+\.pdf$/);
  supabase.st.signFail = false;

  // ── 3) resolvePhotoUrl: 저장 참조·기존 공개 URL 모두 서명 URL로 조회 ──
  supabase.st.signed = [];
  assert.equal(await storage.resolvePhotoUrl('storage:user-1/rec-1/a.png'), 'https://signed.example/user-1/rec-1/a.png?token=sig');
  assert.deepEqual(supabase.st.signed.map(s => s.path), ['user-1/rec-1/a.png']);
  assert.equal(await storage.resolvePhotoUrl('https://xyz.supabase.co/storage/v1/object/public/record-photos/user-1/rec-1/old.jpg?t=1'), 'https://signed.example/user-1/rec-1/old.jpg?token=sig');
  assert.equal(await storage.resolvePhotoUrl('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.equal(supabase.st.signed.length, 2, 'data URL은 서명 요청 없음');

  // ── 4) deletePhoto: 저장 참조·공개 URL·서명 URL 모두 경로만 뽑아 삭제, data URL은 무시 ──
  await storage.deletePhoto('storage:user-1/rec-1/a.png');
  await storage.deletePhoto('https://xyz.supabase.co/storage/v1/object/public/record-photos/user-1/rec-1/old.jpg?t=1');
  await storage.deletePhoto('https://xyz.supabase.co/storage/v1/object/sign/record-photos/user-1/rec-1/b.jpg?token=abc');
  await storage.deletePhoto('data:image/png;base64,AAAA');
  assert.deepEqual(supabase.st.removed, ['user-1/rec-1/a.png', 'user-1/rec-1/old.jpg', 'user-1/rec-1/b.jpg']);

  // ── 5) records.ts: fetchRecords가 photos를 서명 URL로 풀고 원본 참조(path)를 보존, upsertRecord는 참조를 저장 ──
  supabase = makeSupabase();
  storage = compileTs('src/lib/storage.ts', {'./supabase': {supabase}});
  const legacyUrl = 'https://xyz.supabase.co/storage/v1/object/public/record-photos/user-1/rec-1/legacy.jpg?t=1';
  supabase.st.recordsRows = [{
    id: 'rec-1', date: '2026-12-20', date_note: '', category: '일상·증상', title: '두통',
    hospital: '내과', note: '메모', original: '원문', cost: '15000', planned: false,
    photos: ['storage:user-1/rec-1/a.png', legacyUrl],
  }];
  const records = compileTs('src/lib/records.ts', {
    './supabase': {supabase},
    './storage': storage,
    '../model': modelMod,
  });
  const rows = await records.fetchRecords();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].photos.length, 2);
  assert.deepEqual(rows[0].photos[0], {name: '', path: 'storage:user-1/rec-1/a.png', url: 'https://signed.example/user-1/rec-1/a.png?token=sig'});
  assert.deepEqual(rows[0].photos[1], {name: '', path: legacyUrl, url: 'https://signed.example/user-1/rec-1/legacy.jpg?token=sig'});
  assert.deepEqual(supabase.st.signed.map(s => s.path), ['user-1/rec-1/a.png', 'user-1/rec-1/legacy.jpg']);

  // 수정 저장 시 서명 URL이 아니라 원본 참조를 다시 저장한다
  rows[0].title = '두통 (수정)';
  await records.upsertRecord(rows[0], 'user-1');
  assert.equal(supabase.st.upserts.length, 1);
  assert.deepEqual(supabase.st.upserts[0].row.photos, ['storage:user-1/rec-1/a.png', legacyUrl]);
  assert.equal(supabase.st.upserts[0].opts.onConflict, 'id');

  // path 없는 기존 항목은 url 그대로 저장(하위 호환)
  await records.upsertRecord({...rows[0], photos: [{name: '', url: legacyUrl}]}, 'user-1');
  assert.deepEqual(supabase.st.upserts[1].row.photos, [legacyUrl]);

  console.log('PASS: storage — 비공개 record-photos 경로 추출, 업로드+서명 URL, 공개 URL 하위 호환 서명 조회, 삭제 경로 추출, records fetch의 서명 URL 해석·참조 보존');
})().catch(e => {console.error(e); process.exit(1);});
