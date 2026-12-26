// /api/chat · /api/health-card — 모델 우선순위(Flash Lite 1순위), 모델별 AbortSignal.timeout, thinkingConfig 분기 테스트
const assert = require('node:assert/strict');
const fs = require('node:fs');
const babel = require('@babel/core');
const Module = require('node:module');
const path = require('node:path');

const guard = require(path.resolve(process.cwd(), 'src/lib/apiGuard.cjs'));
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
  process.env.SUPABASE_URL = 'https://proj.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'anon-key';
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
  global.fetch = async (url, init = {}) => {
    const rpc = usageMock.usageRpcResponse(url, init);
    if (rpc) return rpc;
    if (String(url).includes('/auth/v1/user')) return usageMock.jsonRes(200, {id: 'user-1', email: 'u@example.com'});
    if (String(url).includes('/rest/v1/profiles')) return usageMock.jsonRes(200, []);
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
    await handler({method: 'POST', headers: {authorization: 'Bearer token-ok'}, body}, res);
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
  // ── 1) 모델 우선순위: Flash Lite가 1순위, 2026-12 GA 모델 위주로 정리(폐기 2.5-flash·preview 제외) ──
  const expectedModels = ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash'];
  assert.deepEqual(chatApi.CHAT_MODELS, expectedModels);
  assert.deepEqual(healthCardApi.HEALTH_CARD_MODELS, expectedModels);
  assert.equal(chatApi.CHAT_TIMEOUT_MS, 12000, '단일 텍스트 요청 모델별 대기 12초');
  assert.equal(chatApi.CHAT_PAST_TIMEOUT_MS, 25000, 'past 모드 모델별 대기 25초');
  assert.equal(chatApi.CHAT_ATTACHMENT_TIMEOUT_MS, 25000, '사진·PDF OCR 요청 모델별 대기 25초');
  assert.equal(chatApi.CHAT_TOTAL_TIMEOUT_MS, 53000, 'chat 전체 예산 53초');
  assert.equal(healthCardApi.HEALTH_CARD_TIMEOUT_MS, 10000);
  assert.ok(chatApi.CHAT_TOTAL_TIMEOUT_MS < 60000, 'chat 전체 예산은 함수 60초 제한 안');
  assert.ok(healthCardApi.HEALTH_CARD_TOTAL_TIMEOUT_MS < 60000, 'health-card 전체 예산은 함수 60초 제한 안');
  // 404/폐기만 일으키던 모델은 목록에서 빠졌다.
  assert.equal(chatApi.CHAT_MODELS.includes('gemini-2.5-flash'), false, '2026-12-01 폐기된 gemini-2.5-flash 제외');
  assert.equal(chatApi.CHAT_MODELS.includes('gemini-3-flash-preview'), false, '프리뷰 gemini-3-flash-preview 제외');

  // ── 2) thinkingConfig: 2.5-flash는 thinkingBudget 0, Gemini 3(3.8·3.6)는 thinkingLevel LOW ──
  const baseConfig = {responseMimeType: 'application/json'};
  for (const api of [chatApi, healthCardApi]) {
    assert.deepEqual(api.buildGenerationConfig('gemini-2.5-flash', baseConfig), {
      responseMimeType: 'application/json', thinkingConfig: {thinkingBudget: 0},
    });
    for (const model of ['gemini-3.8-flash', 'gemini-3.6-flash']) {
      assert.deepEqual(api.buildGenerationConfig(model, baseConfig), {
        responseMimeType: 'application/json', thinkingConfig: {thinkingLevel: 'LOW'},
      }, `${model}은 thinkingLevel LOW`);
    }
    for (const model of ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite']) {
      assert.equal('thinkingConfig' in api.buildGenerationConfig(model, baseConfig), false, `${model}에는 thinkingConfig 없음`);
    }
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
  assert.deepEqual(c1.timeoutMsAsked, [12000], '단일 텍스트 요청은 모델당 12초 타임아웃');

  // ── 4) /api/chat: Flash Lite 503 → 같은 모델 1회 재시도(짧은 백오프) → gemini-3.5-flash-lite → 3.8-flash 순 fallback ──
  const tRetry = Date.now();
  const c2 = await call(
    chatApi.default,
    {messages: [{role: 'user', content: '어제 두통 있었어요'}], mode: 'record'},
    {responder: (entry, idx) => (idx < 4 ? errJson(503, 'The model is overloaded') : okJson(chatReply))},
  );
  const retryElapsed = Date.now() - tRetry;
  assert.equal(c2.status, 200);
  assert.equal(c2.captured.length, 4);
  assert.match(c2.captured[0].url, /gemini-2\.5-flash-lite:/);
  assert.match(c2.captured[1].url, /gemini-2\.5-flash-lite:/, '503은 같은 모델을 1번 재시도');
  assert.match(c2.captured[2].url, /gemini-3\.5-flash-lite:/);
  assert.equal('thinkingConfig' in c2.captured[2].request.generationConfig, false, '3.5-flash-lite는 기본 MINIMAL');
  assert.match(c2.captured[3].url, /gemini-3\.8-flash:/);
  assert.deepEqual(c2.captured[3].request.generationConfig, {
    responseMimeType: 'application/json', thinkingConfig: {thinkingLevel: 'LOW'},
  }, 'gemini-3.8-flash는 thinkingLevel LOW');
  assert.deepEqual(c2.timeoutMsAsked, [12000, 12000, 12000, 12000]);
  assert.equal(chatApi.CHAT_RETRY_BACKOFF_MS >= 700 && chatApi.CHAT_RETRY_BACKOFF_MS <= 1000, true, '재시도 백오프 700~1000ms');
  assert.ok(retryElapsed >= chatApi.CHAT_RETRY_BACKOFF_MS - 50, `재시도 전에 짧게 백오프한다 (${retryElapsed}ms)`);

  // ── 5) /api/chat: 첫 모델이 12초 넘게 멈추면 끊고 즉시 다음 모델로 넘어가 200 ──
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
  assert.match(c3.captured[1].url, /gemini-3\.5-flash-lite:/);
  assert.deepEqual(c3.timeoutMsAsked, [12000, 12000], '각 모델에 12초 타임아웃을 건다');
  assert.ok(elapsed < 2000, `타임아웃 시 12초를 기다리지 않고 끊는다 (${elapsed}ms)`);
  assert.equal(c3.body.extracted.title, '두통');

  // ── 5-2) past 모드 여러 줄 요청: 모델당 25초 타임아웃 + 건강카드 최소 요약만, 기존 기록 목록은 프롬프트에서 제외 ──
  assert.equal(typeof chatApi.buildPastContextBlock, 'function', 'past 경량 컨텍스트 헬퍼');
  const c3p = await call(
    chatApi.default,
    {
      messages: [{role: 'user', content: '2021년 겨울 치과 스케일링 5만원\n2019년 봄 내과 위내시경 12만원'}],
      mode: 'past',
      context: {
        records: [{date: '2026-12-18', category: '검사·치료', title: 'SECRET_OLD_RECORD_TITLE', hospital: '온유내과', body: 'old body', cost: '12000', planned: false}],
        healthCard: {medications: ['신지로이드 50mcg'], allergies: ['새우'], conditions: ['갑상선기능저하증'], familyHistory: ['고혈압']},
      },
    },
    {reply: chatReply},
  );
  assert.equal(c3p.status, 200);
  assert.deepEqual(c3p.timeoutMsAsked, [25000], 'past 모드는 모델당 25초 타임아웃');
  const pastSystem = c3p.captured[0].request.system_instruction.parts[0].text;
  assert.match(pastSystem, /신지로이드 50mcg/, '건강카드 핵심 요약은 전달');
  assert.match(pastSystem, /새우/, '알레르기 요약 전달');
  assert.doesNotMatch(pastSystem, /SECRET_OLD_RECORD_TITLE/, 'past 모드에는 기존 기록 목록을 넣지 않는다');
  assert.doesNotMatch(pastSystem, /old body/, 'past 모드에는 기존 기록 본문을 넣지 않는다');
  assert.ok(pastSystem.length < 6000, `past 프롬프트는 경량(${pastSystem.length}자)`);
  // 요청 body의 context(기록 목록)는 있더라도 프롬프트 직렬화에는 쓰이지 않는다.
  assert.equal(JSON.stringify(c3p.captured[0].request).includes('SECRET_OLD_RECORD_TITLE'), false);

  // ── 6) /api/chat 첨부(OCR) 요청: 모델당 25초 타임아웃, 타임아웃 시 다음 모델로 ──
  const c4 = await call(
    chatApi.default,
    {messages: [{role: 'user', content: '검사 결과지야'}], mode: 'record', attachments: [{mimeType: 'image/png', data: PNG_B64}]},
    {responder: hangUntilAbortThenOk(chatReply), fastTimeout: true},
  );
  assert.equal(c4.status, 200);
  assert.equal(c4.captured.length, 2);
  assert.deepEqual(c4.timeoutMsAsked, [25000, 25000], '첨부 OCR 요청은 모델당 25초 타임아웃');
  assert.equal(c4.captured[0].request.contents[0].parts.length, 2, '첨부 inline_data 유지');

  // ── 7) /api/chat: 모든 모델이 타임아웃이면 503 타임아웃 안내(과부하 문구로 뭉개지 않는다, 원문 비노출) ──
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
  assert.equal(c5.body.error, chatApi.SAFE_TIMEOUT_ERROR);
  assert.notEqual(c5.body.error, chatApi.SAFE_OVERLOAD_ERROR, '타임아웃을 과부하 문구로 안내하지 않는다');
  assert.equal(c5.captured.length, 4, '4개 모델 모두 시도 후 실패(타임아웃은 재시도하지 않는다)');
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
  assert.match(h2.captured[1].url, /gemini-3\.5-flash-lite:/);
  assert.deepEqual(h2.captured[1].request.generationConfig, {responseMimeType: 'application/json'});
  assert.deepEqual(h2.timeoutMsAsked, [10000, 10000]);

  const h3 = await call(
    healthCardApi.default,
    {text: '복용약 없어요'},
    {fastTimeout: true, responder: (entry) => new Promise((resolve, reject) => {
      entry.signal.addEventListener('abort', () => reject(entry.signal.reason));
    })},
  );
  assert.equal(h3.status, 503);
  assert.equal(h3.body.error, healthCardApi.SAFE_TIMEOUT_ERROR, '건강카드 타임아웃도 과부하 문구가 아닌 타임아웃 안내');
  assert.equal(h3.captured.length, 4, '타임아웃은 재시도하지 않는다');

  // ── 9) 실패 시도마다 모델·상태·오류 메시지를 console.warn에 남긴다(사용자 입력·API 키는 남기지 않는다) ──
  const origWarn = console.warn;
  const warnLogs = [];
  const captureWarn = () => {console.warn = (...args) => {warnLogs.push(args.map(String).join(' '));};};
  captureWarn();
  let c6;
  try {
    c6 = await call(
      chatApi.default,
      {messages: [{role: 'user', content: 'SECRET_USER_MESSAGE 어제 두통'}], mode: 'record'},
      {responder: () => errJson(429, 'Quota exceeded for quota metric')},
    );
  } finally {
    console.warn = origWarn;
  }
  assert.equal(c6.status, 429);
  assert.equal(c6.body.error, chatApi.SAFE_OVERLOAD_ERROR, '429는 혼잡 안내');
  assert.equal(c6.captured.length, 5, '429는 요청당 1번만 재시도하고 나머지 모델을 순서대로 시도(총 5번)');
  assert.equal(warnLogs.filter(l => l.startsWith('[api/chat] gemini')).length, 5, '실패 시도마다 로그');
  assert.ok(warnLogs.some(l => l.includes('[api/chat] gemini gemini-2.5-flash-lite attempt=1 status=429 msg=Quota exceeded')), '모델·시도·상태·메시지 로그');
  assert.ok(warnLogs.some(l => l.includes('[api/chat] gemini gemini-2.5-flash-lite attempt=2 status=429')), '재시도 시도도 로그');
  assert.ok(warnLogs.some(l => l.includes('[api/chat] gemini gemini-3.5-flash-lite attempt=1 status=429')), '다음 모델 실패도 로그');
  assert.equal(warnLogs.some(l => l.includes('SECRET_USER_MESSAGE')), false, '사용자 메시지 본문은 로그에 남기지 않는다');
  assert.equal(warnLogs.some(l => l.includes('test-key')), false, 'API 키는 로그에 남기지 않는다');
  assert.equal(warnLogs.some(l => l.includes('key=')), false, 'URL·키 파라미터는 로그에 남기지 않는다');
  assert.equal(JSON.stringify(c6.body).includes('Quota exceeded'), false, '업스트림 원문 비노출');

  // ── 10) 404(모델 ID·설정 오류)는 재시도하지 않고 다음 모델로, 모두 404면 SAFE_CONFIG_ERROR ──
  warnLogs.length = 0;
  captureWarn();
  let c7;
  try {
    c7 = await call(
      chatApi.default,
      {messages: [{role: 'user', content: '어제 두통 있었어요'}], mode: 'record'},
      {responder: () => errJson(404, 'models/gemini-x is not found for API version v1beta')},
    );
  } finally {
    console.warn = origWarn;
  }
  assert.equal(c7.status, 404);
  assert.equal(c7.body.error, chatApi.SAFE_CONFIG_ERROR, '404는 설정 오류 안내');
  assert.equal(c7.captured.length, 4, '404는 재시도하지 않고 4개 모델만 시도');
  assert.equal(warnLogs.some(l => l.includes('attempt=2')), false, '404는 재시도 없음');
  assert.ok(warnLogs.some(l => l.includes('[api/chat] gemini gemini-2.5-flash-lite attempt=1 status=404 msg=models/gemini-x is not found')));

  // ── 11) 남은 전체 예산이 부족하면(remainingMs <= MIN_RETRY_BUDGET_MS) 재시도하지 않는다 ──
  const realNow = Date.now;
  let clockOffset = 0;
  Date.now = () => realNow() + clockOffset;
  captureWarn();
  let c8;
  try {
    c8 = await call(
      chatApi.default,
      {messages: [{role: 'user', content: '어제 두통 있었어요'}], mode: 'record'},
      {responder: (entry, idx) => {if (idx === 1) clockOffset = 50000; return errJson(503, 'overloaded');}},
    );
  } finally {
    Date.now = realNow;
    console.warn = origWarn;
  }
  assert.equal(c8.status, 503);
  assert.equal(c8.body.error, chatApi.SAFE_OVERLOAD_ERROR);
  assert.equal(c8.captured.length, 4, '예산이 부족하면 재시도 없이 다음 모델로만 넘어간다');

  // ── 12) /api/health-card: 503은 1회 재시도로 자가 치유, 404는 SAFE_CONFIG_ERROR ──
  const h4 = await call(healthCardApi.default, {text: '복용약 없어요'}, {responder: () => errJson(404, 'not found')});
  assert.equal(h4.status, 404);
  assert.equal(h4.body.error, healthCardApi.SAFE_CONFIG_ERROR);
  assert.equal(h4.captured.length, 4, 'health-card 404는 재시도 없음');
  const h5 = await call(
    healthCardApi.default,
    {text: '복용약 없어요'},
    {responder: (entry, idx) => (idx === 1 ? errJson(503, 'The model is overloaded') : okJson(cardReply))},
  );
  assert.equal(h5.status, 200, 'health-card 503도 1회 재시도로 자가 치유');
  assert.equal(h5.captured.length, 2);
  assert.match(h5.captured[0].url, /gemini-2\.5-flash-lite:/);
  assert.match(h5.captured[1].url, /gemini-2\.5-flash-lite:/, '같은 모델을 재시도');

  // ── 13) 클라이언트(friendlyChatError)는 서버의 타임아웃·혼잡·설정 안내문을 그대로 유지한다 ──
  const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
  const fnStart = appSrc.indexOf('const friendlyChatError');
  const fnBody = appSrc.slice(fnStart, appSrc.indexOf('};', fnStart) + 2);
  assert.match(fnBody, /SERVER_CHAT_ERROR_RE\.test\(s\)\)return s/, '서버 안내문은 그대로 통과');
  assert.match(fnBody, /AI 응답이 예상보다 오래 걸려 중단됐어요/, '클라이언트 타임아웃 문구');
  assert.match(fnBody, /AI 서버가 혼잡해 정리가 잠시 지연되고 있어요/, '클라이언트 혼잡 문구');
  assert.match(appSrc, /AI 서비스 설정을 확인/, '설정 오류 문구 유지');

  console.log('PASS: Gemini 타임아웃/속도 — 2026-12 GA 모델 우선순위(Flash Lite 1순위), 모델별 AbortSignal.timeout(단일 12초·past/첨부 25초·전체 53초), 타임아웃 시 다음 모델 fallback, Gemini 3 thinkingLevel LOW 분기, past 경량 컨텍스트(기록 목록 제외·건강카드 요약만), 실패 시도 로그·1회 백오프 재시도(429/503만)·원인별 오류 문구(타임아웃/혼잡/404 설정)');
})().catch(e => {console.error(e); process.exit(1);});
