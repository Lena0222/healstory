// P0-7 · P0-1 서버 보안 테스트 — /api/chat, /api/transcribe, /api/health-card
// 토큰 검증(401), AI 국외이전 동의(403), rate limit(429), 입력 크기 제한(413), 업스트림 오류 비노출
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');

const root = process.cwd();
const guard = require(path.resolve(root, 'src/lib/apiGuard.cjs'));
const usageMock = require('./aiUsageRpcMock.cjs');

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

const chatApi = loadApi('api/chat.js');
const transcribeApi = loadApi('api/transcribe.js');
const healthCardApi = loadApi('api/health-card.js');

process.env.GEMINI_API_KEY = 'test-key';
process.env.SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = 'anon-key';
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const net = {
  validTokens: new Map(),
  profileRows: null,
  profileStatus: 200,
  gemini: null,
  calls: [],
};
const origFetch = global.fetch;
const origConsoleError = console.error;
const errorLogs = [];
console.error = (...args) => {errorLogs.push(args.map(String).join(' '));};

function jsonRes(status, payload) {
  return {ok: status >= 200 && status < 300, status, json: async () => payload, text: async () => JSON.stringify(payload)};
}

global.fetch = async (url, init = {}) => {
  const u = String(url);
  const headers = (init && init.headers) || {};
  net.calls.push({url: u, headers, init});
  if (u.includes('/auth/v1/user')) {
    const auth = headers.Authorization || headers.authorization || '';
    const token = String(auth).replace(/^Bearer\s+/i, '');
    if (net.validTokens.has(token)) return jsonRes(200, {id: net.validTokens.get(token), email: 'u@example.com'});
    return jsonRes(401, {message: 'invalid token'});
  }
  if (u.includes('/rest/v1/rpc/')) {
    const rpc = usageMock.usageRpcResponse(u, init);
    if (rpc) return rpc;
  }
  if (u.includes('/rest/v1/profiles')) {
    if (net.profileStatus !== 200) return jsonRes(net.profileStatus, {message: 'error'});
    return jsonRes(200, net.profileRows);
  }
  if (u.includes('generativelanguage.googleapis.com')) {
    if (typeof net.gemini === 'function') return net.gemini(u, init);
    return net.gemini;
  }
  throw new Error('unexpected fetch ' + u);
};

async function call(handler, {body, headers, method = 'POST'} = {}) {
  const out = {status: 200, body: null};
  const res = {
    status(code) {out.status = code; return res;},
    json(payload) {out.body = payload; return res;},
    setHeader() {},
  };
  const h = headers !== undefined ? headers : {authorization: 'Bearer token-ok'};
  await handler({method, headers: h, body}, res);
  return out;
}

const okGemini = (payload) => jsonRes(200, {candidates: [{content: {parts: [{text: typeof payload === 'string' ? payload : JSON.stringify(payload)}]}}]});
const chatReply = {intent: 'single', summary: null, items: [], extracted: {date: null, date_note: null, category: '일상·증상', title: '두통', hospital: null, body: null, cost: null, planned: false}, missing: [], question: null, new_medications: []};
const cardReply = {medications: [], allergies: [], conditions: [], familyHistory: []};
const goodChatBody = {messages: [{role: 'user', content: '어제 두통이 있었어요'}], mode: 'record'};
const goodChatReply = () => okGemini(chatReply);

function resetNet() {
  guard.resetRateLimit();
  net.validTokens = new Map([['token-ok', 'user-1'], ['token-ok-2', 'user-2']]);
  net.profileRows = [];
  net.profileStatus = 200;
  net.gemini = goodChatReply;
  net.calls = [];
  errorLogs.length = 0;
}

