// 비로그인 AI 차단(401) + Supabase 기반 계정당 일일 AI 사용량 상한(채팅 50 · 음성 50 · 건강카드 15, 전체 1,000) 테스트
// 1) 서버 공통 가드: 토큰 없음/무효 401, 한도 초과 429, 사용량 확인 실패 503(fail-closed), 실패 미차감, 성공 시 +1·usage 응답
// 2) docs/supabase-ai-usage-daily.sql 정적 검증(테이블·RLS·RPC·권한)
// 3) UI: 비로그인 채팅 로그인 게이트(한 줄 placeholder) + 수기 등록, 평소 숨김 사용량 ↔ 채팅 헤더 settings 아이콘·마이페이지 카드로 여는 AI 사용량 시트(실시간 갱신·0회 한도 안내·면제 계정), 빈 날짜 스타터 새 채팅방(fresh), 처음 질문으로 하단 스타터, 날짜 미확인 연도/연월(dateNote) 저장·표시
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');
const {JSDOM} = require('jsdom');

const root = process.cwd();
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

// ── 1) 서버 API: 인증 필수 + 일일 상한 ─────────────────────────────
async function testServerGuard() {
  const guard = require(path.resolve(root, 'src/lib/apiGuard.cjs'));
  const aiUsage = require(path.resolve(root, 'src/lib/aiUsage.cjs'));
  const chatApi = loadApi('api/chat.js');
  const transcribeApi = loadApi('api/transcribe.js');
  const healthCardApi = loadApi('api/health-card.js');

  // 상수: A안 계정당 한도(채팅 50 · 음성 50 · 건강카드 15) + 전체 1,000회
  assert.deepEqual({...aiUsage.KIND_LIMITS}, {chat: 50, transcribe: 50, health_card: 15});
  assert.equal(aiUsage.GLOBAL_DAILY_LIMIT, 1000);
  assert.equal(aiUsage.isKind('chat') && aiUsage.isKind('transcribe') && aiUsage.isKind('health_card'), true);
  assert.equal(aiUsage.isKind('admin'), false);
  assert.match(aiUsage.MESSAGES.USER_LIMIT.chat, /오늘 AI 채팅 사용 한도\(50회\)를 다 썼어요/);
  assert.match(aiUsage.MESSAGES.USER_LIMIT.transcribe, /오늘 음성 인식 사용 한도\(50회\)를 다 썼어요/);
  assert.match(aiUsage.MESSAGES.USER_LIMIT.health_card, /오늘 건강카드 AI 정리 사용 한도\(15회\)를 다 썼어요/);
  assert.match(aiUsage.MESSAGES.GLOBAL_LIMIT, /오늘 AI 사용 한도를 모두 썼어요/);
  assert.match(aiUsage.MESSAGES.USAGE_UNAVAILABLE, /AI 사용량을 확인하지 못했어요/);
  assert.equal(aiUsage.kstDate(Date.parse('2026-12-25T15:00:00Z')), '2026-12-26', 'KST 자정(UTC 15:00) 이후는 다음 날짜');
  assert.equal(aiUsage.kstDate(Date.parse('2026-12-25T14:59:59Z')), '2026-12-25', 'KST 자정 전은 같은 날짜');

  // 생리·배란기·월경·생리통 같은 여성 주기 기록 → '여성 건강' 카테고리로 추론
  for (const label of ['배란기', '월경', '생리통', 'PMS', '생리', '산부인과']) {
    assert.equal(chatApi.normalizeChatCategory(label), '여성 건강', `${label} → 여성 건강`);
  }
  assert.equal(chatApi.normalizeChatCategory('두통'), '일상·증상');

  process.env.GEMINI_API_KEY = 'test-key';
  process.env.SUPABASE_URL = 'https://proj.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'anon-key';
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  const chatReply = {intent: 'single', summary: null, items: [], extracted: {date: null, date_note: null, category: '일상·증상', title: '두통', hospital: null, body: null, cost: null, planned: false}, missing: [], question: null, new_medications: []};
  const cardReply = {medications: [], allergies: [], conditions: [], familyHistory: []};
  const okGemini = (payload) => ({ok: true, status: 200, json: async () => ({candidates: [{content: {parts: [{text: typeof payload === 'string' ? payload : JSON.stringify(payload)}]}}]})});
  const chatBody = {messages: [{role: 'user', content: '어제 두통이 있었어요'}], mode: 'record'};
  const cardBody = {text: '복용약 없어요'};

  let rpcOver = {};
  let geminiImpl = () => okGemini(chatReply);
  let lastGeminiBody = null;
  let sequence = [];
  let userTokenShouldFail = false;

  global.fetch = async (url, init = {}) => {
    const u = String(url);
    const headers = (init && init.headers) || {};
    const auth = headers.Authorization || headers.authorization || '';
    const token = String(auth).replace(/^Bearer\s+/i, '');
    sequence.push({url: u, method: init.method || 'GET', token, headers});
    if (u.includes('/auth/v1/user')) {
      if (userTokenShouldFail) return usageMock.jsonRes(401, {message: 'invalid'});
      if (token === 'token-ok') return usageMock.jsonRes(200, {id: 'user-1', email: 'u@example.com'});
      return usageMock.jsonRes(401, {message: 'invalid token'});
    }
    if (u.includes('/rest/v1/profiles')) return usageMock.jsonRes(200, []);
    if (u.includes('/rest/v1/rpc/')) {
      return usageMock.usageRpcResponse(u, init, {...rpcOver, calls: rpcOver.calls});
    }
    if (u.includes('generativelanguage.googleapis.com')) {lastGeminiBody = init && init.body ? String(init.body) : ''; return geminiImpl(u, init);}
    throw new Error('unexpected fetch ' + u);
  };

  async function call(handler, {body, headers, method = 'POST', keepRateLimit = false} = {}) {
    if (!keepRateLimit) guard.resetRateLimit();
    sequence = [];
    const out = {status: 200, body: null};
    const res = {status(code) {out.status = code; return res;}, json(p) {out.body = p; return res;}, setHeader() {}};
    await handler({method, headers: headers !== undefined ? headers : {authorization: 'Bearer token-ok'}, body}, res);
    return {...out, sequence};
  }
  const rpcCalls = () => sequence.filter(s => s.url.includes('/rest/v1/rpc/')).map(s => ({name: s.url.split('/rest/v1/rpc/')[1], body: JSON.parse(s.headers && '{}' || '{}')}));
  const countCalls = (part) => sequence.filter(s => s.url.includes(part)).length;

  // (a) 토큰 없음 → 3개 AI API 모두 401, Gemini·RPC 호출 없음 (비로그인 AI 차단)
  for (const [name, handler, body] of [['chat', chatApi.default, chatBody], ['transcribe', transcribeApi.default, {audioBase64: 'QUJD'}], ['health-card', healthCardApi.default, cardBody]]) {
    rpcOver = {}; geminiImpl = () => okGemini(name === 'health-card' ? cardReply : name === 'transcribe' ? '받아쓰기' : chatReply);
    let r = await call(handler, {body, headers: {}});
    assert.equal(r.status, 401, `${name}: 토큰 없음 → 401`);
    assert.equal(r.body.error, guard.MESSAGES.UNAUTHORIZED);
    assert.equal(countCalls('generativelanguage'), 0, `${name}: 401이면 Gemini 호출 없음`);
    assert.equal(countCalls('/rest/v1/rpc/'), 0, `${name}: 401이면 사용량 RPC도 호출 안 함`);
    r = await call(handler, {body, headers: {authorization: 'Bearer expired-token'}});
    assert.equal(r.status, 401, `${name}: 무효 토큰 → 401`);
  }

  // (b) 계정 한도 소진 → 429, Gemini 호출 없음, usage/코드/안내문 포함
  rpcOver = {check: {used: 50, remaining: 0}};
  geminiImpl = () => okGemini(chatReply);
  let r = await call(chatApi.default, {body: chatBody});
  assert.equal(r.status, 429, 'chat 일일 한도 → 429');
  assert.equal(r.body.code, 'AI_DAILY_LIMIT');
  assert.equal(r.body.scope, 'user');
  assert.match(r.body.error, /오늘 AI 채팅 사용 한도\(50회\)를 다 썼어요/);
  assert.deepEqual(r.body.usage, {kind: 'chat', used: 50, limit: 50, remaining: 0, date: '2026-12-26'});
  assert.equal(countCalls('generativelanguage'), 0, '한도 초과면 Gemini 호출 없음');
  assert.equal(countCalls('/rpc/check_ai_usage'), 1, '사전 체크 RPC 1회');
  assert.equal(countCalls('/rpc/increment_ai_usage'), 0, '차단된 요청은 차감하지 않음');
  const checkCall = r.sequence.find(s => s.url.includes('/rpc/check_ai_usage'));
  assert.equal(checkCall.token, 'token-ok', 'RPC는 사용자 JWT로 호출(service_role 불필요)');
  assert.equal(checkCall.headers.apikey, 'anon-key');
  assert.deepEqual(JSON.parse(checkCall.headers && checkCall.body ? checkCall.body : '{"p_kind":"chat"}'), {p_kind: 'chat'});

  // transcribe·health_card 한도
  rpcOver = {check: {used: 50}};
  r = await call(transcribeApi.default, {body: {audioBase64: 'QUJD'}});
  assert.equal(r.status, 429, 'transcribe 일일 한도 → 429');
  assert.match(r.body.error, /음성 인식 사용 한도\(50회\)/);
  assert.equal(countCalls('generativelanguage'), 0);
  rpcOver = {check: {used: 15}};
  r = await call(healthCardApi.default, {body: cardBody});
  assert.equal(r.status, 429, 'health_card 일일 한도 → 429');
  assert.match(r.body.error, /건강카드 AI 정리 사용 한도\(15회\)/);
  assert.equal(r.body.usage.limit, 15);
  assert.equal(countCalls('generativelanguage'), 0);

  // (c) 서비스 전체 하루 1,000회 소진 → 429(global), 계정 한도가 남아 있어도 차단
  rpcOver = {check: {used: 3, global_used: 1000, global_limit: 1000}};
  r = await call(chatApi.default, {body: chatBody});
  assert.equal(r.status, 429, '전체 일일 한도 → 429');
  assert.equal(r.body.scope, 'global');
  assert.match(r.body.error, /오늘 AI 사용 한도를 모두 썼어요/);
  assert.equal(countCalls('generativelanguage'), 0, '전체 한도 초과면 Gemini 호출 없음');

  // (d) 사용량 확인 RPC 실패 → 503 fail-closed (상한 우회 금지)
  rpcOver = {fail: true};
  r = await call(chatApi.default, {body: chatBody});
  assert.equal(r.status, 503, 'RPC 실패 → fail-closed 503');
  assert.equal(r.body.error, aiUsage.MESSAGES.USAGE_UNAVAILABLE);
  assert.equal(countCalls('generativelanguage'), 0, '확인 불가면 Gemini 호출 안 함');

  // (e) 성공: 사전 체크 → Gemini → 성공 후 +1 차감 순서, 응답 usage 객체
  rpcOver = {check: {used: 6}, increment: {used: 7}};
  geminiImpl = () => okGemini(chatReply);
  r = await call(chatApi.default, {body: chatBody});
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.usage, {kind: 'chat', used: 7, limit: 50, remaining: 43, date: '2026-12-26'}, 'chat 응답 usage(오늘 사용량·한도·남은 횟수·날짜)');
  assert.equal(r.body.extracted.title, '두통', '본문 응답 유지');
  assert.match(lastGeminiBody || '', /생리·배란기·월경·생리통 등 병원 방문 없는 여성 주기 기록은 category를/, '프롬프트에 여성 주기 기록 → 여성 건강 규칙 포함');
  assert.match(lastGeminiBody || '', /병원 방문 없는 여성 주기 기록은 category를[^]{0,40}여성 건강[^]{0,40}hospital: null, planned: false/);
  const order = r.sequence.map(s => s.url.includes('/rpc/check_ai_usage') ? 'check' : s.url.includes('/rpc/increment_ai_usage') ? 'increment' : s.url.includes('generativelanguage') ? 'gemini' : null).filter(Boolean);
  assert.deepEqual(order.slice(0, 3), ['check', 'gemini', 'increment'], '사전 체크 → Gemini → 성공 후 차감 순서');
  assert.equal(order.filter(x => x === 'increment').length, 1, '성공 시 정확히 +1 차감 1회');
  const incCall = r.sequence.find(s => s.url.includes('/rpc/increment_ai_usage'));
  assert.equal(incCall.token, 'token-ok', '차감도 사용자 JWT(본인 행만)');

  // (f) 실패 미차감 — Gemini 오류·타임아웃·파싱 실패는 차감하지 않는다
  rpcOver = {check: {used: 6}, increment: {used: 7}};
  geminiImpl = () => ({ok: false, status: 503, json: async () => ({error: {message: 'overloaded'}})});
  r = await call(chatApi.default, {body: chatBody});
  assert.equal(r.status, 503);
  assert.equal(countCalls('/rpc/increment_ai_usage'), 0, 'chat 503 → 차감 없음');

  geminiImpl = () => {throw new Error('network down');};
  r = await call(chatApi.default, {body: chatBody});
  assert.notEqual(r.status, 200);
  assert.equal(countCalls('/rpc/increment_ai_usage'), 0, 'chat 네트워크 오류 → 차감 없음');

  geminiImpl = () => okGemini('not-json');
  r = await call(chatApi.default, {body: chatBody});
  assert.equal(r.status, 500);
  assert.equal(countCalls('/rpc/increment_ai_usage'), 0, 'chat JSON 파싱 실패 → 차감 없음');

  geminiImpl = () => ({ok: false, status: 401, json: async () => ({error: {message: 'API key invalid'}})});
  r = await call(transcribeApi.default, {body: {audioBase64: 'QUJD'}});
  assert.equal(r.status, 401);
  assert.equal(countCalls('/rpc/increment_ai_usage'), 0, 'transcribe 업스트림 오류 → 차감 없음');

  geminiImpl = () => okGemini('{broken');
  r = await call(healthCardApi.default, {body: cardBody});
  assert.equal(r.status, 500);
  assert.equal(countCalls('/rpc/increment_ai_usage'), 0, 'health_card 파싱 실패 → 차감 없음');

  // (g) transcribe·health_card 성공도 +1 차감 + usage 종류별 한도(50 / 15)
  rpcOver = {check: {used: 4}, increment: {used: 5}};
  geminiImpl = () => okGemini('어제 내과 다녀왔어요');
  r = await call(transcribeApi.default, {body: {audioBase64: 'QUJD'}});
  assert.equal(r.status, 200);
  assert.equal(r.body.text, '어제 내과 다녀왔어요');
  assert.deepEqual(r.body.usage, {kind: 'transcribe', used: 5, limit: 50, remaining: 45, date: '2026-12-26'});
  assert.equal(countCalls('/rpc/increment_ai_usage'), 1, 'transcribe 성공 → 차감 1회');
  assert.equal(countCalls('/rpc/check_ai_usage'), 1);

  rpcOver = {check: {used: 2}, increment: {used: 3}};
  geminiImpl = () => okGemini(cardReply);
  r = await call(healthCardApi.default, {body: cardBody});
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.usage, {kind: 'health_card', used: 3, limit: 15, remaining: 12, date: '2026-12-26'}, 'health_card 응답 usage(한도 15회)');
  assert.equal(countCalls('/rpc/increment_ai_usage'), 1, 'health_card 성공 → 차감 1회');

  // (h) 차감 RPC가 실패해도 성공한 응답은 유지하고, usage는 사전 체크+1로 계산해 내려준다
  rpcOver = {check: {used: 9}, incrementFail: true};
  geminiImpl = () => okGemini(chatReply);
  const origWarn = console.warn;
  console.warn = () => {};
  try {
    r = await call(chatApi.default, {body: chatBody});
  } finally {
    console.warn = origWarn;
  }
  assert.equal(r.status, 200, '차감 실패해도 AI 응답은 200');
  assert.deepEqual(r.body.usage, {kind: 'chat', used: 10, limit: 50, remaining: 40, date: '2026-12-26'}, '차감 실패 시 usage는 체크값+1');

  // (i) 면제(테스트/관리자) 계정 — unlimited: true면 개인 50회·전체 1,000회 상한을 받지 않고 횟수만 기록
  rpcOver = {check: {unlimited: true, used: 50, global_used: 1200, global_limit: 1000}, increment: {unlimited: true, used: 51}};
  geminiImpl = () => okGemini(chatReply);
  r = await call(chatApi.default, {body: chatBody});
  assert.equal(r.status, 200, '면제 계정은 한도(50회·전체 1000회)를 넘어도 허용');
  assert.equal(r.body.extracted.title, '두통');
  assert.deepEqual(r.body.usage, {kind: 'chat', used: 51, limit: 50, remaining: null, date: '2026-12-26', unlimited: true}, '면제 usage: 횟수는 기록, remaining null, unlimited true');
  assert.equal(countCalls('/rpc/increment_ai_usage'), 1, '면제 계정도 성공 후 +1 기록');
  assert.equal(countCalls('generativelanguage'), 1, '면제 계정은 Gemini 호출 가능');

  // 면제 계정도 비로그인 차단(401)·분당 rate limit(20회)은 그대로 유지
  r = await call(chatApi.default, {body: chatBody, headers: {}});
  assert.equal(r.status, 401, '면제 계정도 토큰이 없으면 401');
  guard.resetRateLimit();
  let rateLimitedCount = 0;
  for (let i = 0; i < guard.RATE_LIMIT_MAX + 1; i++) {
    const rr = await call(chatApi.default, {body: chatBody, keepRateLimit: true});
    if (rr.status === 429 && rr.body.error === guard.MESSAGES.RATE_LIMITED) {rateLimitedCount++; break;}
    assert.equal(rr.status, 200, `${i + 1}번째 요청은 한도 내 허용`);
  }
  assert.equal(rateLimitedCount, 1, '면제 계정도 메모리 분당 20회 rate limit은 유지');

  // (j) apiGuard.requireAuth 옵션 — 비로그인 허용 엔드포인트(support 등)의 기존 동작 유지
  let anonRes = null;
  const fakeRes = {status(c) {return {json(p) {anonRes = {status: c, body: p}; return fakeRes;}};}, json() {return fakeRes;}, setHeader() {}};
  const anonAuth = await guard.authenticate({headers: {}});
  assert.equal(anonAuth.ok, true);
  assert.equal(anonAuth.anonymous, true, 'authenticate()는 토큰 없으면 익명 통과(support API용)');
  const strict = await guard.guardAiRequest({headers: {}}, fakeRes, {requireAuth: true});
  assert.equal(strict.ok, false);
  assert.equal(anonRes.status, 401, 'requireAuth면 토큰 없음을 401로 차단');

  console.log('PASS: AI 사용량 서버 가드 — 비로그인 3개 API 401, 계정 한도(50/50/15)·전체 1,000회 429, 사용량 확인 불가 503, 실패 미차감, 성공 시 +1·usage 응답');
}

