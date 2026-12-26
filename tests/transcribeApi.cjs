// /api/transcribe — Gemini 음성 받아쓰기 API 테스트
// (요청 검증, 모델 fallback, 프롬프트·inlineData 구조, 따옴표·코드펜스 정리, 빈 음성 처리)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const babel = require('@babel/core');
const Module = require('node:module');
const path = require('node:path');

function loadApi() {
  const file = 'api/transcribe.js';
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

async function call(body, opts = {}) {
  // 테스트끼리 IP rate limit(분당 20회)을 공유하지 않도록 매 호출 전에 초기화한다.
  guard.resetRateLimit();
  process.env.SUPABASE_URL = 'https://proj.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'anon-key';
  if (opts.env !== false) process.env.GEMINI_API_KEY = 'test-key';
  else delete process.env.GEMINI_API_KEY;
  const captured = [];
  const timeoutMsAsked = [];
  const responses = Array.isArray(opts.responses) ? opts.responses : [opts.response];
  let i = 0;
  const originalFetch = global.fetch;
  const originalTimeout = AbortSignal.timeout;
  AbortSignal.timeout = (ms) => {
    timeoutMsAsked.push(ms);
    if (opts.fastTimeout) {
      const ctrl = new AbortController();
      setTimeout(() => ctrl.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), 15);
      return ctrl.signal;
    }
    return originalTimeout.call(AbortSignal, ms);
  };
  global.fetch = async (url, init = {}) => {
    const u = String(url);
    const rpc = usageMock.usageRpcResponse(u, init);
    if (rpc) return rpc;
    if (u.includes('/auth/v1/user')) return usageMock.jsonRes(200, {id: 'user-1', email: 'u@example.com'});
    if (u.includes('/rest/v1/profiles')) return usageMock.jsonRes(200, []);
    captured.push({url: u, request: JSON.parse(init.body), signal: init.signal});
    const r = responses[Math.min(i, responses.length - 1)];
    i++;
    if (r && r.hang) {
      return new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason || new DOMException('aborted', 'TimeoutError')));
      });
    }
    if (r && r.throw) throw r.throw;
    return {ok: !!(r && r.ok), status: (r && r.status) ?? 200, json: async () => (r && r.json) ?? {}};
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
    AbortSignal.timeout = originalTimeout;
  }
  return {...out, captured, timeoutMsAsked};
}

const okText = (textVal) => ({ok: true, status: 200, json: {candidates: [{content: {parts: [{text: textVal}]}}]}});

