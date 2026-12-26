// /api/chat — 복용약 new_medications 루틴/간헐 추출 규칙(프롬프트) + 응답 정규화·body [복용약] 보강 테스트
const assert = require('node:assert/strict');
const fs = require('node:fs');
const babel = require('@babel/core');
const Module = require('node:module');
const path = require('node:path');

function loadApi() {
  const file = 'api/chat.js';
  const out = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    filename: file,
    babelrc: false,
    configFile: false,
    plugins: ['@babel/plugin-transform-modules-commonjs'],
  });
  const mod = new Module(file);
  mod.filename = path.resolve(file);
  mod.paths = Module._nodeModulePaths(path.dirname(mod.filename));
  mod._compile(out.code, mod.filename);
  return mod.exports;
}

const api = loadApi();
const handler = api.default;
const guard = require(path.resolve(process.cwd(), 'src/lib/apiGuard.cjs'));
const usageMock = require('./aiUsageRpcMock.cjs');

async function call(body, geminiReply) {
  guard.resetRateLimit();
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.SUPABASE_URL = 'https://proj.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'anon-key';
  const captured = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
    const u = String(url);
    const rpc = usageMock.usageRpcResponse(u, init);
    if (rpc) return rpc;
    if (u.includes('/auth/v1/user')) return usageMock.jsonRes(200, {id: 'user-1', email: 'u@example.com'});
    if (u.includes('/rest/v1/profiles')) return usageMock.jsonRes(200, []);
    captured.push({url, request: JSON.parse(init.body)});
    return {
      ok: true,
      status: 200,
      json: async () => ({candidates: [{content: {parts: [{text: JSON.stringify(geminiReply)}]}}]}),
    };
  };
  const out = {status: 200, body: null};
  const res = {
    status(code) {out.status = code; return res;},
    json(payload) {out.body = payload; return res;},
  };
  try {
    await handler({method: 'POST', headers: {authorization: 'Bearer token-ok'}, body}, res);
  } finally {
    global.fetch = originalFetch;
  }
  return {...out, captured};
}

const baseExtracted = {
  date: '2026-12-19', date_note: null, category: '일상·증상', title: '혈압약 처방',
  hospital: '온유내과', body: null, cost: null, planned: false,
};
function reply(extracted, extra = {}) {
  return {
    intent: 'single', summary: null, items: [], extracted,
    missing: [], question: null, new_medications: [], ...extra,
  };
}

