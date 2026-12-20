// 회원 프로필·약관 동의·아이디 찾기 로직 단위 테스트 (supabase 모킹 + localStorage 모킹)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');

const root = process.cwd();

// ── localStorage mock ──
const store = new Map();
global.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: k => { store.delete(k); },
  clear: () => { store.clear(); },
};

// ── module loader ──
const holder = {supabase: null};
const modCache = new Map();
function loadFile(filename) {
  filename = fs.realpathSync(filename);
  if (modCache.has(filename)) return modCache.get(filename).exports;
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  modCache.set(filename, mod);
  let source = fs.readFileSync(filename, 'utf8');
  if (filename.startsWith(path.join(root, 'src'))) {
    source = babel.transformSync(source, {
      filename, babelrc: false, configFile: false,
      plugins: [
        ['@babel/plugin-transform-typescript', {isTSX: true, allowDeclareFields: true}],
        ['@babel/plugin-transform-react-jsx', {runtime: 'automatic'}],
        '@babel/plugin-transform-modules-commonjs',
      ],
    }).code;
  }
  mod.require = (name) => {
    if (name === './supabase' || name === './lib/supabase') return holder;
    if (name.startsWith('.')) {
      const base = path.resolve(path.dirname(filename), name);
      const resolved = ['', '.tsx', '.ts', '.js', '/index.tsx', '/index.ts', '/index.js']
        .map(ext => base + ext)
        .find(f => fs.existsSync(f) && fs.statSync(f).isFile());
      if (!resolved) throw new Error('Cannot resolve ' + name);
      return loadFile(resolved);
    }
    return require(name);
  };
  mod._compile(source, filename);
  return mod.exports;
}

const P = loadFile(path.join(root, 'src/lib/profiles.ts'));
const A = loadFile(path.join(root, 'src/lib/authInit.ts'));

const user = (over = {}) => ({
  id: 'user-1',
  email: 'jihyun@example.com',
  created_at: '2026-12-16T14:00:00.000Z',
  app_metadata: {provider: 'email'},
  user_metadata: {},
  identities: [{provider: 'email'}],
  ...over,
});

function tableMock(handler) {
  return {
    from(table) {
      if (table !== 'profiles') throw new Error('unexpected table ' + table);
      return handler;
    },
    rpc: async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function'}}),
  };
}

