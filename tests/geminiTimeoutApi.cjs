// /api/chat · /api/health-card — 모델 우선순위(Flash Lite 1순위), 모델별 AbortSignal.timeout, thinkingConfig 분기 테스트
const assert = require('node:assert/strict');
const fs = require('node:fs');
const babel = require('@babel/core');
const Module = require('node:module');
const path = require('node:path');

const guard = require(path.resolve(process.cwd(), 'src/lib/apiGuard.cjs'));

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
const healthCardApi = loadApi('api/health-card.js');

const PNG_B64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
const chatReply = {
  intent: 'single', summary: null, items: [],
  extracted: {date: '2026-12-20', date_note: null, category: '일상·증상', title: '두통', hospital: null, body: null, cost: null, planned: false},
  missing: [], question: null, new_medications: [],
};
const cardReply = {medications: [], allergies: [], conditions: [], familyHistory: []};

const okJson = (payload) => ({
  ok: true, status: 200,
  json: async () => ({candidates: [{content: {parts: [{text: JSON.stringify(payload)}]}}]}),
});
const errJson = (status, message) => ({ok: false, status, json: async () => ({error: {message}})});

// opts.responder(url, init, callIndex) → Response 유사 객체 또는 Promise
// opts.fastTimeout: true면 AbortSignal.timeout이 기록만 하고 실제로는 15ms 뒤 끊기는 signal을 돌려준다(테스트 고속화).
async function call(handler, body, opts = {}) {
  guard.resetRateLimit();
  process.env.GEMINI_API_KEY = 'test-key';
  const captured = [];
  const timeoutMsAsked = [];
  const originalFetch = global.fetch;
  const originalTimeout = AbortSignal.timeout;
  if (opts.fastTimeout) {
    AbortSignal.timeout = (ms) => {
      timeoutMsAsked.push(ms);
      const ctrl = new AbortController();
      setTimeout(() => ctrl.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), 15);
      return ctrl.signal;
    };
  } else {
    AbortSignal.timeout = (ms) => {
      timeoutMsAsked.push(ms);
      return originalTimeout.call(AbortSignal, ms);
    };
  }
  global.fetch = async (url, init) => {
    const entry = {url: String(url), request: JSON.parse(init.body), signal: init.signal};
    captured.push(entry);
    if (opts.responder) return opts.responder(entry, captured.length);
    return okJson(opts.reply ?? chatReply);
  };
  const out = {status: 200, body: null};
  const res = {
    status(code) {out.status = code; return res;},
    json(payload) {out.body = payload; return res;},
  };
  try {
    await handler({method: 'POST', body}, res);
  } finally {
    global.fetch = originalFetch;
    AbortSignal.timeout = originalTimeout;
  }
  return {...out, captured, timeoutMsAsked};
}

// 첫 요청(Flash Lite)은 응답 없이 signal이 끊길 때까지 기다리다 TimeoutError로 실패, 다음 모델부터 정상 응답
const hangUntilAbortThenOk = (okPayload) => (entry, idx) => {
  if (idx === 1) {
    return new Promise((resolve, reject) => {
      entry.signal.addEventListener('abort', () => reject(entry.signal.reason));
    });
  }
  return okJson(okPayload);
};

