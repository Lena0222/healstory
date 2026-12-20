// P0-5 고객센터 문의 API 테스트 — /api/support
// 입력 검증, 선택적 토큰 검증, Supabase support_inquiries 실제 저장(실패 시 500), Gmail 알림 메일(실패 무해)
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

const api = loadApi('api/support.js');
const handler = api.default;

process.env.SUPABASE_URL = 'https://test.supabase.co/';
process.env.SUPABASE_ANON_KEY = 'anon-key';
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;

const net = {validTokens: new Map([['token-ok', 'user-1']]), insertResponse: null, calls: []};
const origFetch = global.fetch;
global.fetch = async (url, init = {}) => {
  const u = String(url);
  net.calls.push({url: u, init});
  if (u.includes('/auth/v1/user')) {
    const token = String((init.headers || {}).Authorization || '').replace(/^Bearer\s+/i, '');
    if (net.validTokens.has(token)) return {ok: true, status: 200, json: async () => ({id: net.validTokens.get(token)})};
    return {ok: false, status: 401, json: async () => ({message: 'invalid'})};
  }
  if (u.includes('/rest/v1/support_inquiries')) {
    return typeof net.insertResponse === 'function' ? net.insertResponse() : net.insertResponse;
  }
  throw new Error('unexpected fetch ' + u);
};

async function call({body, headers = {}, method = 'POST'} = {}) {
  const out = {status: 200, body: null};
  const res = {
    status(code) {out.status = code; return res;},
    json(payload) {out.body = payload; return res;},
  };
  await handler({method, headers, body}, res);
  return out;
}

function resetNet() {
  net.calls = [];
  net.insertResponse = {ok: true, status: 201, text: async () => ''};
}

const goodBody = {email: 'me@example.com', title: '계정 · 저장 · 앱 사용', body: '로그인이 잘 안 돼요.'};
const origConsoleError = console.error;
const logs = [];
console.error = (...a) => {logs.push(a.map(String).join(' '));};