(async () => {
  // ── 상수 ──
  assert.equal(api.MAX_AUDIO_BASE64_LENGTH, Math.floor(4.5 * 1024 * 1024)); // P0-7: 4.5MB 이내
  // 응답이 가장 빠른 Flash Lite를 최우선으로, 2026-12 GA 모델 위주로 정리한 목록.
  assert.deepEqual(api.TRANSCRIBE_MODELS, ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash']);
  assert.equal(api.TRANSCRIBE_MODELS[0], 'gemini-2.5-flash-lite', 'Flash Lite 최우선');
  assert.equal(api.TRANSCRIBE_TIMEOUT_MS, 15000, '모델당 15초 타임아웃');
  assert.equal(api.TRANSCRIBE_TOTAL_TIMEOUT_MS, 45000, '전체 예산 45초');
  assert.ok(api.TRANSCRIBE_TOTAL_TIMEOUT_MS < 60000, '함수 60초 제한 안');
  // thinkingConfig 분기: 2.5-flash는 thinkingBudget 0, Gemini 3(3.8·3.6)는 thinkingLevel LOW
  assert.deepEqual(api.buildTranscribeGenerationConfig('gemini-2.5-flash', {temperature: 0}), {temperature: 0, thinkingConfig: {thinkingBudget: 0}});
  assert.deepEqual(api.buildTranscribeGenerationConfig('gemini-3.8-flash', {temperature: 0}), {temperature: 0, thinkingConfig: {thinkingLevel: 'LOW'}});
  assert.deepEqual(api.buildTranscribeGenerationConfig('gemini-3.6-flash', {temperature: 0}), {temperature: 0, thinkingConfig: {thinkingLevel: 'LOW'}});
  assert.equal('thinkingConfig' in api.buildTranscribeGenerationConfig('gemini-2.5-flash-lite', {temperature: 0}), false);
  assert.equal('thinkingConfig' in api.buildTranscribeGenerationConfig('gemini-3.5-flash-lite', {temperature: 0}), false);

  // ── cleanAudioMimeType: codec 파라미터 제거, 이상한 값은 기본값 ──
  assert.equal(api.cleanAudioMimeType('audio/webm;codecs=opus'), 'audio/webm');
  assert.equal(api.cleanAudioMimeType('audio/mp4;codecs=mp4a.40.2'), 'audio/mp4');
  assert.equal(api.cleanAudioMimeType('audio/ogg;codecs=opus'), 'audio/ogg');
  assert.equal(api.cleanAudioMimeType('audio/webm'), 'audio/webm');
  assert.equal(api.cleanAudioMimeType(undefined), 'audio/webm');
  assert.equal(api.cleanAudioMimeType(''), 'audio/webm');
  assert.equal(api.cleanAudioMimeType('junk<>'), 'audio/webm');
  assert.equal(api.cleanAudioMimeType('a'.repeat(80)), 'audio/webm');

  // ── cleanTranscriptText: 따옴표·코드펜스 벗기기 ──
  assert.equal(api.cleanTranscriptText('  어제 내과 다녀왔어요  '), '어제 내과 다녀왔어요');
  assert.equal(api.cleanTranscriptText('"어제 내과 다녀왔어요"'), '어제 내과 다녀왔어요');
  assert.equal(api.cleanTranscriptText("'어제 내과 다녀왔어요'"), '어제 내과 다녀왔어요');
  assert.equal(api.cleanTranscriptText('“어제 내과 다녀왔어요”'), '어제 내과 다녀왔어요');
  assert.equal(api.cleanTranscriptText('「어제 내과 다녀왔어요」'), '어제 내과 다녀왔어요');
  assert.equal(api.cleanTranscriptText('```text\n어제 내과 다녀왔어요\n```'), '어제 내과 다녀왔어요');
  assert.equal(api.cleanTranscriptText('```\n어제 내과 다녀왔어요\n```'), '어제 내과 다녀왔어요');
  // 감싼 게 아니면 그대로 둔다
  assert.equal(api.cleanTranscriptText('"어제 병원 가서 "좋아요" 했어요"'), '"어제 병원 가서 "좋아요" 했어요"');
  assert.equal(api.cleanTranscriptText('말했어요 "10000원"'), '말했어요 "10000원"');
  assert.equal(api.cleanTranscriptText(''), '');
  assert.equal(api.cleanTranscriptText(null), '');

  // ── 1) 빈 body → 400 ──
  const r1 = await call({}, {response: okText('x')});
  assert.equal(r1.status, 400);
  assert.equal(r1.captured.length, 0, 'audioBase64 누락 시 Gemini 호출 없음');

  // ── 2) audioBase64가 문자열이 아니면 400 ──
  const r2 = await call({audioBase64: 12345});
  assert.equal(r2.status, 400);

  // ── 3) base64가 너무 크면 413 ──
  const r3 = await call({audioBase64: 'a'.repeat(Math.floor(4.5 * 1024 * 1024) + 1)});
  assert.equal(r3.status, 413);

  // ── 4) GET → 405 ──
  const r4 = await call({audioBase64: 'AAAA'}, {method: 'GET', response: okText('x')});
  assert.equal(r4.status, 405);

  // ── 5) API 키 없음 → 500 ──
  const r5 = await call({audioBase64: 'AAAA'}, {env: false, response: okText('x')});
  assert.equal(r5.status, 500);

  // ── 6) 정상 요청: inlineData + 프롬프트 구조, 200 {text} ──
  const r6 = await call(
    {audioBase64: 'QUJD', mimeType: 'audio/webm;codecs=opus'},
    {response: okText('어제 내과 다녀왔어요')},
  );
  assert.equal(r6.status, 200);
  assert.equal(r6.body.text, '어제 내과 다녀왔어요');
  assert.deepEqual(r6.body.usage, {kind: 'transcribe', used: 1, limit: 50, remaining: 49, date: '2026-12-26'}, '성공 응답에 usage 포함');
  assert.equal(r6.captured.length, 1);
  const req6 = r6.captured[0];
  assert.match(req6.url, /models\/gemini-2\.5-flash-lite:generateContent/);
  assert.match(req6.url, /key=test-key/);
  assert.ok(req6.signal instanceof AbortSignal, 'fetch에 AbortSignal 전달');
  assert.deepEqual(r6.timeoutMsAsked, [15000], '모델당 15초 타임아웃');
  const parts6 = req6.request.contents[0].parts;
  assert.equal(parts6[0].inlineData.mimeType, 'audio/webm', 'codec 파라미터 없이 전달');
  assert.equal(parts6[0].inlineData.data, 'QUJD');
  const prompt = parts6[1].text;
  assert.match(prompt, /한국어/);
  assert.match(prompt, /들리는 그대로/);
  assert.match(prompt, /병원명, 약 이름, 날짜, 숫자/);
  assert.match(prompt, /빈 문자열/);
  assert.match(prompt, /진단·원인·투약 권고를 덧붙이지 않는다/);
  // 무음·잡음에서 추측·환각하지 말고 빈 문자열만 반환하라고 명시한다.
  assert.match(prompt, /무음·배경 잡음/);
  assert.match(prompt, /단어를 추측하거나 지어내지 말고/);
  assert.match(prompt, /빈 문자열 ""만 반환/);

  // ── 7) mimeType이 오면 정리해서 전달한다 ──
  const r7 = await call(
    {audioBase64: 'QUJD', mimeType: 'audio/mp4;codecs=mp4a.40.2'},
    {response: okText('오늘 약 먹었어요')},
  );
  assert.equal(r7.captured[0].request.contents[0].parts[0].inlineData.mimeType, 'audio/mp4');

  // ── 8) mimeType이 없어도 동작 ──
  const r8 = await call({audioBase64: 'QUJD'}, {response: okText('무기한 대기')});
  assert.equal(r8.captured[0].request.contents[0].parts[0].inlineData.mimeType, 'audio/webm');

  // ── 9) 모델이 따옴표·코드펜스로 감싸 보내도 벗겨서 내려준다 ──
  const r9 = await call({audioBase64: 'QUJD'}, {response: okText('"어제 치과 다녀왔어요"')});
  assert.equal(r9.body.text, '어제 치과 다녀왔어요');

  const r9b = await call({audioBase64: 'QUJD'}, {response: okText('```\n어제 치과 다녀왔어요\n```')});
  assert.equal(r9b.body.text, '어제 치과 다녀왔어요');

  // ── 9-2) 무음 환각 패턴은 빈 문자열로 방어한다 ──
  assert.equal(api.isSilentHallucination('감사합니다.'), true);
  assert.equal(api.isSilentHallucination('시청해 주셔서 감사합니다'), true);
  assert.equal(api.isSilentHallucination('구독과 좋아요'), true);
  assert.equal(api.isSilentHallucination('...'), true);
  assert.equal(api.isSilentHallucination('[무음]'), true);
  assert.equal(api.isSilentHallucination('어제 내과 다녀왔어요'), false);
  assert.equal(api.isSilentHallucination('어제 감사합니다 했어요'), false);
  assert.equal(api.sanitizeTranscriptText('"감사합니다."'), '');
  assert.equal(api.sanitizeTranscriptText('```\n[무음]\n```'), '');
  assert.equal(api.sanitizeTranscriptText('  어제 내과 다녀왔어요  '), '어제 내과 다녀왔어요');
  // API 응답에서도 무음 환각 2건을 빈 문자열로 방어한다(나머지 패턴은 위 순수 함수 검증).
  for (const halluc of ['감사합니다.', '[무음]']) {
    const rh = await call({audioBase64: 'QUJD'}, {response: okText(halluc)});
    assert.equal(rh.status, 200);
    assert.equal(rh.body.text, '', `무음 환각(${halluc}) → 빈 문자열`);
  }
  assert.equal(api.sanitizeTranscriptText('어제 감사합니다 했어요'), '어제 감사합니다 했어요', '실제 발화 문장은 유지');

  // ── 10) 무음·인식 불가 → 빈 문자열 200 ──
  const r10 = await call({audioBase64: 'QUJD'}, {response: okText('')});
  assert.equal(r10.status, 200);
  assert.equal(r10.body.text, '');

  const r10b = await call({audioBase64: 'QUJD'}, {response: {ok: true, status: 200, json: {candidates: []}}});
  assert.equal(r10b.status, 200);
  assert.equal(r10b.body.text, '');

  const r10c = await call({audioBase64: 'QUJD'}, {response: {ok: true, status: 200, json: {}}});
  assert.equal(r10c.status, 200);
  assert.equal(r10c.body.text, '');

  // ── 11) 503 → 같은 모델 1회 재시도(짧은 백오프)로 자가 치유 ──
  const tRetry = Date.now();
  const r11 = await call(
    {audioBase64: 'QUJD'},
    {responses: [
      {ok: false, status: 503, json: {error: {message: 'The model is overloaded'}}},
      okText('폴백 성공'),
    ]},
  );
  const retryElapsed = Date.now() - tRetry;
  assert.equal(r11.status, 200);
  assert.equal(r11.body.text, '폴백 성공');
  assert.equal(r11.captured.length, 2);
  assert.match(r11.captured[0].url, /gemini-2\.5-flash-lite:/);
  assert.match(r11.captured[1].url, /gemini-2\.5-flash-lite:/, '503은 같은 모델을 1번 재시도');
  assert.equal(api.TRANSCRIBE_RETRY_BACKOFF_MS >= 700 && api.TRANSCRIBE_RETRY_BACKOFF_MS <= 1000, true, '재시도 백오프 700~1000ms');
  assert.ok(retryElapsed >= api.TRANSCRIBE_RETRY_BACKOFF_MS - 50, `재시도 전에 짧게 백오프한다 (${retryElapsed}ms)`);

  // ── 11-a) 재시도도 실패하면 다음 모델로 fallback ──
  const r11a = await call(
    {audioBase64: 'QUJD'},
    {responses: [
      {ok: false, status: 503, json: {error: {message: 'The model is overloaded'}}},
      {ok: false, status: 503, json: {error: {message: 'The model is overloaded'}}},
      okText('다음 모델 성공'),
    ]},
  );
  assert.equal(r11a.status, 200);
  assert.equal(r11a.captured.length, 3);
  assert.match(r11a.captured[0].url, /gemini-2\.5-flash-lite:/);
  assert.match(r11a.captured[1].url, /gemini-2\.5-flash-lite:/);
  assert.match(r11a.captured[2].url, /gemini-3\.5-flash-lite:/, '재시도 후 실패하면 다음 모델로');

  // ── 11-2) 첫 모델이 응답하지 않으면 15초(테스트에서는 15ms) 뒤 끊고 다음 모델로 넘어가 200 ──
  const r11b = await call(
    {audioBase64: 'QUJD'},
    {fastTimeout: true, responses: [{hang: true}, okText('폴백 성공2')]},
  );
  assert.equal(r11b.status, 200);
  assert.equal(r11b.body.text, '폴백 성공2');
  assert.equal(r11b.captured.length, 2);
  assert.match(r11b.captured[0].url, /gemini-2\.5-flash-lite:/);
  assert.match(r11b.captured[1].url, /gemini-3\.5-flash-lite:/);
  assert.deepEqual(r11b.timeoutMsAsked, [15000, 15000]);

  // ── 12) 429·404도 fallback, 모두 실패하면 마지막 상태로 에러(429에서 1회 재시도 포함, 404는 재시도 없음) ──
  const r12 = await call(
    {audioBase64: 'QUJD'},
    {responses: [
      {ok: false, status: 429, json: {error: {message: 'Rate exceeded'}}},
      {ok: false, status: 404, json: {error: {message: 'not found'}}},
      {ok: false, status: 503, json: {error: {message: 'high demand'}}},
      {ok: false, status: 503, json: {error: {message: 'still down'}}},
    ]},
  );
  assert.equal(r12.status, 503);
  assert.equal(r12.body.error, api.SAFE_OVERLOAD_ERROR);
  assert.equal(r12.captured.length, 5, '429에서 1회 재시도 후 404는 재시도하지 않고 다음 모델로');

  // ── 12-2) 모든 모델이 404·미지원 모델이면 SAFE_CONFIG_ERROR, 재시도 없음 + 실패 시도·이유 로그(키 비노출) ──
  const origWarn = console.warn;
  const warnLogs = [];
  console.warn = (...a) => {warnLogs.push(a.map(String).join(' '));};
  let r12b;
  try {
    r12b = await call(
      {audioBase64: 'QUJD'},
      {responses: [{ok: false, status: 404, json: {error: {message: 'models/gemini-x is not found'}}}]},
    );
  } finally {
    console.warn = origWarn;
  }
  assert.equal(r12b.status, 404);
  assert.equal(r12b.body.error, api.SAFE_CONFIG_ERROR, '404는 설정 오류 안내');
  assert.equal(r12b.captured.length, 4, '404는 재시도하지 않는다');
  assert.equal(warnLogs.filter(l => l.startsWith('[api/transcribe] gemini')).length, 4, '실패 시도마다 로그');
  assert.ok(warnLogs.some(l => l.includes('[api/transcribe] gemini gemini-2.5-flash-lite attempt=1 status=404') && l.includes('is not found')));
  assert.equal(warnLogs.some(l => l.includes('attempt=2')), false, '404는 재시도 없음');
  assert.equal(warnLogs.some(l => l.includes('test-key') || l.includes('key=')), false, 'API 키는 로그에 남기지 않는다');

  // ── 12-3) 모든 모델 타임아웃이면 SAFE_TIMEOUT_ERROR(과부하 문구가 아니다), 타임아웃은 재시도 없음 ──
  const r12c = await call(
    {audioBase64: 'QUJD'},
    {fastTimeout: true, responses: [{hang: true}]},
  );
  assert.equal(r12c.status, 503);
  assert.equal(r12c.body.error, api.SAFE_TIMEOUT_ERROR);
  assert.notEqual(r12c.body.error, api.SAFE_OVERLOAD_ERROR, '타임아웃을 과부하 문구로 안내하지 않는다');
  assert.equal(r12c.captured.length, 4, '타임아웃은 재시도하지 않는다');

  // ── 13) 일반 에러(예: 401)는 fallback 없이 그대로 ──
  const r13 = await call(
    {audioBase64: 'QUJD'},
    {responses: [{ok: false, status: 401, json: {error: {message: 'API key invalid'}}}]},
  );
  assert.equal(r13.status, 401);
  assert.equal(r13.captured.length, 1);

  // ── 14) 네트워크 예외도 다음 모델로 시도, 모두 실패 시 503 ──
  const r14 = await call(
    {audioBase64: 'QUJD'},
    {responses: [
      {throw: new Error('network down')},
      {throw: new Error('network down')},
      {throw: new Error('network down')},
      {throw: new Error('network down')},
    ]},
  );
  assert.equal(r14.status, 503);
  assert.equal(r14.captured.length, 4);

  console.log('PASS: /api/transcribe — 요청 검증(400/413/405/500), inlineData+프롬프트 구조, MIME 정리, 따옴표·코드펜스 제거, 빈 음성 빈 문자열, 모델 fallback(503/429/404·예외), 모델별 AbortSignal.timeout(15초·전체 45초)와 thinkingConfig 분기, 실패 시도 로그·1회 백오프 재시도(429/503만)·원인별 오류 문구(타임아웃/혼잡/404 설정)');
})().catch(e => {console.error(e); process.exit(1);});