(async () => {
  // ── 0) 공통 가드 상수 ──
  assert.equal(guard.RATE_LIMIT_MAX, 20);
  assert.match(guard.MESSAGES.CONSENT_REQUIRED, /AI 국외이전 동의가 필요한 기능이에요\. 마이 > 약관 동의 설정 또는 직접 입력을 이용해 주세요/);
  assert.match(guard.MESSAGES.UNAUTHORIZED, /로그인/);
  assert.match(guard.MESSAGES.RATE_LIMITED, /너무 많아요/);

  // ── 1) Authorization 헤더 없음 → 3개 AI API 모두 401 (비로그인 AI 차단) ──
  resetNet();
  let r = await call(chatApi.default, {body: goodChatBody, headers: {}});
  assert.equal(r.status, 401);
  assert.equal(r.body.error, guard.MESSAGES.UNAUTHORIZED);
  assert.equal(net.calls.some(c => c.url.includes('generativelanguage')), false, '401이면 Gemini 호출 없음');
  assert.equal(net.calls.some(c => c.url.includes('/auth/v1/user')), false, '토큰이 없으면 auth 조회 없음');

  resetNet();
  net.gemini = okGemini('받아쓰기 결과');
  r = await call(transcribeApi.default, {body: {audioBase64: 'QUJD'}, headers: {}});
  assert.equal(r.status, 401);
  assert.equal(r.body.error, guard.MESSAGES.UNAUTHORIZED);

  resetNet();
  net.gemini = okGemini(cardReply);
  r = await call(healthCardApi.default, {body: {text: '복용약 없어요'}, headers: {}});
  assert.equal(r.status, 401);
  assert.equal(r.body.error, guard.MESSAGES.UNAUTHORIZED);

  // ── 2) 잘못된/만료된 토큰 → 401 (3개 API 모두) ──
  resetNet();
  r = await call(chatApi.default, {body: goodChatBody, headers: {authorization: 'Bearer expired-token'}});
  assert.equal(r.status, 401);
  assert.equal(r.body.error, guard.MESSAGES.UNAUTHORIZED);
  assert.equal(net.calls.some(c => c.url.includes('generativelanguage')), false, '401이면 Gemini 호출 없음');

  r = await call(transcribeApi.default, {body: {audioBase64: 'QUJD'}, headers: {authorization: 'Bearer expired-token'}});
  assert.equal(r.status, 401);
  r = await call(healthCardApi.default, {body: {text: '약 없음'}, headers: {authorization: 'Bearer expired-token'}});
  assert.equal(r.status, 401);

  // ── 3) 유효 토큰 + profiles.ai_transfer_agreed=false → 403 (3개 API 모두) ──
  for (const [name, handler, body, gem] of [
    ['chat', chatApi.default, goodChatBody, () => okGemini(chatReply)],
    ['transcribe', transcribeApi.default, {audioBase64: 'QUJD'}, () => okGemini('ok')],
    ['health-card', healthCardApi.default, {text: '복용약 없어요'}, () => okGemini(cardReply)],
  ]) {
    resetNet();
    net.profileRows = [{ai_transfer_agreed: false}];
    net.gemini = gem;
    r = await call(handler, {body, headers: {authorization: 'Bearer token-ok'}});
    assert.equal(r.status, 403, `${name}: 동의 false → 403`);
    assert.match(r.body.error, /AI 국외이전 동의가 필요한 기능이에요/);
    assert.equal(net.calls.some(c => c.url.includes('generativelanguage')), false, `${name}: 403이면 Gemini 호출 없음`);
    const profileCall = net.calls.find(c => c.url.includes('/rest/v1/profiles'));
    assert.ok(profileCall, `${name}: profiles 동의 조회 호출`);
    assert.match(profileCall.url, /id=eq\.user-1/);
    assert.match(profileCall.url, /select=ai_transfer_agreed/);
    assert.equal(profileCall.headers.Authorization, 'Bearer token-ok', 'anon 키 환경에서는 사용자 토큰으로 본인 행 조회');
  }

  // 첨부(attachments) 요청에도 같은 가드가 먼저 적용된다: 잘못된 토큰 401, 동의 false 403
  resetNet();
  net.profileRows = [{ai_transfer_agreed: false}];
  net.gemini = goodChatReply;
  r = await call(chatApi.default, {body: {...goodChatBody, attachments: [{mimeType: 'image/png', data: 'QUJD'}]}, headers: {authorization: 'Bearer token-ok'}});
  assert.equal(r.status, 403, 'chat 첨부 요청도 동의 false → 403');
  assert.equal(net.calls.some(c => c.url.includes('generativelanguage')), false, '첨부 403이면 Gemini 호출 없음');
  resetNet();
  net.gemini = goodChatReply;
  r = await call(chatApi.default, {body: {...goodChatBody, attachments: [{mimeType: 'image/png', data: 'QUJD'}]}, headers: {authorization: 'Bearer expired-token'}});
  assert.equal(r.status, 401, 'chat 첨부 요청도 잘못된 토큰 → 401');
  assert.equal(net.calls.some(c => c.url.includes('generativelanguage')), false, '첨부 401이면 Gemini 호출 없음');

  // ── 4) 유효 토큰 + 동의 true → 200 / profiles 행 없음(레거시) → 허용 ──
  resetNet();
  net.profileRows = [{ai_transfer_agreed: true}];
  net.gemini = goodChatReply;
  r = await call(chatApi.default, {body: goodChatBody, headers: {authorization: 'Bearer token-ok'}});
  assert.equal(r.status, 200);

  resetNet();
  net.profileRows = [];
  net.gemini = goodChatReply;
  r = await call(chatApi.default, {body: goodChatBody, headers: {authorization: 'Bearer token-ok'}});
  assert.equal(r.status, 200, 'profiles 행이 없는 레거시 계정은 차단하지 않는다');

  resetNet();
  net.profileStatus = 404; // 테이블 미존재 등
  net.gemini = goodChatReply;
  r = await call(chatApi.default, {body: goodChatBody, headers: {authorization: 'Bearer token-ok'}});
  assert.equal(r.status, 200, '동의 조회 실패 시 레거시로 보고 허용');

  // ── 5) rate limit: 같은 유저 20회까지 허용, 21회째 429 ──
  resetNet();
  net.profileRows = [{ai_transfer_agreed: true}];
  net.gemini = goodChatReply;
  for (let i = 0; i < guard.RATE_LIMIT_MAX; i++) {
    r = await call(chatApi.default, {body: goodChatBody, headers: {authorization: 'Bearer token-ok'}});
    assert.equal(r.status, 200, `${i + 1}번째 요청 허용`);
  }
  const geminiCallsBefore = net.calls.filter(c => c.url.includes('generativelanguage')).length;
  r = await call(chatApi.default, {body: goodChatBody, headers: {authorization: 'Bearer token-ok'}});
  assert.equal(r.status, 429, '21번째 요청은 429');
  assert.equal(r.body.error, guard.MESSAGES.RATE_LIMITED);
  assert.equal(net.calls.filter(c => c.url.includes('generativelanguage')).length, geminiCallsBefore, '429이면 Gemini 호출 없음');
  // 다른 유저는 영향 없음
  r = await call(chatApi.default, {body: goodChatBody, headers: {authorization: 'Bearer token-ok-2'}});
  assert.equal(r.status, 200, '다른 유저 토큰은 별도 한도');

  // 비로그인 요청은 토큰 검증에서 바로 401 — IP를 바꿔도 우회할 수 없다
  resetNet();
  net.gemini = goodChatReply;
  for (let i = 0; i < 3; i++) {
    r = await call(chatApi.default, {body: goodChatBody, headers: {'x-forwarded-for': `1.2.3.${i}`}});
    assert.equal(r.status, 401, '비로그인 요청은 IP와 무관하게 401');
  }
  assert.equal(net.calls.some(c => c.url.includes('generativelanguage')), false, '비로그인은 Gemini 호출 없음');

  // ── 6) 입력 크기 제한(413) ──
  resetNet();
  net.gemini = goodChatReply;
  r = await call(chatApi.default, {body: {messages: Array.from({length: 31}, () => ({role: 'user', content: 'a'})), mode: 'record'}});
  assert.equal(r.status, 413, 'chat messages 30개 초과 → 413');
  assert.equal(net.calls.some(c => c.url.includes('generativelanguage')), false);

  resetNet();
  net.gemini = goodChatReply;
  r = await call(chatApi.default, {body: {messages: [{role: 'user', content: 'a'.repeat(4001)}], mode: 'record'}});
  assert.equal(r.status, 413, 'chat 메시지 4000자 초과 → 413');

  resetNet();
  net.gemini = goodChatReply;
  r = await call(chatApi.default, {body: {messages: [{role: 'user', content: 'ok'}], mode: 'record', context: {records: [{body: 'x'.repeat(31000)}]}}});
  assert.equal(r.status, 413, 'chat context 30,000자 초과 → 413');

  resetNet();
  net.gemini = okGemini(cardReply);
  r = await call(healthCardApi.default, {body: {messages: Array.from({length: 31}, () => ({role: 'user', content: 'a'}))}});
  assert.equal(r.status, 413, 'health-card messages 30개 초과 → 413');

  resetNet();
  net.gemini = okGemini(cardReply);
  r = await call(healthCardApi.default, {body: {text: 'a'.repeat(4001)}});
  assert.equal(r.status, 413, 'health-card text 4000자 초과 → 413');

  resetNet();
  net.gemini = okGemini(cardReply);
  r = await call(healthCardApi.default, {body: {text: 'ok', previous: {medications: ['a'.repeat(21000)]}}});
  assert.equal(r.status, 413, 'health-card previous 직렬화 20,000자 초과 → 413');

  resetNet();
  net.gemini = okGemini('ok');
  r = await call(transcribeApi.default, {body: {audioBase64: 'a'.repeat(transcribeApi.MAX_AUDIO_BASE64_LENGTH + 1)}});
  assert.equal(r.status, 413, 'transcribe base64 4.5MB 초과 → 413');
  assert.equal(transcribeApi.MAX_AUDIO_BASE64_LENGTH, Math.floor(4.5 * 1024 * 1024));

  // ── 7) 업스트림 원문·스택 비노출 ──
  resetNet();
  net.gemini = () => jsonRes(401, {error: {message: 'SECRET_UPSTREAM_DETAIL apiKey=AIza-secret'}});
  r = await call(chatApi.default, {body: goodChatBody});
  assert.equal(r.status, 401);
  assert.equal(r.body.error, chatApi.SAFE_SERVER_ERROR);
  assert.equal(JSON.stringify(r.body).includes('SECRET_UPSTREAM_DETAIL'), false, 'Gemini 원문 비노출');
  assert.equal(JSON.stringify(r.body).includes('AIza-secret'), false);
  assert.ok(errorLogs.some(l => l.includes('SECRET_UPSTREAM_DETAIL')), '원문은 서버 로그에만 남김');

  resetNet();
  net.gemini = () => jsonRes(503, {error: {message: 'overloaded SECRET_503'}});
  r = await call(chatApi.default, {body: goodChatBody});
  assert.equal(r.status, 503);
  assert.equal(r.body.error, chatApi.SAFE_OVERLOAD_ERROR);
  assert.equal(JSON.stringify(r.body).includes('SECRET_503'), false);
  assert.equal(net.calls.filter(c => c.url.includes('generativelanguage')).length, 5, '503은 같은 모델 1회 재시도 + 4개 모델 fallback 후 마지막 상태');

  resetNet();
  net.gemini = () => jsonRes(200, {candidates: [{content: {parts: [{text: 'not-json SECRET_PARSE'}]}}]});
  r = await call(chatApi.default, {body: goodChatBody});
  assert.equal(r.status, 500);
  assert.equal(r.body.error, chatApi.SAFE_SERVER_ERROR);
  assert.equal(JSON.stringify(r.body).includes('SECRET_PARSE'), false);

  resetNet();
  net.gemini = () => {throw new Error('SECRET_NETWORK_STACK');};
  r = await call(chatApi.default, {body: goodChatBody});
  assert.equal(r.status, 503, '모든 모델 네트워크 예외 → 과부하 안내(503)');
  assert.equal(r.body.error, chatApi.SAFE_OVERLOAD_ERROR);
  assert.equal(JSON.stringify(r.body).includes('SECRET_NETWORK_STACK'), false);
  assert.equal(net.calls.filter(c => c.url.includes('generativelanguage')).length, 4, '네트워크 예외도 다음 모델로 fallback');
  assert.ok(errorLogs.some(l => l.includes('SECRET_NETWORK_STACK')), '원문은 서버 로그에만 남김');

  resetNet();
  net.gemini = () => jsonRes(200, {candidates: [{content: {parts: [{text: '{broken SECRET_CARD'}]}}]});
  r = await call(healthCardApi.default, {body: {text: '약 없음'}});
  assert.equal(r.status, 500);
  assert.equal(r.body.error, healthCardApi.SAFE_SERVER_ERROR);
  assert.equal(JSON.stringify(r.body).includes('SECRET_CARD'), false);

  resetNet();
  net.gemini = () => jsonRes(401, {error: {message: 'API key invalid SECRET_STT'}});
  r = await call(transcribeApi.default, {body: {audioBase64: 'QUJD'}});
  assert.equal(r.status, 401);
  assert.equal(r.body.error, transcribeApi.SAFE_SERVER_ERROR);
  assert.equal(JSON.stringify(r.body).includes('SECRET_STT'), false);

  console.error = origConsoleError;
  global.fetch = origFetch;
  console.log('PASS: 보안 API — 토큰 검증(401), AI 국외이전 동의(403·레거시 허용), rate limit(유저/IP 20회→429), 입력 크기 제한(chat·health-card·transcribe 413), 업스트림 원문·스택 비노출');
})().catch(e => {console.error = origConsoleError; global.fetch = origFetch; console.error(e); process.exit(1);});