(async () => {
  assert.equal(api.SUPPORT_NOTIFY_EMAIL, 'jgim53722@gmail.com');
  assert.equal(api.SUPPORT_TABLE, 'support_inquiries');

  // ── 1) 메서드 · 입력 검증 ──
  resetNet();
  let r = await call({method: 'GET'});
  assert.equal(r.status, 405);

  resetNet();
  r = await call({body: {...goodBody, email: 'not-an-email'}});
  assert.equal(r.status, 400);
  assert.match(r.body.error, /이메일/);

  resetNet();
  r = await call({body: {...goodBody, title: '  '}});
  assert.equal(r.status, 400);

  resetNet();
  r = await call({body: {...goodBody, body: '   '}});
  assert.equal(r.status, 400);

  resetNet();
  r = await call({body: {...goodBody, title: 'a'.repeat(api.MAX_SUPPORT_TITLE_CHARS + 1)}});
  assert.equal(r.status, 413);

  resetNet();
  r = await call({body: {...goodBody, body: 'a'.repeat(api.MAX_SUPPORT_BODY_CHARS + 1)}});
  assert.equal(r.status, 413);
  assert.equal(net.calls.some(c => c.url.includes('support_inquiries')), false, '검증 실패 시 insert 없음');

  // ── 2) 잘못된 Authorization 토큰 → 401 ──
  resetNet();
  r = await call({body: goodBody, headers: {authorization: 'Bearer bad-token'}});
  assert.equal(r.status, 401);
  assert.equal(net.calls.some(c => c.url.includes('support_inquiries')), false);

  // ── 3) 비로그인 문의 저장 성공 → support_inquiries insert + 200 (SMTP 미설정이라 메일 스킵) ──
  resetNet();
  r = await call({body: {...goodBody, email: '  me@example.com ', body: ' 문의 내용 '}});
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, {ok: true, notified: false});
  const insertCall = net.calls.find(c => c.url.includes('/rest/v1/support_inquiries'));
  assert.ok(insertCall, 'support_inquiries insert 호출');
  assert.equal(insertCall.url, 'https://test.supabase.co/rest/v1/support_inquiries');
  assert.equal(insertCall.init.method, 'POST');
  assert.equal(insertCall.init.headers.apikey, 'anon-key');
  assert.equal(insertCall.init.headers.Authorization, 'Bearer anon-key');
  assert.equal(insertCall.init.headers.Prefer, 'return=minimal');
  const payload = JSON.parse(insertCall.init.body);
  assert.deepEqual(payload, {email: 'me@example.com', title: '계정 · 저장 · 앱 사용', body: '문의 내용', user_id: null});

  // ── 4) 로그인 토큰이 있으면 user_id 저장 ──
  resetNet();
  r = await call({body: goodBody, headers: {authorization: 'Bearer token-ok'}});
  assert.equal(r.status, 200);
  assert.equal(JSON.parse(net.calls.find(c => c.url.includes('support_inquiries')).init.body).user_id, 'user-1');

  // ── 5) DB 저장 실패 → 500 (가짜 접수 금지) ──
  resetNet();
  net.insertResponse = {ok: false, status: 500, text: async () => 'column "title" does not exist'};
  r = await call({body: goodBody});
  assert.equal(r.status, 500);
  assert.equal(r.body.error, api.SAFE_SUPPORT_ERROR);
  assert.equal(JSON.stringify(r.body).includes('column'), false, 'DB 원문 오류 비노출');

  resetNet();
  net.insertResponse = () => {throw new Error('network down SECRET');};
  r = await call({body: goodBody});
  assert.equal(r.status, 500);
  assert.equal(JSON.stringify(r.body).includes('SECRET'), false);

  // ── 6) SMTP 알림 메일 ──
  // 6-1) 환경변수 없으면 스킵
  delete process.env.SMTP_USER; delete process.env.SMTP_PASS;
  let mail = await api.sendSupportNotificationMail({email: 'me@example.com', title: '문의', body: '내용'});
  assert.deepEqual(mail, {sent: false, skipped: true});

  // 6-2) SMTP 있으면 smtp.gmail.com:465 로 운영자에게 발송
  process.env.SMTP_USER = 'sender@gmail.com';
  process.env.SMTP_PASS = 'app-password';
  const sentEmails = [];
  let transportCfg = null;
  const fakeFactory = (cfg) => {
    transportCfg = cfg;
    return {sendMail: async (msg) => {sentEmails.push(msg); return {messageId: '1'};}};
  };
  mail = await api.sendSupportNotificationMail({email: 'me@example.com', title: '로그인 · 이메일 인증', body: '인증 코드가 안 와요', userId: 'user-1'}, {transporterFactory: fakeFactory});
  assert.deepEqual(mail, {sent: true});
  assert.equal(transportCfg.host, 'smtp.gmail.com');
  assert.equal(transportCfg.port, 465);
  assert.equal(transportCfg.secure, true);
  assert.deepEqual(transportCfg.auth, {user: 'sender@gmail.com', pass: 'app-password'});
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].from, 'sender@gmail.com');
  assert.equal(sentEmails[0].to, 'jgim53722@gmail.com');
  assert.match(sentEmails[0].subject, /\[Healstory 문의\] 로그인 · 이메일 인증/);
  assert.match(sentEmails[0].text, /답변 이메일: me@example\.com/);
  assert.match(sentEmails[0].text, /회원 ID: user-1/);
  assert.match(sentEmails[0].text, /인증 코드가 안 와요/);

  // 6-3) 메일 발송 실패는 던지지 않고 {sent:false} (DB 저장 성공을 막지 않는다)
  mail = await api.sendSupportNotificationMail({email: 'me@example.com', title: 't', body: 'b'}, {transporterFactory: () => {throw new Error('SMTP_SECRET');}});
  assert.deepEqual(mail, {sent: false});
  mail = await api.sendSupportNotificationMail({email: 'me@example.com', title: 't', body: 'b'}, {transporterFactory: () => ({sendMail: async () => {throw new Error('SMTP_SECRET2');}})});
  assert.deepEqual(mail, {sent: false});
  assert.ok(logs.some(l => /email notify failed/i.test(l)), '메일 실패는 서버 로그로만');
  delete process.env.SMTP_USER; delete process.env.SMTP_PASS;

  console.error = origConsoleError;
  global.fetch = origFetch;
  console.log('PASS: /api/support — 입력·토큰 검증(400/401/405/413), support_inquiries 실제 insert·실패 500, Gmail SMTP 운영자 알림 메일·실패 무해');
})().catch(e => {console.error = origConsoleError; global.fetch = origFetch; console.error(e); process.exit(1);});
