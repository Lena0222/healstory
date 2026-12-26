// /api/chat — 검사·검진인데 검사 종류가 빠졌을 때 '검사 종류' 질문 규칙(프롬프트 + 응답 방어) 테스트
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

async function call(body, geminiReply, opts = {}) {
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
    await handler({method: opts.method || 'POST', headers: {authorization: 'Bearer token-ok'}, body}, res);
  } finally {
    global.fetch = originalFetch;
  }
  return {...out, captured};
}

const baseExtracted = {
  date: null, date_note: null, category: '검사·치료', title: '검사 예정',
  hospital: null, body: null, cost: null, planned: true,
};
function reply(extracted, extra = {}) {
  return {
    intent: 'single', summary: null, items: [], extracted,
    missing: [], question: null, new_medications: [], ...extra,
  };
}

(async () => {
  // ── 상수 ──
  assert.equal(api.EXAM_KIND_MISSING, '검사 종류');
  assert.match(api.EXAM_KIND_QUESTION, /어떤 검사인지도 알려주시겠어요\?/);
  assert.match(api.EXAM_KIND_QUESTION, /피검사, 초음파, 건강검진/);

  // ── 1) SYSTEM 프롬프트에 검사 종류 질문 규칙 ──
  const r1 = await call(
    {messages: [{role: 'user', content: '내일 검사 예약이 있어요'}], mode: 'record', context: {records: [], healthCard: null}},
    reply({...baseExtracted}),
  );
  assert.equal(r1.status, 200);
  const systemPrompt = r1.captured[0].request.system_instruction.parts[0].text;
  assert.match(systemPrompt, /검사 종류/);
  assert.match(systemPrompt, /어떤 검사인지도 알려주시겠어요\? \(예: 피검사, 초음파, 건강검진\)/);
  assert.match(systemPrompt, /피검사, 혈액검사, 초음파, MRI, 위내시경, 종합건강검진/);
  assert.match(systemPrompt, /갑상선 초음파 검사/);
  assert.match(systemPrompt, /missing에 "검사 종류"를 넣고/);
  // 기본 건강카드 확장 필드 안내(과거 장기복용 약·영양제·예방접종·과별 상시 이력)
  assert.match(systemPrompt, /pastMedications/);
  assert.match(systemPrompt, /supplements/);
  assert.match(systemPrompt, /vaccinations/);
  assert.match(systemPrompt, /specialtyCards/);
  assert.match(systemPrompt, /치과·교정/);
  assert.match(systemPrompt, /가다실/);
  // 카테고리 4종 통일 — 프롬프트에 6종 목록이 남지 않는다
  assert.match(systemPrompt, /반드시 아래 4개 중 하나/);
  assert.doesNotMatch(systemPrompt, /갑상선·내분비" \| "피부·기타/);
  // 모델이 question 없이 확정해도 검사 종류를 묻도록 응답 방어
  assert.equal(r1.body.question, api.EXAM_KIND_QUESTION, '검사 종류가 없으면 question으로 되묻는다');
  assert.ok(r1.body.missing.includes('검사 종류'), 'missing에 검사 종류 포함');
  assert.equal(r1.captured[0].request.contents[0].parts[0].text, '내일 검사 예약이 있어요');

  // ── 2) PAST_SYSTEM 프롬프트에도 같은 규칙 + 응답 방어 ──
  const r2 = await call(
    {messages: [{role: 'user', content: '작년에 검진 받은 게 생각나는데 기록하고 싶어요'}], mode: 'past'},
    reply({...baseExtracted, date: '2025-11-01', date_note: '작년쯤', planned: false}),
  );
  const pastPrompt = r2.captured[0].request.system_instruction.parts[0].text;
  assert.match(pastPrompt, /과거 기억을 떠올릴 수 있도록/);
  assert.match(pastPrompt, /검사 종류/);
  assert.match(pastPrompt, /어떤 검사인지도 알려주시겠어요\? \(예: 피검사, 초음파, 건강검진\)/);
  assert.match(pastPrompt, /pastMedications/);
  assert.match(pastPrompt, /specialtyCards/);
  assert.equal(r2.body.question, api.EXAM_KIND_QUESTION, 'past 모드에서도 검사 종류를 되묻는다');
  assert.ok(r2.body.missing.includes('검사 종류'));

  // ── 3) 구체적인 검사 종류를 이미 말했으면 묻지 않는다 ──
  const r3 = await call(
    {messages: [{role: 'user', content: '내일 혈액검사 예약이 있어요'}], mode: 'record'},
    reply({...baseExtracted, title: '혈액검사 예정'}),
  );
  assert.equal(r3.body.question, null, '혈액검사처럼 구체적인 종류가 있으면 확정');
  assert.equal(r3.body.missing.includes('검사 종류'), false);
  assert.equal(r3.body.extracted.title, '혈액검사 예정');

  // ── 4) 검사 종류를 답한 다음 턴(대화 맥락)에서도 확정 ──
  const r4 = await call(
    {
      messages: [
        {role: 'user', content: '내일 검사 예약이 있어요'},
        {role: 'assistant', content: api.EXAM_KIND_QUESTION},
        {role: 'user', content: '갑상선 초음파야'},
      ],
      mode: 'record',
    },
    reply({...baseExtracted, title: '갑상선 초음파 검사'}),
  );
  assert.equal(r4.body.question, null, '검사 종류를 답하면 추가 질문 없음');
  assert.equal(r4.body.extracted.title, '갑상선 초음파 검사');

  // ── 5) 모델이 다른 질문(날짜 등)을 이미 한 경우에는 덮어쓰지 않는다 ──
  const r5 = await call(
    {messages: [{role: 'user', content: '검사 예약이 있어요'}], mode: 'record'},
    reply({...baseExtracted, date: null}, {question: '예약 날짜가 언제인가요?', missing: ['날짜']}),
  );
  assert.equal(r5.body.question, '예약 날짜가 언제인가요?', '기존 질문 유지');
  assert.deepEqual(r5.body.missing, ['날짜'], '모델이 질문 중이면 missing을 강제로 바꾸지 않는다');

  // ── 6) 검사·검진이 아닌 기록에는 적용하지 않는다 ──
  const r6 = await call(
    {messages: [{role: 'user', content: '어제 두통이 심해서 진료 다녀왔어요'}], mode: 'record'},
    reply({date: '2026-12-18', date_note: '어제', category: '일상·증상', title: '두통 진료', hospital: '내과', body: '두통', cost: null, planned: false}),
  );
  assert.equal(r6.body.question, null);
  assert.equal(r6.body.missing.includes('검사 종류'), false);

  // ── 7) items 1건(extracted 없음)으로 와도 검사 종류가 없으면 되묻는다 ──
  const r7 = await call(
    {messages: [{role: 'user', content: '오늘 검진 예약했어요'}], mode: 'record'},
    {intent: 'single', summary: null, items: [{...baseExtracted, date: '2026-12-19', title: '검진 예정'}], extracted: null, missing: [], question: null, new_medications: []},
  );
  assert.equal(r7.body.question, api.EXAM_KIND_QUESTION);
  assert.ok(r7.body.missing.includes('검사 종류'));

  // ── 8) 건강검진은 구체적인 검사 종류로 인정한다 ──
  const r8 = await call(
    {messages: [{role: 'user', content: '다음 주 종합건강검진 예약이 있어요'}], mode: 'record'},
    reply({...baseExtracted, title: '종합건강검진 예정'}),
  );
  assert.equal(r8.body.question, null);
  assert.equal(r8.body.missing.includes('검사 종류'), false);

  // ── 9) 모델이 코드펜스·배열로 답해도 JSON을 꺼내 batch/single로 정규화한다 ──
  assert.equal(api.parseGeminiJson('```json\n{"a":1}\n```').a, 1, '코드펜스 안 JSON');
  assert.equal(api.parseGeminiJson('설명입니다. {"a":2} 끝').a, 2, '앞뒤 설명이 있어도 JSON 꺼내기');
  assert.throws(() => api.parseGeminiJson('no json here'));
  async function callRaw(rawText) {
    guard.resetRateLimit();
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.SUPABASE_URL = 'https://proj.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-key';
    const originalFetch = global.fetch;
    global.fetch = async (url, init = {}) => {
      const u = String(url);
      const rpc = usageMock.usageRpcResponse(u, init);
      if (rpc) return rpc;
      if (u.includes('/auth/v1/user')) return usageMock.jsonRes(200, {id: 'user-1', email: 'u@example.com'});
      if (u.includes('/rest/v1/profiles')) return usageMock.jsonRes(200, []);
      return {ok: true, status: 200, json: async () => ({candidates: [{content: {parts: [{text: rawText}]}}]})};
    };
    const out = {status: 200, body: null};
    const res = {status(code) {out.status = code; return res;}, json(payload) {out.body = payload; return res;}};
    try {
      await handler({method: 'POST', headers: {authorization: 'Bearer token-ok'}, body: {messages: [{role: 'user', content: '과거 진료 여러 개'}], mode: 'past'}}, res);
    } finally {
      global.fetch = originalFetch;
    }
    return out;
  }
  // 배열 2건 → batch items 2건
  const rArr = await callRaw('```json\n' + JSON.stringify([
    {extracted: {date: '2021-12-01', date_note: '2021년 겨울', category: '치과·교정', title: '스케일링', hospital: '동네 치과', body: '스케일링', cost: 50000, planned: false}},
    {extracted: {date: '2019-03-01', date_note: '2019년 봄', category: '검사·치료', title: '위내시경', hospital: '내과', body: '위내시경', cost: 120000, planned: false}},
  ]) + '\n```');
  assert.equal(rArr.status, 200);
  assert.equal(rArr.body.intent, 'batch');
  assert.equal(rArr.body.items.length, 2, '배열 응답은 batch items로 정규화');
  assert.equal(rArr.body.items[0].title, '스케일링');
  assert.equal(String(rArr.body.items[0].cost), '50000');
  // 배열 1건 → single extracted
  const rArr1 = await callRaw(JSON.stringify([{date: '2022-05-01', date_note: null, category: '피부·기타', title: '알레르기 검사', hospital: '피부과', body: '검사', cost: '60000', planned: false}]));
  assert.equal(rArr1.status, 200);
  assert.equal(rArr1.body.items.length, 0);
  assert.equal(rArr1.body.extracted.title, '알레르기 검사');
  // AI가 예전 6종 카테고리를 돌려줘도 응답 단계에서 앱 4종으로 맞춘다
  const rCat1 = await call(
    {messages: [{role: 'user', content: '갑상선 초음파 다녀왔어요'}], mode: 'record'},
    reply({...baseExtracted, category: '갑상선·내분비', title: '갑상선 초음파', planned: false}),
  );
  assert.equal(rCat1.body.extracted.category, '검사·치료', '갑상선·내분비 → 검사·치료');
  const rCat2 = await call(
    {messages: [{role: 'user', content: '피부과 다녀왔어요'}], mode: 'past'},
    reply({...baseExtracted, category: '피부·기타', title: '피부 진료', planned: false}),
  );
  assert.equal(rCat2.body.extracted.category, '일상·증상', '피부·기타 → 일상·증상');
  const rCatBatch = await callRaw(JSON.stringify([
    {extracted: {date: '2026-12-01', date_note: null, category: '갑상선·내분비', title: 'A', hospital: null, body: null, cost: null, planned: false}},
    {extracted: {date: '2026-12-02', date_note: null, category: '피부·기타', title: 'B', hospital: null, body: null, cost: null, planned: false}},
  ]));
  assert.equal(rCatBatch.body.items[0].category, '검사·치료', 'batch 항목도 4종');
  assert.equal(rCatBatch.body.items[1].category, '일상·증상');
  // JSON이 전혀 아니면 500 안전 오류
  const rBad = await callRaw('죄송합니다, JSON을 만들 수 없어요');
  assert.equal(rBad.status, 500);
  assert.equal(rBad.body.error, api.SAFE_SERVER_ERROR);

  console.log('PASS: /api/chat — 검사·검진인데 검사 종류가 빠지면 missing "검사 종류" + question으로 되묻기(SYSTEM/PAST_SYSTEM 프롬프트 및 응답 방어), 카테고리 6종→4종 정규화, Gemini 배열·코드펜스 JSON 응답 정규화');
})().catch(e => {console.error(e); process.exit(1);});
