// 방법 A — /api/chat 백그라운드 초안(pending_chat_drafts) 동기화 테스트
// - 로그인 토큰 + draftId가 있으면 분석 시작 시 processing, 성공 시 ready+result_json, 실패 시 error를 Supabase REST에 사용자 JWT로 기록한다.
// - 테이블 미생성(404)·네트워크 오류·게스트 요청이어도 /api/chat 본래 응답은 절대 실패하지 않는다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');

function loadApi(file) {
  const out = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    filename: file, babelrc: false, configFile: false,
    plugins: ['@babel/plugin-transform-modules-commonjs'],
  });
  const mod = new Module(file);
  mod.filename = path.resolve(file);
  mod.paths = Module._nodeModulePaths(path.dirname(mod.filename));
  mod._compile(out.code, mod.filename);
  return mod.exports;
}

const guard = require(path.resolve(process.cwd(), 'src/lib/apiGuard.cjs'));
const usageMock = require('./aiUsageRpcMock.cjs');
const chatApi = loadApi('api/chat.js');
const handler = chatApi.default;

const SUPABASE_URL = 'https://proj.supabase.co';
const DRAFT_ID = '11111111-2222-4333-8444-555555555555';
const chatReply = {
  intent: 'single', summary: null, items: [],
  extracted: {date: '2026-12-21', date_note: null, category: '일상·증상', title: '두통 진료', hospital: '온유내과', body: '두통', cost: null, planned: false},
  missing: [], question: null, new_medications: [],
};

async function call(body, opts = {}) {
  guard.resetRateLimit();
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.SUPABASE_URL = SUPABASE_URL;
  process.env.SUPABASE_ANON_KEY = 'anon-key';
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  const pendingCalls = [];
  const geminiCalls = [];
  const originalFetch = global.fetch;

  global.fetch = async (url, init = {}) => {
    const u = String(url);
    const rpc = usageMock.usageRpcResponse(u, init);
    if (rpc) return rpc;
    if (u.includes('/auth/v1/user')) {
      if (opts.authFail) return {ok: false, status: 401, json: async () => ({})};
      return {ok: true, status: 200, json: async () => ({id: 'user-1', email: 'me@example.com'})};
    }
    if (u.includes('/rest/v1/profiles')) {
      return {ok: true, status: 200, json: async () => [{ai_transfer_agreed: true}]};
    }
    if (u.includes('generativelanguage.googleapis.com')) {
      geminiCalls.push({url: u, request: JSON.parse(init.body)});
      if (opts.geminiFail) return {ok: false, status: 503, json: async () => ({error: {message: 'overloaded'}})};
      return {ok: true, status: 200, json: async () => ({candidates: [{content: {parts: [{text: JSON.stringify(opts.reply ?? chatReply)}]}}]})};
    }
    if (u.includes('/rest/v1/pending_chat_drafts')) {
      pendingCalls.push({url: u, method: init.method, headers: init.headers || {}, body: JSON.parse(init.body)});
      if (opts.pendingThrow) throw new Error('network down');
      if (opts.pendingMissing) return {ok: false, status: 404, json: async () => ({code: 'PGRST205', message: "Could not find the table 'public.pending_chat_drafts' in the schema cache"})};
      return {ok: true, status: 201, json: async () => ({})};
    }
    throw new Error('unexpected fetch ' + u);
  };

  const out = {status: 200, body: null};
  const res = {
    status(code) {out.status = code; return res;},
    json(payload) {out.body = payload; return res;},
  };
  const headers = opts.headers !== undefined ? opts.headers : (opts.noAuth ? {} : {authorization: 'Bearer user-jwt'});
  try {
    await handler({method: 'POST', headers, body}, res);
  } finally {
    global.fetch = originalFetch;
  }
  return {...out, pendingCalls, geminiCalls};
}