(async () => {
  // 1) 입력값 검사
  assert.match(P.validateNickname(''), /닉네임/);
  assert.match(P.validateNickname('a'), /2~20/);
  assert.equal(P.validateNickname('지현'), '');
  assert.equal(P.validateNickname('가'.repeat(20)), '');
  assert.match(P.validateNickname('가'.repeat(21)), /2~20/);

  assert.match(P.validateUsername('abc'), /4~20/);
  assert.match(P.validateUsername('Abcd'), /4~20/);
  assert.match(P.validateUsername('ab-cd'), /4~20/);
  assert.match(P.validateUsername('a'.repeat(21)), /4~20/);
  assert.equal(P.validateUsername('jihyun_01'), '');
  assert.equal(P.validateUsername('abcd'), '');

  assert.match(P.validateEmail('nope'), /이메일/);
  assert.equal(P.validateEmail('a@b.co'), '');

  assert.match(P.validatePassword('1234567', '1234567'), /8자/);
  assert.match(P.validatePassword('12345678', '12345679'), /일치/);
  assert.equal(P.validatePassword('12345678', '12345678'), '');

  // 2) 아이디 마스킹
  assert.equal(P.maskUsername('jihyun_01'), 'ji*****01');
  assert.equal(P.maskUsername('abc'), 'a*c');
  assert.equal(P.maskUsername('ab'), 'a*');
  assert.equal(P.maskUsername(''), '');

  // 3) 스키마 미존재 오류 판별
  for (const code of ['42P01', 'PGRST205', 'PGRST202', '42703', 'PGRST204', '42883']) {
    assert.equal(P.isMissingSchemaError({code}), true, code + ' 는 스키마 미존재로 판별');
  }
  assert.equal(P.isMissingSchemaError({code: '23505', message: 'duplicate key value'}), false);
  assert.equal(P.isMissingSchemaError({message: "Could not find the table 'public.profiles' in the schema cache"}), true);
  assert.equal(P.isDuplicateKeyError({code: '23505'}), true);
  assert.equal(P.isDuplicateKeyError({message: 'duplicate key value violates unique constraint'}), true);

  // 4) 동의 내역 메타데이터 · 프로필 생성
  const consent = {age14: true, service: true, privacy: true, sensitive: true, aiTransfer: false, marketing: true, termsAgreedAt: '2026-12-16T14:10:00.000Z', sensitiveAgreedAt: '2026-12-16T14:10:00.000Z'};
  const meta = P.consentMetadata(consent);
  assert.equal(meta.terms_agreed_at, '2026-12-16T14:10:00.000Z');
  assert.equal(meta.sensitive_agreed_at, '2026-12-16T14:10:00.000Z');
  assert.equal(meta.ai_transfer_agreed, false);
  assert.equal(meta.marketing_agreed, true);
  assert.equal(meta.age14_agreed, true);
  assert.equal(meta.service_terms_agreed, true);
  assert.equal(meta.privacy_agreed, true);

  const built = P.buildProfile(user(), '지현', 'Jihyun_01', consent);
  assert.equal(built.username, 'jihyun_01');
  assert.equal(built.nickname, '지현');
  assert.equal(built.email, 'jihyun@example.com');
  assert.equal(built.terms_agreed_at, '2026-12-16T14:10:00.000Z');
  assert.equal(built.sensitive_agreed_at, '2026-12-16T14:10:00.000Z');
  assert.equal(built.ai_transfer_agreed, false);
  assert.equal(built.marketing_agreed, true);
  assert.equal(P.isProfileComplete(built), true);
  assert.equal(P.isProfileComplete({...built, terms_agreed_at: null}), false);

  // metadata → profile 복원
  const metaUser = user({user_metadata: {nickname: '지현', username: 'jihyun_01', ...meta}});
  const fromMeta = P.profileFromUser(metaUser);
  assert.equal(fromMeta.username, 'jihyun_01');
  assert.equal(fromMeta.nickname, '지현');
  assert.equal(fromMeta.marketing_agreed, true);
  assert.equal(P.profileFromUser(user()), null);

  // 5) 구글 계정 판별 · 기존 회원 기준
  const googleUser = (created_at, extra = {}) => user({
    created_at,
    app_metadata: {provider: 'google', providers: ['google']},
    identities: [{provider: 'google'}],
    user_metadata: {full_name: '김지현'},
    ...extra,
  });
  assert.equal(P.isGoogleUser(googleUser('2026-12-16T14:10:00.000Z')), true);
  assert.equal(P.isGoogleUser(user()), false);
  assert.equal(P.isLegacyGoogleUser(googleUser('2026-12-11T00:00:00.000Z')), true, '배포 전 구글 회원은 기존 회원');
  assert.equal(P.isLegacyGoogleUser(googleUser('2026-12-16T14:10:00.000Z')), false, '배포 후 구글 가입은 추가 정보 필요');
  assert.equal(P.isLegacyGoogleUser(user({created_at: '2026-12-11T00:00:00.000Z'})), false, '이메일 회원은 구글 플로우 대상 아님');

  // 6) resolveUserProfile
  // 6-1) metadata에 가입 완료 정보가 있으면 DB 없이도 완료
  holder.supabase = {from() {throw new Error('should not query');}, rpc() {throw new Error('should not rpc');}};
  store.clear();
  let res = await P.resolveUserProfile(metaUser);
  assert.equal(res.complete, true);
  assert.equal(res.profile.username, 'jihyun_01');
  assert.ok(JSON.parse(store.get('healstory.profile_cache'))[metaUser.id].username === 'jihyun_01', '캐시 백업');

  // 6-2) 새 구글 회원 + profiles 테이블 없음(42P01) → 미완료(추가 정보 필요), 오류 없음
  holder.supabase = tableMock({
    select() {const chain = {eq() {return chain;}, maybeSingle: async () => ({data: null, error: {code: '42P01', message: 'relation "public.profiles" does not exist'}})}; return chain;},
    upsert: async () => ({error: {code: '42P01'}}),
  });
  store.clear();
  res = await P.resolveUserProfile(googleUser('2026-12-16T14:20:00.000Z'));
  assert.equal(res.complete, false, '새 구글 회원은 가입 완료 전');
  assert.equal(res.legacy, undefined);

  // 6-3) profiles 테이블에 완료된 행이 있으면 완료
  const dbRow = {id: 'user-1', email: 'jihyun@example.com', username: 'jihyun_01', nickname: '지현', terms_agreed_at: '2026-12-16T14:10:00+00:00', sensitive_agreed_at: '2026-12-16T14:10:00+00:00', ai_transfer_agreed: true, marketing_agreed: false};
  holder.supabase = tableMock({
    select() {const chain = {eq() {return chain;}, maybeSingle: async () => ({data: dbRow, error: null})}; return chain;},
    upsert: async () => ({error: null}),
  });
  store.clear();
  res = await P.resolveUserProfile(googleUser('2026-12-16T14:20:00.000Z'));
  assert.equal(res.complete, true);
  assert.equal(res.profile.username, 'jihyun_01');
  assert.equal(res.profile.ai_transfer_agreed, true);

  // 6-4) 배포 전 구글 회원은 바로 완료 처리
  holder.supabase = tableMock({
    select() {const chain = {eq() {return chain;}, maybeSingle: async () => ({data: null, error: {code: 'PGRST205', message: "Could not find the table 'public.profiles' in the schema cache"}})}; return chain;},
    upsert: async () => ({error: {code: 'PGRST205'}}),
  });
  store.clear();
  res = await P.resolveUserProfile(googleUser('2026-12-11T00:00:00.000Z'));
  assert.equal(res.complete, true);
  assert.equal(res.legacy, true);
  assert.equal(res.profile.nickname, '김지현');

  // 6-5) 캐시 fallback (DB·metadata 모두 비어도 localStorage에 완료 정보가 있으면 완료)
  store.clear();
  P.writeCachedProfile({...built});
  holder.supabase = tableMock({
    select() {const chain = {eq() {return chain;}, maybeSingle: async () => ({data: null, error: {code: '42P01'}})}; return chain;},
    upsert: async () => ({error: {code: '42P01'}}),
  });
  res = await P.resolveUserProfile(googleUser('2026-12-16T14:20:00.000Z'));
  assert.equal(res.complete, true);
  assert.equal(res.profile.username, 'jihyun_01');

  // 7) saveProfile: 테이블 없음/PGRST205 → skip + cache, unique 충돌 감지
  store.clear();
  let upsertPayload = null;
  holder.supabase = tableMock({upsert: async (payload, opts) => {upsertPayload = {payload, opts}; return {error: {code: '23505', message: 'duplicate key value violates unique constraint "profiles_username_key"'}};}});
  let saved = await P.saveProfile(built);
  assert.equal(saved.uniqueConflict, true);
  assert.equal(upsertPayload.opts.onConflict, 'id');
  assert.equal(upsertPayload.payload.username, 'jihyun_01');
  assert.equal(JSON.parse(store.get('healstory.profile_cache'))['user-1'].username, 'jihyun_01');

  holder.supabase = tableMock({upsert: async () => ({error: {code: '42P01', message: 'relation "public.profiles" does not exist'}})});
  saved = await P.saveProfile(built);
  assert.equal(saved.skipped, true);
  assert.equal(saved.error, null);

  holder.supabase = tableMock({upsert: async () => ({error: null})});
  saved = await P.saveProfile(built);
  assert.equal(saved.skipped, false);
  assert.equal(saved.error, null);

  // 8) checkUsernameAvailable: RPC 성공 / RPC 없음 → 테이블 조회 / 둘 다 없음
  holder.supabase = {rpc: async (name, args) => {
    assert.equal(name, 'check_username_available');
    assert.deepEqual(args, {target_username: 'jihyun_01'});
    return {data: true, error: null};
  }};
  let chk = await P.checkUsernameAvailable('Jihyun_01');
  assert.deepEqual(chk, {available: true, checked: true, source: 'rpc'});

  holder.supabase = {
    rpc: async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function'}}),
    from(table) {
      assert.equal(table, 'profiles');
      return {select() {return {eq() {return {limit: async () => ({data: [{id: 'other'}], error: null})};}};}};
    },
  };
  chk = await P.checkUsernameAvailable('jihyun_01');
  assert.deepEqual(chk, {available: false, checked: true, source: 'table'});

  // RPC 없음 + RLS로 테이블 조회가 0건이면 '사용 가능'으로 단정하지 않고 확인 불가로 둔다
  holder.supabase = {
    rpc: async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function'}}),
    from(table) {
      assert.equal(table, 'profiles');
      return {select() {return {eq() {return {limit: async () => ({data: [], error: null})};}};}};
    },
  };
  chk = await P.checkUsernameAvailable('jihyun_01');
  assert.deepEqual(chk, {available: null, checked: false, source: 'none'});

  holder.supabase = {
    rpc: async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function'}}),
    from() {throw new Error('42P01 relation does not exist');},
  };
  chk = await P.checkUsernameAvailable('jihyun_01');
  assert.deepEqual(chk, {available: null, checked: false, source: 'none'});

  // 9) findUsernameByEmail: RPC 결과 / 없음 / RPC 미존재 → 로컬 캐시 fallback
  holder.supabase = {rpc: async (name, args) => {
    assert.equal(name, 'find_username_by_email');
    assert.deepEqual(args, {target_email: 'jihyun@example.com'});
    return {data: 'jihyun_01', error: null};
  }};
  let found = await P.findUsernameByEmail('Jihyun@example.com');
  assert.deepEqual(found, {username: 'jihyun_01', source: 'rpc'});

  holder.supabase = {rpc: async () => ({data: null, error: null})};
  store.clear();
  found = await P.findUsernameByEmail('nobody@example.com');
  assert.deepEqual(found, {username: null, source: 'rpc'}, 'RPC가 동작했고 결과 없음');

  // 로컬 캐시에만 있는 경우 (RPC 없음)
  store.clear();
  P.writeCachedProfile(built);
  found = await P.findUsernameByEmail('jihyun@example.com');
  assert.deepEqual(found, {username: 'jihyun_01', source: 'local'});

  // RPC 없음 + 캐시 없음 → source none
  holder.supabase = {rpc: async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function'}})};
  store.clear();
  found = await P.findUsernameByEmail('nobody@example.com');
  assert.deepEqual(found, {username: null, source: 'none'});

  // 9-2) checkEmailAvailable: RPC true/false/null/오류/예외/빈 이메일
  let emailRpcCalls = 0;
  holder.supabase = {rpc: async (name, args) => {
    emailRpcCalls++;
    assert.equal(name, 'check_email_available');
    assert.deepEqual(args, {p_email: 'jihyun@example.com'}, '이메일은 trim·소문자로 전달');
    return {data: true, error: null};
  }};
  assert.equal(await P.checkEmailAvailable('  Jihyun@Example.com '), 'available', 'RPC true → available');

  holder.supabase = {rpc: async (name, args) => {
    assert.equal(name, 'check_email_available');
    assert.deepEqual(args, {p_email: 'taken@example.com'});
    return {data: false, error: null};
  }};
  assert.equal(await P.checkEmailAvailable('Taken@example.com'), 'taken', 'RPC false → taken');

  holder.supabase = {rpc: async () => ({data: null, error: null})};
  assert.equal(await P.checkEmailAvailable('null@example.com'), 'unknown', 'RPC 응답 null → unknown');

  holder.supabase = {rpc: async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function'}})};
  assert.equal(await P.checkEmailAvailable('nofn@example.com'), 'unknown', 'RPC 미존재 → unknown(fallback 진행)');

  holder.supabase = {rpc: async () => {throw new Error('network down');}};
  assert.equal(await P.checkEmailAvailable('offline@example.com'), 'unknown', 'RPC 예외 → unknown');

  emailRpcCalls = 0;
  holder.supabase = {rpc: async () => {emailRpcCalls++; return {data: false, error: null};}};
  assert.equal(await P.checkEmailAvailable(''), 'unknown', '빈 이메일은 확인하지 않고 unknown');
  assert.equal(await P.checkEmailAvailable('   '), 'unknown', '공백만 있는 이메일은 unknown');
  assert.equal(emailRpcCalls, 0, '빈 이메일은 RPC를 호출하지 않음');

  // 10) fetchProfile 오류 방어
  holder.supabase = {from() {throw new Error('boom');}};
  assert.equal(await P.fetchProfile('user-1'), null);

  // 11) OAuth 콜백 감지 · 기기 저장 모드 전환 · 세션 복구 판단 (src/lib/authInit.ts)
  // 11-1) 해시/쿼리의 OAuth 콜백 파라미터
  assert.equal(A.hasOAuthCallbackParams('#access_token=abc&refresh_token=def&expires_in=3600', ''), true, '해시 access_token');
  assert.equal(A.hasOAuthCallbackParams('#refresh_token=def', ''), true, '해시 refresh_token');
  assert.equal(A.hasOAuthCallbackParams('', '?code=pkce-code'), true, '쿼리 code(PKCE)');
  assert.equal(A.hasOAuthCallbackParams('#type=signup&access_token=abc', ''), true);
  assert.equal(A.hasOAuthCallbackParams('?access_token=abc', ''), true, '쿼리 access_token');
  assert.equal(A.hasOAuthCallbackParams('https://health-record-app-three.vercel.app/#access_token=abc&refresh_token=r', ''), true, '전체 URL 해시');
  assert.equal(A.hasOAuthCallbackParams('https://health-record-app-three.vercel.app/?code=xyz', ''), true, '전체 URL 쿼리');
  assert.equal(A.hasOAuthCallbackParams('', ''), false, '파라미터 없음');
  assert.equal(A.hasOAuthCallbackParams('#', ''), false, '빈 해시');
  assert.equal(A.hasOAuthCallbackParams('#section-2', '?tab=login'), false, '일반 앵커·쿼리');
  assert.equal(A.hasOAuthCallbackParams('#error=access_denied&error_description=nope', ''), false, 'OAuth 토큰/code 파라미터 아님');
  assert.equal(A.hasOAuthCallbackParams('#access_token=', ''), false, '빈 값');
  assert.equal(A.hasOAuthCallbackParams('', '?code='), false, '빈 code');

  // 11-2) 앱 재시작 시 기기 저장 모드/세션 복구 계획
  assert.deepEqual(
    A.planAuthInit({storageMode: 'device', hash: '', search: ''}),
    {oauthCallback: false, deviceMode: true, clearStorageMode: false, restoreSession: true},
    '기기 모드 + OAuth 파라미터 없음 → 기기 모드 유지하되 세션은 확인'
  );
  assert.deepEqual(
    A.planAuthInit({storageMode: 'device', hash: '#access_token=abc&refresh_token=r', search: ''}),
    {oauthCallback: true, deviceMode: false, clearStorageMode: true, restoreSession: true},
    '기기 모드 + 해시 OAuth 콜백 → 기기 모드 표시 제거·세션 복구'
  );
  assert.deepEqual(
    A.planAuthInit({storageMode: 'device', hash: '', search: '?code=pkce-code'}),
    {oauthCallback: true, deviceMode: false, clearStorageMode: true, restoreSession: true},
    '기기 모드 + 쿼리 code(PKCE) 콜백 → 기기 모드 표시 제거·세션 복구'
  );
  assert.deepEqual(
    A.planAuthInit({storageMode: null, hash: '#access_token=abc&refresh_token=r', search: ''}),
    {oauthCallback: true, deviceMode: false, clearStorageMode: false, restoreSession: true},
    '기기 모드 표시 없음 + OAuth 콜백'
  );
  assert.deepEqual(
    A.planAuthInit({storageMode: null, hash: '', search: ''}),
    {oauthCallback: false, deviceMode: false, clearStorageMode: false, restoreSession: true},
    '일반 새로고침 → 세션 복구 시도'
  );
  assert.deepEqual(
    A.planAuthInit({storageMode: 'cloud', hash: '', search: ''}),
    {oauthCallback: false, deviceMode: false, clearStorageMode: false, restoreSession: true},
    "storage_mode='device' 가 아니면 기기 모드 아님"
  );

  // 11-3) getSession 결과에 따른 세션/기기 모드 확정
  assert.deepEqual(
    A.resolveSessionRestore({hasSession: true, deviceMode: true}),
    {applySession: true, clearStorageMode: true, deviceMode: false},
    'storage_mode 가 남아 있어도 유효한 세션이 있으면 세션 유지 + 기기 표시 정리'
  );
  assert.deepEqual(
    A.resolveSessionRestore({hasSession: true, deviceMode: false}),
    {applySession: true, clearStorageMode: false, deviceMode: false},
    '일반 새로고침 + 유효한 세션 → 로그인 유지'
  );
  assert.deepEqual(
    A.resolveSessionRestore({hasSession: false, deviceMode: true}),
    {applySession: false, clearStorageMode: false, deviceMode: true},
    '세션이 없을 때만 기기 모드 유지'
  );
  assert.deepEqual(
    A.resolveSessionRestore({hasSession: false, deviceMode: false}),
    {applySession: false, clearStorageMode: false, deviceMode: false},
    '명시적 로그아웃 후 세션 null → 로그인 화면'
  );

  // 11-4) '로그인 없이 기기 저장으로 계속하기' 전환 조건
  assert.equal(A.canSwitchToDeviceMode(false), true, '세션 없으면 기기 모드 전환 가능');
  assert.equal(A.canSwitchToDeviceMode(true), false, '세션이 있으면 기기 모드로 덮어쓰지 않음');

  console.log('PASS: authFlow — 약관 동의 메타데이터, 프로필 생성·복원, 구글 신규/기존 판별, 스키마 미존재(PGRST/42P01) fallback, 아이디 중복 확인·찾기, 이메일 사전 중복 확인(checkEmailAvailable: available/taken/unknown), OAuth 콜백 감지·기기 모드 전환·세션 복구 판단');
  process.exit(0);
})().catch(e => {console.error(e); process.exit(1);});