(async () => {
  // ── 1) SYSTEM 프롬프트에 new_medications 루틴/간헐 규칙 ──
  const r1 = await call(
    {messages: [{role: 'user', content: '매일 먹는 혈압약 처방받았어요'}], mode: 'record', context: {records: [], healthCard: null}},
    reply({...baseExtracted}, {new_medications: [{name: '혈압약', frequency: 'routine'}]}),
  );
  assert.equal(r1.status, 200);
  const systemPrompt = r1.captured[0].request.system_instruction.parts[0].text;
  assert.match(systemPrompt, /new_medications:.*frequency/s, 'SYSTEM에 new_medications 추출 규칙');
  assert.match(systemPrompt, /"routine"/);
  assert.match(systemPrompt, /"occasional"/);
  assert.match(systemPrompt, /\[루틴\]/);
  assert.match(systemPrompt, /\[간헐\]/);
  assert.match(systemPrompt, /혈압약, 갑상선약, 당뇨약, 매일 먹는 영양제, 장기 처방약/, '루틴 약 예시');
  assert.match(systemPrompt, /진통제, 두통약, 항생제 3일치, 감기약, 알레르기약/, '간헐 약 예시');
  assert.match(systemPrompt, /두통 있어서 타이레놀 먹음.*occasional/i, '문맥 분명 예시(간헐)');
  assert.match(systemPrompt, /매일 먹는 혈압약 처방받음.*routine/i, '문맥 분명 예시(루틴)');
  assert.match(systemPrompt, /말씀하신 약은 매일 드시는 루틴 약인가요, 필요할 때만 드시는 약인가요\?/, '빈도 모호 시 한 번 묻는 문구');
  assert.match(systemPrompt, /body에도 복용·처방 약 정보를 자연스럽게 포함/, 'body에도 약 정보 포함 규칙');
  assert.match(systemPrompt, /"new_medications": \[\{ "name": "약이름", "frequency": "routine" \| "occasional" \}\]/, '응답 형식 예시');

  // ── 2) PAST_SYSTEM 프롬프트에도 같은 규칙 ──
  const r2 = await call(
    {messages: [{role: 'user', content: '작년에 두통 있어서 타이레놀 먹었어'}], mode: 'past'},
    reply({...baseExtracted, date: '2025-11-01', date_note: '작년', planned: false}, {new_medications: [{name: '타이레놀', frequency: 'occasional'}]}),
  );
  const pastPrompt = r2.captured[0].request.system_instruction.parts[0].text;
  assert.match(pastPrompt, /과거 기억을 떠올릴 수 있도록/);
  assert.match(pastPrompt, /new_medications:.*frequency/s, 'PAST_SYSTEM에 new_medications 규칙');
  assert.match(pastPrompt, /"routine"/);
  assert.match(pastPrompt, /"occasional"/);
  assert.match(pastPrompt, /\[루틴\]/);
  assert.match(pastPrompt, /\[간헐\]/);
  assert.match(pastPrompt, /말씀하신 약은 매일 드시는 루틴 약인가요, 필요할 때만 드시는 약인가요\?/);
  assert.match(pastPrompt, /body에도 복용·처방 약 정보를 자연스럽게 포함/);

  // ── 3) 객체 응답 유지 + body에 [복용약] 줄 보강 ──
  assert.deepEqual(r1.body.new_medications, [{name: '혈압약', frequency: 'routine'}]);
  assert.equal(r1.body.extracted.body, '[복용약] 혈압약(루틴)', 'body가 비어 있으면 [복용약] 줄만');

  const r3 = await call(
    {messages: [{role: 'user', content: '내과 다녀왔어요. 매일 먹는 혈압약 처방받고 두통 있어서 타이레놀 먹음'}], mode: 'record'},
    reply({...baseExtracted, body: '내과 방문'}, {new_medications: [{name: '혈압약', frequency: 'routine'}, {name: '타이레놀', frequency: 'occasional'}]}),
  );
  assert.deepEqual(r3.body.new_medications, [{name: '혈압약', frequency: 'routine'}, {name: '타이레놀', frequency: 'occasional'}], '루틴/간헐 객체 그대로');
  assert.equal(r3.body.extracted.body, '내과 방문\n[복용약] 혈압약(루틴), 타이레놀(간헐)', '기존 body 뒤에 [복용약] 줄 추가');

  // ── 4) 구버전 문자열 배열 호환 — 키워드/라벨로 빈도 추정 ──
  const r4 = await call(
    {messages: [{role: 'user', content: '약 얘기'}], mode: 'record'},
    reply({...baseExtracted, body: null}, {new_medications: ['혈압약', '타이레놀', '[간헐] 부루펜', '유산균(루틴)']}),
  );
  assert.deepEqual(r4.body.new_medications, [
    {name: '혈압약', frequency: 'routine'},
    {name: '타이레놀', frequency: 'occasional'},
    {name: '부루펜', frequency: 'occasional'},
    {name: '유산균', frequency: 'routine'},
  ], '문자열 배열 → {name, frequency} 정규화');
  assert.match(r4.body.extracted.body, /^\[복용약\] 혈압약\(루틴\), 타이레놀\(간헐\), 부루펜\(간헐\), 유산균\(루틴\)$/);

  // ── 5) 객체라도 frequency 누락/한글 값이면 추정·정규화 ──
  const r5 = await call(
    {messages: [{role: 'user', content: '약 얘기'}], mode: 'record'},
    reply({...baseExtracted, body: '진료'}, {new_medications: [{name: '타이레놀'}, {name: '갑상선약', frequency: '매일'}, {name: '감기약', frequency: '필요시'}]}),
  );
  assert.deepEqual(r5.body.new_medications, [
    {name: '타이레놀', frequency: 'occasional'},
    {name: '갑상선약', frequency: 'routine'},
    {name: '감기약', frequency: 'occasional'},
  ], '누락/한글 frequency 정규화');
  assert.match(r5.body.extracted.body, /\[복용약\] 타이레놀\(간헐\), 갑상선약\(루틴\), 감기약\(간헐\)/);

  // ── 6) body에 이미 약 이름이 있으면 [복용약] 줄을 중복으로 붙이지 않는다 ──
  const r6 = await call(
    {messages: [{role: 'user', content: '두통 있어서 타이레놀 먹음'}], mode: 'record'},
    reply({...baseExtracted, category: '일상·증상', title: '두통', body: '두통으로 타이레놀 복용'}, {new_medications: [{name: '타이레놀', frequency: 'occasional'}]}),
  );
  assert.equal(r6.body.extracted.body, '두통으로 타이레놀 복용', 'body에 이미 약 이름이 있으면 그대로');
  assert.deepEqual(r6.body.new_medications, [{name: '타이레놀', frequency: 'occasional'}]);

  // ── 7) 새 약이 없으면 body 그대로 ──
  const r7 = await call(
    {messages: [{role: 'user', content: '정기 검진 다녀왔어요'}], mode: 'record'},
    reply({...baseExtracted, category: '검사·치료', title: '피검사', body: '피검사 결과 정상'}),
  );
  assert.deepEqual(r7.body.new_medications, []);
  assert.equal(r7.body.extracted.body, '피검사 결과 정상');

  // ── 8) items 1건(extracted 없음) 응답에서도 [복용약] 줄 보강 ──
  const r8 = await call(
    {messages: [{role: 'user', content: '내과 갔는데 혈압약 처방받음'}], mode: 'record'},
    {intent: 'single', summary: null, items: [{...baseExtracted, body: '내과 방문'}], extracted: null, missing: [], question: null, new_medications: [{name: '혈압약', frequency: 'routine'}]},
  );
  assert.equal(r8.body.items[0].body, '내과 방문\n[복용약] 혈압약(루틴)', 'items 1건에도 body 보강');
  assert.deepEqual(r8.body.new_medications, [{name: '혈압약', frequency: 'routine'}]);

  // ── 9) 기존 [복용약] 줄은 새 내용으로 교체(중복 방지) ──
  const r9 = await call(
    {messages: [{role: 'user', content: '약'}], mode: 'record'},
    reply({...baseExtracted, body: '진료 메모\n[복용약] 타이레놀(간헐)'}, {new_medications: [{name: '혈압약', frequency: 'routine'}]}),
  );
  assert.equal(r9.body.extracted.body, '진료 메모\n[복용약] 혈압약(루틴)', '기존 [복용약] 줄 교체');

  console.log('PASS: /api/chat — new_medications 루틴/간헐 추출 규칙(SYSTEM·PAST_SYSTEM), 객체/문자열 정규화, body [복용약] 줄 보강·중복 방지');
})().catch(e => {console.error(e); process.exit(1);});