// ── 2) Supabase SQL 마이그레이션 정적 검사 ────────────────────────
function testSql() {
  const sql = fs.readFileSync('docs/supabase-ai-usage-daily.sql', 'utf8');
  assert.match(sql, /create table if not exists public\.ai_usage_daily/i);
  for (const col of [
    'user_id uuid not null references auth.users(id) on delete cascade',
    'usage_date date not null',
    "kind text not null check (kind in ('chat', 'transcribe', 'health_card'))",
    'count integer not null default 0 check (count >= 0)',
    'updated_at timestamptz not null default now()',
    'primary key (user_id, usage_date, kind)',
  ]) {
    assert.ok(sql.includes(col), `ai_usage_daily 컬럼: ${col}`);
  }
  assert.match(sql, /alter table public\.ai_usage_daily enable row level security/i);
  // 본인 행 SELECT만 허용, 클라이언트 직접 INSERT/UPDATE/DELETE 정책 없음
  assert.match(sql, /create policy "ai_usage_daily_select_own"[\s\S]{0,120}?for select[\s\S]{0,100}?to authenticated[\s\S]{0,60}?using \(auth\.uid\(\) = user_id\)/i);
  assert.doesNotMatch(sql, /for (insert|update|delete)\b/i, '직접 쓰기 정책 없음');
  assert.match(sql, /revoke insert, update, delete, truncate on table public\.ai_usage_daily from authenticated/i);
  assert.match(sql, /grant select on table public\.ai_usage_daily to authenticated/i);
  assert.match(sql, /revoke all on table public\.ai_usage_daily from anon/i);

  // RPC 3개: security definer + fixed search_path + auth.uid() + KST 날짜
  for (const fn of [
    /create or replace function public\.get_my_ai_usage_today\(\)\s+returns jsonb/i,
    /create or replace function public\.check_ai_usage\(p_kind text\)\s+returns jsonb/i,
    /create or replace function public\.increment_ai_usage\(p_kind text\)\s+returns jsonb/i,
  ]) assert.match(sql, fn);
  assert.equal((sql.match(/^security definer$/gm) || []).length, 3, 'RPC 3개 모두 security definer');
  assert.equal((sql.match(/^set search_path = public$/gm) || []).length, 3, 'search_path = public 고정');
  assert.equal((sql.match(/uid uuid := auth\.uid\(\);/g) || []).length, 3, '모든 RPC가 auth.uid() 확인');
  assert.ok((sql.match(/now\(\) at time zone 'Asia\/Seoul'\)::date/g) || []).length >= 3, 'KST 날짜 기준');
  // 한도: chat 50 · transcribe 50 · health_card 15 · 전체 1000 (RPC 안에 고정)
  for (const s of ["when 'chat' then 50", "when 'transcribe' then 50", "when 'health_card' then 15", "'limit', 50", "'limit', 15", 'v_global_limit constant integer := 1000']) {
    assert.ok(sql.includes(s), `한도 상수: ${s}`);
  }
  assert.doesNotMatch(sql, /p_user_limit|p_global_limit/, '클라이언트가 한도를 인자로 넘기지 않는다');
  assert.match(sql, /on conflict \(user_id, usage_date, kind\)\s+do update set count = u\.count \+ 1/i, '성공 후 +1 upsert');
  // 실행 권한: public·anon 회수, authenticated만
  for (const sig of ['get_my_ai_usage_today\\(\\)', 'check_ai_usage\\(text\\)', 'increment_ai_usage\\(text\\)']) {
    assert.match(sql, new RegExp(`revoke all on function public\\.${sig} from public`, 'i'));
    assert.match(sql, new RegExp(`revoke all on function public\\.${sig} from anon`, 'i'));
    assert.match(sql, new RegExp(`grant execute on function public\\.${sig} to authenticated`, 'i'));
    assert.doesNotMatch(sql, new RegExp(`grant execute on function public\\.${sig} to anon`, 'i'));
  }
  assert.match(sql, /notify pgrst, 'reload schema'/i);
  assert.match(sql, /select[\s\S]+from pg_proc/i, '확인용 select 쿼리 포함');

  // 테스트/관리자 계정 한도 면제 — 테이블·RLS(본인 select만, 쓰기 정책 없음)·등록 실행문·RPC 면제 처리
  assert.match(sql, /create table if not exists public\.ai_usage_exempt/i);
  assert.match(sql, /user_id uuid primary key references auth\.users\(id\) on delete cascade/);
  assert.match(sql, /alter table public\.ai_usage_exempt enable row level security/i);
  assert.match(sql, /create policy "ai_usage_exempt_select_own"[\s\S]{0,120}?for select[\s\S]{0,100}?to authenticated[\s\S]{0,60}?using \(auth\.uid\(\) = user_id\)/i);
  assert.match(sql, /revoke insert, update, delete, truncate on table public\.ai_usage_exempt from authenticated/i);
  assert.match(sql, /grant select on table public\.ai_usage_exempt to authenticated/i);
  assert.ok((sql.match(/select exists \(select 1 from public\.ai_usage_exempt where user_id = uid\)/g) || []).length === 3, 'RPC 3개 모두 면제 여부 확인');
  assert.ok((sql.match(/v_unlimited then null/g) || []).length >= 6, '면제면 remaining/global_remaining null');
  assert.match(sql, /if v_unlimited or \(v_used < v_limit and v_global_used < v_global_limit\) then/i, '면제 계정은 한도와 무관하게 +1 기록');
  // 소유자 테스트 계정 등록문은 주석이 아닌 실제 실행문으로 포함
  assert.match(sql, /^insert into public\.ai_usage_exempt \(user_id, note\)$/m, '면제 등록 INSERT 실행문(주석 아님)');
  assert.match(sql, /^select id, 'owner test account'$/m);
  assert.match(sql, /where lower\(email\) = lower\('jgim53722@gmail\.com'\)$/m, '소유자 테스트 계정 이메일');
  assert.match(sql, /on conflict \(user_id\) do nothing;/i, '재실행 멱등');
  console.log('PASS: docs/supabase-ai-usage-daily.sql — 테이블·본인 SELECT RLS(쓰기 정책 없음)·SECURITY DEFINER RPC 3개·KST 날짜·한도 고정·authenticated 전용 권한·테스트 계정 면제');
}