(async () => {
  // ── 1) 모델 우선순위: Flash Lite가 1순위, 나머지 순서 고정 ──
  const expectedModels = ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-3.8-flash'];
  assert.deepEqual(chatApi.CHAT_MODELS, expectedModels);
  assert.deepEqual(healthCardApi.HEALTH_CARD_MODELS, expectedModels);
  assert.equal(chatApi.CHAT_TIMEOUT_MS, 10000, '텍스트 요청 모델별 대기 10초');
  assert.equal(chatApi.CHAT_ATTACHMENT_TIMEOUT_MS, 20000, '사진·PDF OCR 요청 모델별 대기 20초');
  assert.equal(healthCardApi.HEALTH_CARD_TIMEOUT_MS, 10000);
  assert.ok(chatApi.CHAT_TOTAL_TIMEOUT_MS < 60000, 'chat 전체 예산은 함수 60초 제한 안');
  assert.ok(healthCardApi.HEALTH_CARD_TOTAL_TIMEOUT_MS < 60000, 'health-card 전체 예산은 함수 60초 제한 안');

  // ── 2) thinkingConfig: gemini-2.5-flash에만 thinkingBudget 0 ──
  const baseConfig = {responseMimeType: 'application/json'};
  for (const api of [chatApi, healthCardApi]) {
    assert.deepEqual(api.buildGenerationConfig('gemini-2.5-flash', baseConfig), {
      responseMimeType: 'application/json', thinkingConfig: {thinkingBudget: 0},
    });
    for (const model of ['gemini-2.5-flash-lite', 'gemini-3-flash-preview', 'gemini-3.8-flash']) {
      assert.equal('thinkingConfig' in api.buildGenerationConfig(model, baseConfig), false, `${model}에는 thinkingConfig 없음`);
    }
    assert.equal('thinkingConfig' in api.buildGenerationConfig('gemini-2.5-flash-lite', baseConfig), false);
    // 원본 baseConfig 객체는 건드리지 않는다.
    assert.equal('thinkingConfig' in baseConfig, false);
  }

  // ── 3) /api/chat 정상 첫 요청: Flash Lite로 먼저 가고 thinkingConfig 없음 + AbortSignal.timeout 적용 ──
  const c1 = await call(chatApi.default, {messages: [{role: 'user', content: '어제 두통 있었어요'}], mode: 'record'}, {reply: chatReply});
  assert.equal(c1.status, 200);
  assert.equal(c1.captured.length, 1, 'Flash Lite가 바로 성공하면 1번만 호출');
  assert.match(c1.captured[0].url, /models\/gemini-2\.5-flash-lite:generateContent/);
  assert.equal('thinkingConfig' in c1.captured[0].request.generationConfig, false, 'Flash Lite에는 thinkingConfig를 넣지 않는다');
  assert.ok(c1.captured[0].signal instanceof AbortSignal, 'fetch에 AbortSignal 전달');
  assert.deepEqual(c1.timeoutMsAsked, [10000], '텍스트 요청은 모델당 10초 타임아웃');

  // ── 4) /api/chat: Flash Lite 503 → gemini-2.5-flash로 넘어가며 thinkingBudget 0 적용 ──
  const c2 = await call(
    chatApi.default,
    {messages: [{role: 'user', content: '어제 두통 있었어요'}], mode: 'record'},
    {responder: (entry, idx) => (idx === 1 ? errJson(503, 'The model is overloaded') : okJson(chatReply))},
  );
  assert.equal(c2.status, 200);
  assert.equal(c2.captured.length, 2);
  assert.match(c2.captured[0].url, /gemini-2\.5-flash-lite:/);
  assert.match(c2.captured[1].url, /gemini-2\.5-flash:/);
  assert.deepEqual(c2.captured[1].request.generationConfig, {
    responseMimeType: 'application/json', thinkingConfig: {thinkingBudget: 0},
  }, 'gemini-2.5-flash는 thinkingBudget 0');
  assert.deepEqual(c2.timeoutMsAsked, [10000, 10000]);

  // ── 5) /api/chat: 첫 모델이 10초 넘게 멈추면 끊고 즉시 다음 모델로 넘어가 200 ──
  const t0 = Date.now();
  const c3 = await call(
    chatApi.default,
    {messages: [{role: 'user', content: '어제 두통 있었어요'}], mode: 'record'},
    {reply: chatReply, responder: hangUntilAbortThenOk(chatReply), fastTimeout: true},
  );
  const elapsed = Date.now() - t0;
  assert.equal(c3.status, 200, '타임아웃 후 다음 모델 응답으로 200');
  assert.equal(c3.captured.length, 2);
  assert.match(c3.captured[0].url, /gemini-2\.5-flash-lite:/);
  assert.match(c3.captured[1].url, /gemini-2\.5-flash:/);
  assert.deepEqual(c3.timeoutMsAsked, [10000, 10000], '각 모델에 10초 타임아웃을 건다');
  assert.ok(elapsed < 2000, `타임아웃 시 10초를 기다리지 않고 끊는다 (${elapsed}ms)`);
  assert.equal(c3.body.extracted.title, '두통');

  // ── 6) /api/chat 첨부(OCR) 요청: 모델당 20초 타임아웃, 타임아웃 시 다음 모델로 ──
  const c4 = await call(
    chatApi.default,
    {messages: [{role: 'user', content: '검사 결과지야'}], mode: 'record', attachments: [{mimeType: 'image/png', data: PNG_B64}]},
    {responder: hangUntilAbortThenOk(chatReply), fastTimeout: true},
  );
  assert.equal(c4.status, 200);
  assert.equal(c4.captured.length, 2);
  assert.deepEqual(c4.timeoutMsAsked, [20000, 20000], '첨부 OCR 요청은 모델당 20초 타임아웃');
  assert.equal(c4.captured[0].request.contents[0].parts.length, 2, '첨부 inline_data 유지');

  // ── 7) /api/chat: 모든 모델이 타임아웃이면 503 과부하 안내(원문 비노출) ──
  const origError = console.error;
  const errorLogs = [];
  console.error = (...args) => {errorLogs.push(args.map(String).join(' '));};
  let c5;
  try {
    c5 = await call(
      chatApi.default,
      {messages: [{role: 'user', content: '어제 두통 있었어요'}], mode: 'record'},
      {
        fastTimeout: true,
        responder: (entry) => new Promise((resolve, reject) => {
          entry.signal.addEventListener('abort', () => reject(new Error('SECRET_TIMEOUT_DETAIL')));
        }),
      },
    );
  } finally {
    console.error = origError;
  }
  assert.equal(c5.status, 503);
  assert.equal(c5.body.error, chatApi.SAFE_OVERLOAD_ERROR);
  assert.equal(c5.captured.length, 4, '4개 모델 모두 시도 후 실패');
  assert.equal(c5.timeoutMsAsked.length, 4);
  assert.equal(JSON.stringify(c5.body).includes('SECRET_TIMEOUT_DETAIL'), false, '원문 비노출');
  assert.ok(errorLogs.some(l => l.includes('SECRET_TIMEOUT_DETAIL')), '원문은 서버 로그에만');

  // ── 8) /api/health-card: Flash Lite 우선 + 타임아웃 fallback + thinkingConfig 분기 ──
  const h1 = await call(healthCardApi.default, {text: '복용약 없어요'}, {reply: cardReply});
  assert.equal(h1.status, 200);
  assert.equal(h1.captured.length, 1);
  assert.match(h1.captured[0].url, /models\/gemini-2\.5-flash-lite:generateContent/);
  assert.equal('thinkingConfig' in h1.captured[0].request.generationConfig, false);
  assert.ok(h1.captured[0].signal instanceof AbortSignal);
  assert.deepEqual(h1.timeoutMsAsked, [10000]);

  const h2 = await call(
    healthCardApi.default,
    {text: '복용약 없어요'},
    {reply: cardReply, responder: hangUntilAbortThenOk(cardReply), fastTimeout: true},
  );
  assert.equal(h2.status, 200, '건강카드도 타임아웃 시 다음 모델로 넘어가 200');
  assert.equal(h2.captured.length, 2);
  assert.match(h2.captured[1].url, /gemini-2\.5-flash:/);
  assert.deepEqual(h2.captured[1].request.generationConfig, {
    responseMimeType: 'application/json', thinkingConfig: {thinkingBudget: 0},
  });
  assert.deepEqual(h2.timeoutMsAsked, [10000, 10000]);

  const h3 = await call(
    healthCardApi.default,
    {text: '복용약 없어요'},
    {fastTimeout: true, responder: (entry) => new Promise((resolve, reject) => {
      entry.signal.addEventListener('abort', () => reject(entry.signal.reason));
    })},
  );
  assert.equal(h3.status, 503);
  assert.equal(h3.body.error, healthCardApi.SAFE_OVERLOAD_ERROR);
  assert.equal(h3.captured.length, 4);

  console.log('PASS: Gemini 타임아웃/속도 — Flash Lite 1순위 모델 순서, 모델별 AbortSignal.timeout(텍스트 10초·첨부 OCR 20초), 타임아웃 시 다음 모델 fallback, gemini-2.5-flash thinkingBudget 0 분기, 전체 예산 < 60초');
})().catch(e => {console.error(e); process.exit(1);});