(async () => {
  // ── 1) 로그인 + draftId(record): processing → ready + result_json ──
  const r1 = await call({
    draftId: DRAFT_ID, mode: 'record',
    messages: [{role: 'user', content: '어제 두통으로 온유내과 다녀왔어요'}],
    context: {records: [], healthCard: null},
  });
  assert.equal(r1.status, 200);
  assert.equal(r1.body.extracted.title, '두통 진료');
  assert.equal(r1.pendingCalls.length, 2, 'processing + ready 2번 기록');
  const p0 = r1.pendingCalls[0], p1 = r1.pendingCalls[1];
  assert.match(p0.url, /\/rest\/v1\/pending_chat_drafts\?on_conflict=id$/);
  assert.equal(p0.method, 'POST');
  assert.equal(p0.headers.apikey, 'anon-key', 'anon key를 apikey 헤더로');
  assert.equal(p0.headers.Authorization, 'Bearer user-jwt', '사용자 JWT로 RLS 통과(service_role 불필요)');
  assert.match(p0.headers.Prefer, /resolution=merge-duplicates/);
  assert.equal(p0.body.id, DRAFT_ID);
  assert.equal(p0.body.user_id, 'user-1');
  assert.equal(p0.body.mode, 'record');
  assert.equal(p0.body.status, 'processing');
  assert.equal(p0.body.user_messages[0].content, '어제 두통으로 온유내과 다녀왔어요');
  assert.equal(p0.body.result_json, null);
  assert.equal(p1.body.status, 'ready');
  assert.equal(p1.body.result_json.extracted.title, '두통 진료', '정규화된 파싱 결과를 result_json에 저장');
  assert.equal(p1.body.error_message, null);
  assert.equal(p0.headers.Authorization, p1.headers.Authorization);

  // ── 2) past 모드: mode 'past'로 기록 ──
  const r2 = await call({
    draftId: DRAFT_ID, mode: 'past',
    messages: [{role: 'user', content: '2021년 겨울 치과 스케일링 5만원\n2019년 봄 내과 위내시경 12만원'}],
  });
  assert.equal(r2.status, 200);
  assert.equal(r2.pendingCalls.length, 2);
  assert.equal(r2.pendingCalls[0].body.mode, 'past');
  assert.match(r2.geminiCalls[0].url, /gemini-2\.5-flash-lite:/);

  // ── 3) Gemini 실패(모든 모델 503): error 상태 + 안전한 오류 메시지, 본래 응답은 503 ──
  const r3 = await call({
    draftId: DRAFT_ID, mode: 'record',
    messages: [{role: 'user', content: '어제 두통'}],
  }, {geminiFail: true});
  assert.equal(r3.status, 503);
  assert.equal(r3.body.error, chatApi.SAFE_OVERLOAD_ERROR);
  assert.equal(r3.pendingCalls.length, 2);
  assert.equal(r3.pendingCalls[1].body.status, 'error');
  assert.equal(r3.pendingCalls[1].body.error_message, chatApi.SAFE_OVERLOAD_ERROR, '업스트림 원문 대신 안전 메시지');
  assert.equal(r3.pendingCalls[1].body.result_json, null);

  // ── 4) 테이블 미생성(404 PGRST205): 동기화는 조용히 건너뛰고 /api/chat은 정상 200 ──
  const origWarn = console.warn;
  const warns = [];
  console.warn = (...a) => {warns.push(a.map(String).join(' '));};
  let r4;
  try {
    r4 = await call({
      draftId: DRAFT_ID, mode: 'record',
      messages: [{role: 'user', content: '어제 두통'}],
    }, {pendingMissing: true});
  } finally {
    console.warn = origWarn;
  }
  assert.equal(r4.status, 200, '테이블이 없어도 본 응답은 200');
  assert.equal(r4.body.extracted.title, '두통 진료');
  assert.equal(r4.pendingCalls.length, 2, 'processing·ready 시도는 하되 실패는 무시');
  assert.ok(warns.some(w => w.includes('pending_chat_drafts')), '테이블 미존재는 서버 로그에만');

  // ── 5) 네트워크 예외도 무시하고 200 ──
  console.warn = () => {};
  let r5;
  try {
    r5 = await call({
      draftId: DRAFT_ID, mode: 'record',
      messages: [{role: 'user', content: '어제 두통'}],
    }, {pendingThrow: true});
  } finally {
    console.warn = origWarn;
  }
  assert.equal(r5.status, 200);
  assert.equal(r5.body.extracted.title, '두통 진료');

  // ── 6) 비로그인(토큰 없음): 401로 막고 pending_chat_drafts·Gemini 호출 없음 ──
  const r6 = await call({
    draftId: DRAFT_ID, mode: 'record',
    messages: [{role: 'user', content: '어제 두통'}],
  }, {noAuth: true});
  assert.equal(r6.status, 401, '비로그인은 401');
  assert.equal(r6.pendingCalls.length, 0, '비로그인 요청은 기록하지 않는다');
  assert.equal(r6.geminiCalls.length, 0, '비로그인 요청은 Gemini 호출 없음');

  // ── 7) 잘못된 draftId(UUID 아님): pending_chat_drafts 호출 없음 ──
  const r7 = await call({
    draftId: 'not-a-uuid', mode: 'record',
    messages: [{role: 'user', content: '어제 두통'}],
  });
  assert.equal(r7.status, 200);
  assert.equal(r7.pendingCalls.length, 0);

  // ── 8) 토큰 무효(401): 가드가 기존처럼 401로 막고 Gemini·pending 호출 없음 ──
  const r8 = await call({
    draftId: DRAFT_ID, mode: 'record',
    messages: [{role: 'user', content: '어제 두통'}],
  }, {authFail: true});
  assert.equal(r8.status, 401);
  assert.equal(r8.geminiCalls.length, 0);
  assert.equal(r8.pendingCalls.length, 0);

  console.log('PASS: pending_chat_drafts API — 로그인 JWT로 processing→ready(result_json)/error 동기화, past 모드, 테이블 미존재(404)·네트워크 오류·게스트 graceful fallback, 잘못된 draftId 무시');
})().catch(e => {console.error(e); process.exit(1);});