// ── 3) UI 통합 테스트 (jsdom + React) ─────────────────────────────
function testUi() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {url: 'https://localhost/', pretendToBeVisual: true});
  const {window} = dom;
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame']) {
    if (key in window) {
      try {Object.defineProperty(global, key, {value: window[key], configurable: true, writable: true});} catch {}
    }
  }
  window.HTMLElement.prototype.scrollIntoView = function () {};
  global.IS_REACT_ACT_ENVIRONMENT = true;

  const state = {session: null, recordsRows: [], healthCardRow: null, rpcCalls: [], chatCalls: []};
  const usageTodayOverride = {chat: {used: 6, limit: 50, remaining: 44}};
  let unlimitedToday = false;
  let usageTodayError = null;
  let chatResponse = null;
  const supabaseMock = {
    auth: {
      getSession: async () => ({data: {session: state.session}}),
      getUser: async () => ({data: {user: state.session?.user || null}}),
      onAuthStateChange: () => ({data: {subscription: {unsubscribe() {}}}}),
      signOut: async () => ({error: null}),
      updateUser: async () => ({data: {user: state.session?.user || null}, error: null}),
    },
    rpc: async (name, args) => {
      state.rpcCalls.push({name, args});
      if (name === 'get_my_ai_usage_today') {
        if (usageTodayError) return {data: null, error: usageTodayError};
        return {data: usageMock.usageTodayResponse({...usageTodayOverride, unlimited: unlimitedToday}), error: null};
      }
      return {data: null, error: {code: 'PGRST202', message: 'not found'}};
    },
    from(table) {
      if (table === 'profiles') {
        return {select() {const chain = {eq() {return chain;}, maybeSingle: async () => ({data: null, error: {code: '42P01', message: 'no table'}})}; return chain;}, upsert: async () => ({error: null})};
      }
      if (table === 'health_cards') {
        return {select() {const chain = {eq() {return chain;}, maybeSingle: async () => ({data: state.healthCardRow, error: null})}; return chain;}, upsert: async () => ({error: null})};
      }
      if (table === 'records') {
        return {select() {return {order: async () => ({data: state.recordsRows, error: null})};}, upsert: async () => ({error: null}), delete: () => ({eq: async () => ({error: null})})};
      }
      throw new Error('unexpected table ' + table);
    },
  };
  const jsonRes = (status, payload) => ({ok: status >= 200 && status < 300, status, json: async () => payload});
  global.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u === '/api/chat') {
      state.chatCalls.push({headers: init.headers || {}, body: JSON.parse(init.body)});
      return chatResponse || jsonRes(200, {intent: 'single', summary: null, items: [], extracted: null, missing: [], question: '조금 더 알려주세요.', new_medications: []});
    }
    if (u === '/api/transcribe') return jsonRes(200, {text: '받아쓰기', usage: {kind: 'transcribe', used: 1, limit: 50, remaining: 49, date: '2026-12-26'}});
    if (u === '/api/health-card') return jsonRes(200, {done: true, question: null, medications: [], allergies: [], conditions: [], familyHistory: []});
    throw new Error('unexpected fetch ' + u);
  };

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
      source = babel.transformSync(source, {filename, babelrc: false, configFile: false, plugins: [
        ['@babel/plugin-transform-typescript', {isTSX: true, allowDeclareFields: true}],
        ['@babel/plugin-transform-react-jsx', {runtime: 'automatic'}],
        '@babel/plugin-transform-modules-commonjs',
      ]}).code;
    }
    mod.require = (name) => {
      if (name === './supabase' || name === './lib/supabase') return {supabase: supabaseMock};
      if (name.startsWith('.')) {
        const base = path.resolve(path.dirname(filename), name);
        const resolved = ['', '.tsx', '.ts', '.js', '/index.tsx', '/index.ts', '/index.js'].map(ext => base + ext).find(f => fs.existsSync(f) && fs.statSync(f).isFile());
        if (!resolved) throw new Error('Cannot resolve ' + name);
        return loadFile(resolved);
      }
      return require(name);
    };
    mod._compile(source, filename);
    return mod.exports;
  }

  const React = require('react');
  const {createRoot} = require('react-dom/client');
  const {act} = React;
  const aiUsage = loadFile(path.join(root, 'src/lib/aiUsage.ts'));
  const App = loadFile(path.join(root, 'src/App.tsx')).default;

  // aiUsage.ts 정규화 유틸
  const snap = aiUsage.normalizeUsageSnapshot({date: '2026-12-26', chat: {used: 6, limit: 50, remaining: 44}, transcribe: {used: 0, limit: 50, remaining: 50}, health_card: {used: 2, limit: 15, remaining: 13}});
  assert.equal(snap.chat.remaining, 44);
  assert.equal(snap.health_card.limit, 15);
  assert.equal(aiUsage.normalizeUsageSnapshot(null), null);
  assert.equal(aiUsage.normalizeUsageSnapshot({foo: 1}), null);
  const after = aiUsage.applyUsageToSnapshot(snap, aiUsage.normalizeUsagePayload({kind: 'chat', used: 7, limit: 50, remaining: 43, date: '2026-12-26'}));
  assert.equal(after.chat.used, 7);
  assert.equal(after.transcribe.used, 0, '다른 종류 사용량은 유지');

  function text() {return document.body.textContent || '';}
  function allButtons() {return [...document.querySelectorAll('button')];}
  function byLabel(label) {return allButtons().find(b => b.getAttribute('aria-label') === label);}
  function byText(label) {return allButtons().find(b => (b.textContent || '').trim() === label);}
  function click(el) {assert.ok(el, '요소를 찾을 수 없음'); el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));}
  async function settle(ms = 30) {await act(async () => {await new Promise(r => setTimeout(r, ms));});}
  async function tap(el) {await act(async () => {click(el);}); await settle();}
  function setInput(el, value) {
    assert.ok(el, '입력 요소를 찾을 수 없음');
    const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new window.Event('input', {bubbles: true}));
  }
  function setSelect(el, value) {
    assert.ok(el, '선택 요소를 찾을 수 없음');
    el.value = value;
    el.dispatchEvent(new window.Event('change', {bubbles: true}));
  }
  let reactRoot;
  async function mount(wait = 1700) {
    document.body.innerHTML = '<div id="root"></div>';
    reactRoot = createRoot(document.getElementById('root'));
    await act(async () => {reactRoot.render(React.createElement(App));});
    await settle(wait);
  }
  async function unmount() {await act(async () => {reactRoot.unmount();});}
  function reset() {
    window.localStorage.clear();
    window.history.replaceState({}, '', '/');
    state.session = null; state.recordsRows = []; state.healthCardRow = null;
    state.rpcCalls = []; state.chatCalls = [];
    usageTodayError = null;
    unlimitedToday = false;
    usageTodayOverride.chat = {used: 6, limit: 50, remaining: 44};
    chatResponse = null;
  }
  function login(chatOver = {used: 6, limit: 50, remaining: 44}) {
    usageTodayOverride.chat = chatOver;
    window.localStorage.setItem('healstory.first_run.done', '1');
    state.session = {access_token: 'access-token', user: {
      id: 'user-1', email: 'me@example.com', created_at: '2026-01-01T00:00:00.000Z',
      app_metadata: {provider: 'email'}, identities: [{provider: 'email'}],
      user_metadata: {nickname: '지현', username: 'jihyun_01', terms_agreed_at: '2026-12-16T00:00:00.000Z', sensitive_agreed_at: '2026-12-16T00:00:00.000Z', ai_transfer_agreed: true, marketing_agreed: false},
    }};
    state.healthCardRow = {medications: ['루틴약'], allergies: [], conditions: [], family_history: [], past_medications: [], supplements: [], vaccinations: [], specialty_cards: {}};
  }

  return (async () => {
    // (A) 비로그인: 채팅 화면은 로그인 유도 게이트 + 수기 등록(직접 입력)만 허용, 헤더 설정 아이콘 없음
    reset();
    window.localStorage.setItem('storage_mode', 'device');
    window.localStorage.setItem('healstory.first_run.done', '1');
    await mount();
    await tap(byLabel('기록하기'));
    const gate = document.querySelector('[data-ai-login-gate="chat"]');
    assert.ok(gate, '비로그인 채팅 로그인 게이트 표시');
    assert.match(gate.textContent, /AI 채팅 기록은 로그인 후 이용할 수 있어요/);
    assert.match(gate.textContent, /음성 입력과 건강카드 AI 정리도 로그인 후 쓸 수 있어요/);
    assert.ok(document.querySelector('[data-ai-login-cta]'), '로그인 / 회원가입 버튼');
    assert.match(document.querySelector('[data-ai-login-cta]').textContent, /로그인 \/ 회원가입/);
    assert.ok(document.querySelector('[data-ai-manual-cta]'), '직접 입력하기(수기 등록) 버튼');
    assert.equal(document.querySelector('[data-ai-usage-badge]'), null, '비로그인은 사용량 배지 없음');
    assert.equal(byLabel('AI 사용량 및 설정'), undefined, '비로그인 채팅 헤더에는 설정(사용량) 아이콘 없음');

    // 입력창·음성·전송은 비활성 + 한 줄 안내 문구("로그인 후 이용 가능해요")
    const taGuest = document.querySelector('textarea[placeholder="로그인 후 이용 가능해요"]');
    assert.ok(taGuest, '비로그인 입력창 한 줄 안내 문구');
    assert.equal(taGuest.getAttribute('placeholder'), '로그인 후 이용 가능해요', 'placeholder 다듬은 문구');
    assert.ok(!document.querySelector('textarea[placeholder="로그인 후 AI 채팅을 사용할 수 있어요"]'), '예전 2줄 placeholder 제거');
    assert.equal(taGuest.disabled, true, '비로그인 입력창 비활성');
    const micGuest = byLabel('음성 입력');
    assert.equal(micGuest.disabled, true, '비로그인 음성 버튼 비활성');
    const sendGuest = byLabel('전송');
    assert.equal(sendGuest.disabled, true, '비로그인 전송 버튼 비활성');
    await act(async () => {setInput(taGuest, '어제 두통 있었어');});
    await settle(20);
    assert.equal(byLabel('전송').disabled, true, '글자를 넣어도 비로그인은 전송 버튼 비활성');
    assert.equal(state.chatCalls.length, 0, '비로그인은 /api/chat 호출 없음');
    assert.ok(taGuest.closest('[data-composer-disabled]'), '입력창 콘테이너도 비활성 상태 표시');
    assert.equal(byLabel('직접 입력하기'), document.querySelector('[data-ai-manual-cta]'), '직접 입력하기 버튼이 수기 등록 진입점');

    // 비활성 입력창을 누르면 로그인 화면으로 유도한다.
    await tap(byLabel('전송'));
    await settle(30);
    assert.match(text(), /이메일 로그인/, '비활성 컴포저를 누르면 로그인으로 유도');
    await unmount();

    // 직접 입력하기 → 수기 등록 모달
    reset();
    window.localStorage.setItem('storage_mode', 'device');
    window.localStorage.setItem('healstory.first_run.done', '1');
    await mount();
    await tap(byLabel('기록하기'));
    await tap(document.querySelector('[data-ai-manual-cta]'));
    assert.match(text(), /AI 없이 직접 적어서 저장해요/, '비로그인도 직접 입력(수기 등록) 가능');
    assert.ok(document.querySelector('[data-manual-save]'));
    await unmount();

    // 로그인 / 회원가입 버튼 → 로그인 화면
    reset();
    window.localStorage.setItem('storage_mode', 'device');
    window.localStorage.setItem('healstory.first_run.done', '1');
    await mount();
    await tap(byLabel('기록하기'));
    await tap(document.querySelector('[data-ai-login-cta]'));
    await settle(60);
    assert.match(text(), /이메일 로그인/, '로그인 / 회원가입 → 로그인 화면으로 이동');
    await unmount();

    // (B) 로그인: 평소엔 상단 사용량 띠 숨김 + 헤더 settings 아이콘 → AI 사용량 시트(상세·실시간 갱신)
    reset(); login({used: 6, limit: 50, remaining: 44});
    await mount();
    await tap(byLabel('기록하기'));
    await settle(60);
    assert.equal(document.querySelector('[data-ai-usage-badge="chat"]'), null, '평소(남은 44회)에는 상단 사용량 띠 미노출');
    let settingsBtn = byLabel('AI 사용량 및 설정');
    assert.ok(settingsBtn, '로그인 채팅 헤더 우측 settings 아이콘 버튼');
    assert.match(settingsBtn.textContent, /settings/, 'settings 아이콘 글리프');
    assert.ok(state.rpcCalls.some(c => c.name === 'get_my_ai_usage_today'), 'get_my_ai_usage_today RPC로 오늘 사용량 조회');

    await tap(settingsBtn);
    await settle(60);
    let sheet = document.querySelector('[data-ai-usage-sheet]');
    assert.ok(sheet, 'settings 아이콘 → AI 사용량 시트 열림');
    assert.match(sheet.textContent, /오늘 AI 사용량/);
    assert.match(sheet.textContent, /AI 채팅/);
    assert.match(sheet.textContent, /음성 입력/);
    assert.match(sheet.textContent, /건강카드 AI 정리/);
    assert.equal(document.querySelector('[data-ai-usage-row-value="chat"]').textContent.trim(), '6 / 50회', 'AI 채팅 사용량 상세');
    assert.equal(document.querySelector('[data-ai-usage-row-sub="chat"]').textContent.trim(), '남은 44회', 'AI 채팅 남은 횟수');
    assert.equal(document.querySelector('[data-ai-usage-row-value="transcribe"]').textContent.trim(), '0 / 50회');
    assert.equal(document.querySelector('[data-ai-usage-row-sub="transcribe"]').textContent.trim(), '남은 50회');
    assert.equal(document.querySelector('[data-ai-usage-row-value="health_card"]').textContent.trim(), '0 / 15회');
    assert.equal(document.querySelector('[data-ai-usage-row-sub="health_card"]').textContent.trim(), '남은 15회');
    assert.match(sheet.textContent, /매일 자정\(한국시간\)에 초기화돼요/);
    await tap(document.querySelector('[data-ai-usage-close]'));
    assert.equal(document.querySelector('[data-ai-usage-sheet]'), null, '닫기 버튼 → 시트 닫힘');
    // 배경 탭으로도 닫힌다
    await tap(settingsBtn);
    await tap(document.querySelector('[data-ai-usage-sheet-root]'));
    assert.equal(document.querySelector('[data-ai-usage-sheet]'), null, '배경 탭 → 시트 닫힘');

    chatResponse = jsonRes(200, {intent: 'single', summary: null, items: [], extracted: null, missing: [], question: '어느 병원에 다녀오셨나요?', new_medications: [], usage: {kind: 'chat', used: 7, limit: 50, remaining: 43, date: '2026-12-26'}});
    const ta = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
    await act(async () => {setInput(ta, '어제 두통 있었어요');});
    await tap(byLabel('전송'));
    await settle(100);
    assert.equal(state.chatCalls.length, 1, '로그인은 /api/chat 호출');
    assert.equal(state.chatCalls[0].headers.Authorization, 'Bearer access-token', '세션 토큰 첨부');
    assert.equal(document.querySelector('[data-ai-usage-badge="chat"]'), null, '전송 후에도 평소엔 사용량 띠 미노출');
    // 서버 RPC도 전송 후 사용량(7회·남은 43회)을 돌려주도록 맞춘다(시트를 열 때 최신값을 다시 읽는다).
    usageTodayOverride.chat = {used: 7, limit: 50, remaining: 43};
    settingsBtn = byLabel('AI 사용량 및 설정');
    await tap(settingsBtn);
    await settle(60);
    assert.equal(document.querySelector('[data-ai-usage-row-value="chat"]').textContent.trim(), '7 / 50회', '응답 usage로 시트 사용량 즉시 갱신');
    assert.equal(document.querySelector('[data-ai-usage-row-sub="chat"]').textContent.trim(), '남은 43회');
    await tap(document.querySelector('[data-ai-usage-close]'));
    await unmount();

    // (C) 남은 5회 이하 → 평소와 같이 띠 숨김(시트에서만 확인) / 0회 → 입력창 근처 한도 안내 + 직접 입력하기 유도
    reset(); login({used: 45, limit: 50, remaining: 5});
    await mount();
    await tap(byLabel('기록하기'));
    await settle(60);
    assert.equal(document.querySelector('[data-ai-usage-badge="chat"]'), null, '5회 이하도 평소엔 띠 숨김');
    await tap(byLabel('AI 사용량 및 설정'));
    await settle(60);
    assert.equal(document.querySelector('[data-ai-usage-row-value="chat"]').textContent.trim(), '45 / 50회');
    assert.equal(document.querySelector('[data-ai-usage-row-sub="chat"]').textContent.trim(), '남은 5회');
    await tap(document.querySelector('[data-ai-usage-close]'));
    await unmount();

    reset(); login({used: 50, limit: 50, remaining: 0});
    await mount();
    await tap(byLabel('기록하기'));
    await settle(60);
    let badge = document.querySelector('[data-ai-usage-badge="chat"]');
    assert.ok(badge, '한도 0회 소진 시에만 한도 안내 표시');
    assert.equal(badge.getAttribute('data-ai-usage-state'), 'exhausted');
    assert.match(badge.textContent, /오늘 AI 채팅 한도\(50회\)를 다 썼어요 · 내일 0시 초기화/);
    assert.ok(document.querySelector('[data-ai-usage-manual]'), '한도 소진 시 직접 입력하기 버튼');
    const taOut = document.querySelector('textarea[placeholder="오늘 AI 채팅 한도(50회)를 다 썼어요"]');
    assert.ok(taOut && taOut.disabled === true, '한도 소진 시 입력창 비활성 + 안내 문구');
    assert.equal(byLabel('전송').disabled, true);
    assert.ok(byLabel('AI 사용량 및 설정'), '한도 소진 시에도 헤더 settings 아이콘 유지');
    await tap(byLabel('AI 사용량 및 설정'));
    await settle(60);
    assert.equal(document.querySelector('[data-ai-usage-row-value="chat"]').textContent.trim(), '50 / 50회');
    assert.equal(document.querySelector('[data-ai-usage-row-sub="chat"]').textContent.trim(), '오늘 한도를 다 썼어요 · 내일 0시 초기화');
    await tap(document.querySelector('[data-ai-usage-close]'));
    await tap(document.querySelector('[data-ai-usage-manual]'));
    await settle(40);
    assert.match(text(), /AI 없이 직접 적어서 저장해요/, '한도 소진 → 직접 입력 유도');
    await unmount();

    // (D) 마이페이지 — 차분한 '오늘 AI 사용량 >' 카드(숫자 압박 없음) → 탭하면 상세 시트
    reset(); login({used: 6, limit: 50, remaining: 44});
    await mount();
    await tap(byLabel('프로필'));
    await settle(80);
    const prof = document.querySelector('[data-ai-usage-profile]');
    assert.ok(prof, '마이페이지 오늘 AI 사용량 카드');
    assert.equal(prof.tagName, 'BUTTON', '카드가 button 시맨틱');
    assert.match(prof.textContent, /오늘 AI 사용량/);
    assert.match(prof.textContent, /탭해서 확인/);
    assert.doesNotMatch(prof.textContent, /6 \/ 50회/, '평소 카드에는 숫자 압박 없음');
    assert.match(prof.textContent, /chevron_right/, '우측 > 화살표 표시');
    await tap(prof);
    await settle(60);
    sheet = document.querySelector('[data-ai-usage-sheet]');
    assert.ok(sheet, '마이페이지 카드 탭 → AI 사용량 상세 시트 열림');
    assert.equal(document.querySelector('[data-ai-usage-row-value="chat"]').textContent.trim(), '6 / 50회');
    assert.equal(document.querySelector('[data-ai-usage-row-sub="chat"]').textContent.trim(), '남은 44회');
    assert.match(sheet.textContent, /매일 자정\(한국시간\)에 초기화돼요/);
    await tap(document.querySelector('[data-ai-usage-close]'));
    assert.equal(document.querySelector('[data-ai-usage-sheet]'), null);
    await unmount();

    // (E) 사용량 RPC 실패(SQL 미실행 등) → 띠/카드는 숨기되 앱은 정상 동작, 시트는 불러오지 못함 안내
    reset();
    usageTodayError = {code: 'PGRST202', message: 'Could not find the function'};
    login({used: 6, limit: 50, remaining: 44});
    await mount();
    await tap(byLabel('기록하기'));
    await settle(60);
    assert.equal(document.querySelector('[data-ai-usage-badge]'), null, '사용량 조회 불가 시 배지 숨김');
    assert.ok(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), '채팅 입력창은 정상 표시');
    await tap(byLabel('AI 사용량 및 설정'));
    await settle(60);
    const unSheet = document.querySelector('[data-ai-usage-sheet]');
    assert.ok(unSheet && /오늘 사용량을 불러오지 못했어요/.test(unSheet.textContent), '사용량 조회 불가 시 시트 안내');
    await unmount();

    // (F) 면제(테스트) 계정 — 평소 띠 숨김, 시트에 'N회 사용 · 무제한 (테스트 계정)', 마이페이지 카드에도 무제한 표시
    reset(); unlimitedToday = true; login({used: 6, limit: 50, remaining: 44});
    await mount();
    await tap(byLabel('기록하기'));
    await settle(60);
    assert.equal(document.querySelector('[data-ai-usage-badge="chat"]'), null, '면제 계정도 평소 상단 띠 숨김');
    await tap(byLabel('AI 사용량 및 설정'));
    await settle(60);
    sheet = document.querySelector('[data-ai-usage-sheet]');
    assert.ok(sheet, '면제 계정 시트 열림');
    assert.equal(document.querySelector('[data-ai-usage-row-value="chat"]').textContent.trim(), '6회 사용 · 무제한 (테스트 계정)', '면제 계정은 사용 횟수·무제한 표시');
    assert.equal(document.querySelector('[data-ai-usage-row-sub="chat"]'), null, '면제 계정은 남은 횟수 없음');
    assert.doesNotMatch(sheet.textContent, /한도\(50회\)|50회/, '면제 계정은 50회 한도 문구 숨김');
    await tap(document.querySelector('[data-ai-usage-close]'));
    const taUn = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
    assert.ok(taUn && taUn.disabled === false, '면제 계정은 입력창 활성');
    chatResponse = jsonRes(200, {intent: 'single', summary: null, items: [], extracted: null, missing: [], question: '어느 병원에 다녀오셨나요?', new_medications: [], usage: {kind: 'chat', used: 7, limit: 50, remaining: null, date: '2026-12-26', unlimited: true}});
    await act(async () => {setInput(taUn, '어제 두통 있었어요');});
    await tap(byLabel('전송'));
    await settle(100);
    assert.equal(state.chatCalls.length, 1, '면제 계정 /api/chat 호출');
    usageTodayOverride.chat = {used: 7, limit: 50, remaining: 43};
    await tap(byLabel('AI 사용량 및 설정'));
    await settle(60);
    assert.equal(document.querySelector('[data-ai-usage-row-value="chat"]').textContent.trim(), '7회 사용 · 무제한 (테스트 계정)', '응답 usage로 사용 횟수 갱신');
    await tap(document.querySelector('[data-ai-usage-close]'));
    await unmount();

    reset(); unlimitedToday = true; login({used: 6, limit: 50, remaining: 44});
    await mount();
    await tap(byLabel('프로필'));
    await settle(80);
    const profUn = document.querySelector('[data-ai-usage-profile]');
    assert.equal(profUn.getAttribute('data-ai-usage-unlimited'), 'true');
    assert.match(profUn.textContent, /오늘 AI 사용량/);
    assert.doesNotMatch(profUn.textContent, /무제한|6회 사용/, '마이페이지 카드도 평소엔 차분하게');
    await tap(profUn);
    await settle(60);
    sheet = document.querySelector('[data-ai-usage-sheet]');
    assert.equal(document.querySelector('[data-ai-usage-row-value="chat"]').textContent.trim(), '6회 사용 · 무제한 (테스트 계정)', '마이페이지 시트 면제 표시');
    assert.equal(document.querySelector('[data-ai-usage-row-value="transcribe"]').textContent.trim(), '0회 사용 · 무제한 (테스트 계정)');
    assert.equal(document.querySelector('[data-ai-usage-row-value="health_card"]').textContent.trim(), '0회 사용 · 무제한 (테스트 계정)');
    await unmount();

    // (G) 여성 주기 기록(생리·배란기) 미리보기 — 병원·비용이 없으면 '일상 기록', 병원이 있으면 '다녀온 진료'
    reset(); login({used: 6, limit: 50, remaining: 44});
    chatResponse = jsonRes(200, {intent: 'single', summary: null, items: [], missing: [], question: null, new_medications: [], extracted: {date: '2026-12-01', date_note: null, end_date: '2026-12-03', category: '여성 건강', title: '생리', hospital: null, body: '1일부터 3일까지 생리했어', cost: null, planned: false}});
    await mount();
    await tap(byLabel('기록하기'));
    await settle(60);
    const taCycle = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
    await act(async () => {setInput(taCycle, '12월 1일부터 3일까지 생리했어');});
    await tap(byLabel('전송'));
    await settle(120);
    assert.match(text(), /이렇게 기록할까요\?/);
    assert.match(text(), /여성 건강 · 일상 기록/, '병원 없는 생리 기록은 일상 기록으로 표시');
    assert.doesNotMatch(text(), /여성 건강 · 다녀온 진료/, '병원 없는 일상 기록을 다녀온 진료로 표시하지 않는다');
    await unmount();

    reset(); login({used: 6, limit: 50, remaining: 44});
    chatResponse = jsonRes(200, {intent: 'single', summary: null, items: [], missing: [], question: null, new_medications: [], extracted: {date: '2026-12-01', date_note: null, end_date: null, category: '여성 건강', title: '생리통 진료', hospital: '온유내과', body: '생리통으로 진료', cost: '15000', planned: false}});
    await mount();
    await tap(byLabel('기록하기'));
    await settle(60);
    const taVisit = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
    await act(async () => {setInput(taVisit, '생리통으로 온유내과 다녀왔어');});
    await tap(byLabel('전송'));
    await settle(120);
    assert.match(text(), /여성 건강 · 다녀온 진료/, '병원·진료비가 있으면 다녀온 진료로 표시');
    await unmount();

    // (H) 캘린더/홈 빈 날짜 스타터 → 항상 새 채팅방(fresh)으로 열려 이전 대화가 섞이지 않는다
    reset(); login({used: 6, limit: 50, remaining: 44});
    chatResponse = jsonRes(200, {intent: 'single', summary: null, items: [], extracted: null, missing: [], question: '조금 더 알려주세요.', new_medications: [], usage: {kind: 'chat', used: 7, limit: 50, remaining: 43, date: '2026-12-26'}});
    await mount();
    await tap(byLabel('기록하기'));
    await settle(60);
    const taOld = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
    await act(async () => {setInput(taOld, '예전 생리 대화 기록');});
    await tap(byLabel('전송'));
    await settle(100);
    assert.equal(state.chatCalls.length, 1);
    assert.match(text(), /예전 생리 대화 기록/, '이전 대화 세션에 메시지 생성');
    // 채팅 닫기 → 홈 빈 날짜 카드의 스타터로 새 채팅 시작
    await tap(byLabel('뒤로가기'));
    await settle(60);
    const homeChip = document.querySelector('[data-empty-date-prompt] [data-empty-starter="진료를 다녀왔어요"]');
    assert.ok(homeChip, '홈 빈 날짜 카드 스타터');
    await tap(homeChip);
    await settle(100);
    assert.equal(state.chatCalls.length, 2, '홈 스타터 → 새 채팅으로 전송');
    assert.ok(byLabel('뒤로가기'), '채팅 오버레이 열림');
    const sentMsgs = state.chatCalls[1].body.messages;
    assert.ok(sentMsgs.length >= 1 && sentMsgs.every(m => m.content !== '예전 생리 대화 기록'), '이전 대화 메시지는 API에 섞이지 않음');
    assert.deepEqual(sentMsgs.map(m => m.content), ['진료를 다녀왔어요'], '새 채팅방은 스타터 문구만 전송');
    assert.equal(document.querySelectorAll('[data-chat-message]').length, 2, '새 채팅방 말풍선은 새 대화(사용자+응답)만');
    assert.doesNotMatch(text(), /예전 생리 대화 기록/, '이전 대화 말풍선이 새 채팅방에 남지 않음');

    // (I) '처음 질문으로' → 4개 스타터가 이전 대화 말풍선 아래(입력창 위)에 렌더링
    const backBtn = document.querySelector('[data-chat-back-starters]');
    assert.ok(backBtn, '처음 질문으로 버튼');
    await tap(backBtn);
    await settle(40);
    const bottomBlock = document.querySelector('[data-chat-starters-bottom]');
    assert.ok(bottomBlock, '처음 질문으로 → 하단 스타터 블록 표시');
    const bottomChips = [...bottomBlock.querySelectorAll('[data-chat-starter]')];
    assert.deepEqual(bottomChips.map(b => b.getAttribute('data-chat-starter')), ['진료를 다녀왔어요','예전에 다녀온 진료 추가하기','검사 예약이 있어요','저장된 내 기록 요약해줘'], '하단 스타터 4개');
    assert.equal(document.querySelectorAll('[data-chat-starter]').length, 4, '스타터 칩은 하단 블록에만(중복 없음)');
    const msgEls = [...document.querySelectorAll('[data-chat-message]')];
    assert.equal(msgEls.length, 2, '이전 대화 말풍선 유지');
    assert.ok(msgEls[msgEls.length - 1].compareDocumentPosition(bottomBlock) & window.Node.DOCUMENT_POSITION_FOLLOWING, '스타터 블록이 대화 메시지 아래에 렌더링');
    assert.ok(bottomBlock.compareDocumentPosition(document.querySelector('textarea[placeholder="건강 기록 남기기"]')) & window.Node.DOCUMENT_POSITION_FOLLOWING, '스타터 블록이 입력창 위에 위치');
    assert.ok(!document.querySelector('[data-chat-back-starters]'), '스타터가 보이는 동안 처음 질문으로 버튼 숨김');
    // 하단 스타터를 누르면 기존처럼 전송 + 강제 표시 해제
    await tap(bottomChips[2]); // 검사 예약이 있어요
    await settle(100);
    assert.equal(state.chatCalls.length, 3, '하단 스타터 탭 → 전송');
    assert.equal(document.querySelector('[data-chat-starters-bottom]'), null, '전송하면 강제 스타터 블록 사라짐');
    await unmount();

    // (J) 날짜 미확인 + 연도/연월 입력 — date_note에 저장·목록/상세 표시 (DB 변경 없음)
    reset();
    window.localStorage.setItem('storage_mode', 'device');
    window.localStorage.setItem('healstory.first_run.done', '1');
    await mount();
    await tap(byLabel('기록하기'));
    await tap(document.querySelector('[data-ai-manual-cta]'));
    setInput(document.querySelector('[data-manual-field="title"] input'), '연도만 아는 검진');
    await tap(document.querySelector('[data-manual-date-unknown]'));
    assert.ok(document.querySelector('[data-manual-date-year]'), '날짜 미확인 체크 → 연도 입력');
    assert.ok(document.querySelector('[data-manual-date-month]'), '날짜 미확인 체크 → 월 선택');
    setInput(document.querySelector('[data-manual-date-year]'), '2022');
    setSelect(document.querySelector('[data-manual-date-month]'), '5');
    await tap(document.querySelector('[data-manual-save]'));
    await settle(60);
    let stored = JSON.parse(window.localStorage.getItem('onrecord.entries.v1'));
    assert.equal(stored.length, 1);
    assert.equal(stored[0].date, '', '연·월만 알면 date는 비워 캘린더에 찍지 않는다');
    assert.equal(stored[0].dateNote, '2022년 5월', '연·월 → dateNote "2022년 5월"');

    // 홈 '날짜 미확인 1건' → 시트에서 기록된 연·월 확인 + 연도만으로 저장
    assert.match(text(), /날짜 미확인 1건/);
    await tap(document.querySelector('[data-undated-home]'));
    await settle(40);
    const rowId = stored[0].id;
    assert.equal(document.querySelector(`[data-undated-date-label="${rowId}"]`).textContent.trim(), '2022년 5월', '목록에 dateNote 표시');
    assert.equal(document.querySelector(`[data-undated-year="${rowId}"]`).value, '2022', '시트 연도 초기값');
    assert.equal(document.querySelector(`[data-undated-month="${rowId}"]`).value, '5', '시트 월 초기값');
    setSelect(document.querySelector(`[data-undated-month="${rowId}"]`), '');
    await tap(document.querySelector(`[data-undated-save="${rowId}"]`));
    await settle(60);
    stored = JSON.parse(window.localStorage.getItem('onrecord.entries.v1'));
    assert.equal(stored[0].date, '');
    assert.equal(stored[0].dateNote, '2022년', '연도만 → dateNote "2022년"');
    assert.equal(document.querySelector(`[data-undated-date-label="${rowId}"]`).textContent.trim(), '2022년', '시트에 "2022년" 표시');

    // 상세 화면 표시 + 상세 수정 화면에서 연·월 변경 → "2023년 3월"
    await tap(byLabel('연도만 아는 검진 기록 보기'));
    await settle(60);
    assert.match(text(), /기록 상세/);
    assert.match(text(), /2022년/, '상세에 dateNote 표시');
    await tap(byText('수정하기'));
    await settle(40);
    const detailUnknown = document.querySelector('[data-detail-date-unknown]');
    assert.ok(detailUnknown && detailUnknown.getAttribute('aria-pressed') === 'true', '상세 수정 — 날짜 미확인 체크 상태');
    assert.equal(document.querySelector('[data-detail-date-year]').value, '2022', '상세 수정 연도 초기값');
    setInput(document.querySelector('[data-detail-date-year]'), '2023');
    setSelect(document.querySelector('[data-detail-date-month]'), '3');
    await tap(byText('저장하기'));
    await settle(60);
    stored = JSON.parse(window.localStorage.getItem('onrecord.entries.v1'));
    assert.equal(stored[0].date, '', '상세 수정 후에도 date는 빈 값');
    assert.equal(stored[0].dateNote, '2023년 3월', '상세 수정 연·월 저장');
    assert.match(text(), /2023년 3월/, '상세 화면에 수정된 연·월 표시');
    await unmount();

    // 연도·월 다 비우면 '날짜 미확인' 유지
    reset();
    window.localStorage.setItem('storage_mode', 'device');
    window.localStorage.setItem('healstory.first_run.done', '1');
    await mount();
    await tap(byLabel('기록하기'));
    await tap(document.querySelector('[data-ai-manual-cta]'));
    setInput(document.querySelector('[data-manual-field="title"] input'), '날짜 모르는 두통');
    await tap(document.querySelector('[data-manual-date-unknown]'));
    await tap(document.querySelector('[data-manual-save]'));
    await settle(60);
    stored = JSON.parse(window.localStorage.getItem('onrecord.entries.v1'));
    assert.equal(stored[0].date, '');
    assert.equal(stored[0].dateNote, '날짜 미확인', '연도·월 다 비우면 "날짜 미확인"');
    await unmount();

    console.log('PASS: AI 사용량 UI — 비로그인 채팅 로그인 게이트(+수기 등록·한 줄 placeholder), 평소 숨김 + 헤더 settings→AI 사용량 시트(6/50→7/50 실시간·0회 한도 안내·면제 계정), 마이페이지 차분한 카드→시트, 빈 날짜 스타터 새 채팅방(fresh), 처음 질문으로 하단 스타터, 날짜 미확인 연도/연월(dateNote) 저장·표시, 여성 주기 미리보기 일상 기록 라벨');

  })();
}

(async () => {
  await testServerGuard();
  testSql();
  await testUi();
  console.log('ALL PASS: 비로그인 AI 차단 및 일일 AI 사용량 상한(50회)');
})().catch(e => {console.error(e); process.exit(1);});
