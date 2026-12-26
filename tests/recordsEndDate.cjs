// 기간 기록(end_date / endDate) — 모델·저장 매핑·AI 추출 방어·달력 연속 막대 UI 통합 테스트
// 1) model: normalizeEndDate(null/같은 날/앞선 날 → null, 유효 기간 → 종료일), recordSpansDate 포함 범위(12/1~3)
// 2) records.ts: endDate ↔ end_date 매핑(빈 값·무효 → null), end_date 없는 옛 행 하위 호환
// 3) api/chat.js: SYSTEM·PAST_SYSTEM end_date 스키마/규칙, 서버 정규화(같은 날·앞선 날·형식 오류 → null), batch 정규화
// 4) gemini.ts: 응답 end_date 정규화(클라이언트 방어)
// 5) App UI: 달력 연속 막대(12/1~12/3 생리) 둥근/평평한 끝, 선택일 목록·상세 라벨, 종료일 편집, AI 초안 미리보기·수정 폼, Gemini 장애 시 로컬 기간 파서
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');
const {JSDOM} = require('jsdom');
const usageMock = require('./aiUsageRpcMock.cjs');
const uiCloud = require('./uiCloudMock.cjs');

const root = process.cwd();

function compileTs(file, moduleObj) {
  const out = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    filename: file, babelrc: false, configFile: false,
    plugins: [
      ['@babel/plugin-transform-typescript', {isTSX: true, allowDeclareFields: true}],
      ['@babel/plugin-transform-react-jsx', {runtime: 'automatic'}],
      '@babel/plugin-transform-modules-commonjs',
    ],
  });
  const mod = moduleObj || new Module(file);
  mod.filename = path.resolve(file);
  mod.paths = Module._nodeModulePaths(path.dirname(mod.filename));
  mod._compile(out.code, mod.filename);
  return mod.exports;
}

// ── 1) model.ts ────────────────────────────────────────────────
const model = compileTs(path.join(root, 'src/model.ts'));
const {
  normalizeEndDate, recordSpansDate, isRangeRecord, recordEndDate, eachDateInRange,
  rangeBarEdges, dateRangeLabel, dateRangeShort, recordDateLabel, recordShortLabel,
  parseKoreanRangeText, isValidIsoDate, addDaysIso,
} = model;

// normalizeEndDate: null·빈 값·형식 오류·존재하지 않는 날짜·같은 날·앞선 날 → null, 뒤의 유효 날짜 → 그대로
assert.equal(normalizeEndDate('2026-12-01', null), null, 'null → null');
assert.equal(normalizeEndDate('2026-12-01', ''), null, '빈 값 → null');
assert.equal(normalizeEndDate('2026-12-01', undefined), null, 'undefined → null');
assert.equal(normalizeEndDate('2026-12-01', '2026-12-01'), null, '같은 날 → null');
assert.equal(normalizeEndDate('2026-12-01', '2026-11-30'), null, '시작일보다 앞서면 → null');
assert.equal(normalizeEndDate('2026-12-01', '12/3'), null, '형식 오류 → null');
assert.equal(normalizeEndDate('2026-12-01', '2026-02-30'), null, '없는 날짜 → null');
assert.equal(normalizeEndDate('', '2026-12-03'), null, '시작일 없음 → null');
assert.equal(normalizeEndDate('2026-12-01', '2026-12-03'), '2026-12-03', '유효한 기간 → 종료일 유지');
assert.equal(normalizeEndDate('2026-12-01', '2027-01-02'), '2027-01-02', '해를 넘기는 기간도 유지');

// recordSpansDate 포함 범위: 2026-12-01 ~ 2026-12-03 은 12/1·12/2·12/3 만 포함(11/30·12/4 제외)
const range = {date: '2026-12-01', endDate: '2026-12-03'};
assert.deepEqual(eachDateInRange('2026-12-01', '2026-12-03'), ['2026-12-01', '2026-12-02', '2026-12-03']);
assert.equal(recordSpansDate(range, '2026-11-30'), false, '11-30 제외');
assert.equal(recordSpansDate(range, '2026-12-01'), true, '시작일 포함');
assert.equal(recordSpansDate(range, '2026-12-02'), true, '중간일 포함');
assert.equal(recordSpansDate(range, '2026-12-03'), true, '종료일 포함');
assert.equal(recordSpansDate(range, '2026-12-04'), false, '12-04 제외');
// 하루짜리 기록은 그 날만 포함(기존 동작 유지)
const single = {date: '2026-12-01'};
assert.equal(recordSpansDate(single, '2026-12-01'), true);
assert.equal(recordSpansDate(single, '2026-12-02'), false);
assert.equal(isRangeRecord(range), true);
assert.equal(isRangeRecord(single), false);
assert.equal(isRangeRecord({date: '2026-12-01', endDate: '2026-12-01'}), false, '같은 날 endDate는 하루짜리');
assert.equal(recordEndDate(range), '2026-12-03');
assert.equal(recordEndDate(single), '2026-12-01');
assert.equal(recordEndDate({date: '2026-12-01', endDate: '2026-11-01'}), '2026-12-01', '잘못된 endDate 무시');

// 주간 막대 끝 둥글기: 주 시작(일)~토 안에서만 둥글고, 다음 주로 이어지면 평평하게
// 2026-12-04(금)~2026-12-08(화): 첫 주(11/29~12/5)는 12/4 왼쪽 둥글게·오른쪽 평평, 12/5 는 주 끝이라 오른쪽 둥글게
const w1Start = '2026-11-29', w1End = '2026-12-05';
assert.deepEqual(rangeBarEdges('2026-12-04', '2026-12-08', '2026-12-04', w1Start, w1End), {leftRound: true, rightRound: false});
assert.deepEqual(rangeBarEdges('2026-12-04', '2026-12-08', '2026-12-05', w1Start, w1End), {leftRound: false, rightRound: true});
// 다음 주(12/6~12/12)는 주 시작 12/6 왼쪽 둥글게·중간 12/7 평평·종료일 12/8 오른쪽 둥글게
const w2Start = '2026-12-06', w2End = '2026-12-12';
assert.deepEqual(rangeBarEdges('2026-12-04', '2026-12-08', '2026-12-06', w2Start, w2End), {leftRound: true, rightRound: false});
assert.deepEqual(rangeBarEdges('2026-12-04', '2026-12-08', '2026-12-07', w2Start, w2End), {leftRound: false, rightRound: false});
assert.deepEqual(rangeBarEdges('2026-12-04', '2026-12-08', '2026-12-08', w2Start, w2End), {leftRound: false, rightRound: true});

// 날짜 라벨
assert.equal(dateRangeLabel('2026-12-01', '2026-12-03'), '2026년 12월 1일 ~ 3일');
assert.equal(dateRangeLabel('2026-12-01', '2026-12-01'), '2026년 12월 1일', '같은 날이면 기존 라벨');
assert.equal(dateRangeLabel('2026-12-30', '2027-01-02'), '2026년 12월 30일 ~ 2027년 1월 2일');
assert.equal(dateRangeShort('2026-12-01', '2026-12-03'), '12월 1일 ~ 3일');
assert.equal(recordDateLabel(range), '2026년 12월 1일 ~ 3일');
assert.equal(recordDateLabel(single), '2026년 12월 1일');
assert.equal(recordShortLabel(range), '12월 1일 ~ 3일');
assert.equal(recordShortLabel(single), '12월 1일');
assert.equal(isValidIsoDate('2026-02-29'), false);
assert.equal(addDaysIso('2026-12-31', 1), '2027-01-01');

// 로컬 기간 파서(Gemini 장애 백업)
assert.deepEqual(parseKoreanRangeText('1일부터 3일까지 생리했어', '2026-12-26'), {date: '2026-12-01', endDate: '2026-12-03'});
assert.deepEqual(parseKoreanRangeText('12/1~12/3 감기몸살', '2026-12-26'), {date: '2026-12-01', endDate: '2026-12-03'});
assert.deepEqual(parseKoreanRangeText('12/1~3 감기', '2026-12-26'), {date: '2026-12-01', endDate: '2026-12-03'});
assert.deepEqual(parseKoreanRangeText('12월 1일 ~ 3일', '2026-12-26'), {date: '2026-12-01', endDate: '2026-12-03'});
assert.deepEqual(parseKoreanRangeText('12월 1일부터 12월 3일까지', '2026-12-26'), {date: '2026-12-01', endDate: '2026-12-03'});
assert.deepEqual(parseKoreanRangeText('2026-12-01~2026-12-03', '2026-12-26'), {date: '2026-12-01', endDate: '2026-12-03'});
assert.deepEqual(parseKoreanRangeText('2026-12-01 ~ 12-03', '2026-12-26'), {date: '2026-12-01', endDate: '2026-12-03'});
assert.deepEqual(parseKoreanRangeText('어제부터 오늘까지 열 났어', '2026-12-26'), {date: '2026-12-25', endDate: '2026-12-26'});
assert.equal(parseKoreanRangeText('오늘 두통이 있었어', '2026-12-26'), null, '기간이 아니면 null');
assert.equal(parseKoreanRangeText('3일부터 1일까지', '2026-12-26'), null, '끝이 시작보다 앞서면 null');
console.log('PASS: model — end_date 정규화(null·같은 날·앞선 날), 12/1~12/3 포함 범위, 막대 끝 둥글기, 날짜 라벨, 로컬 기간 파서');

// ── 2) records.ts 매핑 ────────────────────────────────────────
{
  const recSrc = path.join(root, 'src/lib/records.ts');
  const mod = new Module(recSrc);
  mod.filename = recSrc;
  mod.paths = Module._nodeModulePaths(path.dirname(recSrc));
  const origRequire = mod.require.bind(mod);
  mod.require = (name) => {
    if (name === './supabase') return {supabase: {from() {throw new Error('no db');}, auth: {getUser: async () => ({data: {user: null}})}}};
    if (name === './storage') return {resolvePhotoUrl: async (s) => s};
    if (name.startsWith('.')) {
      const base = path.resolve(path.dirname(recSrc), name);
      const resolved = ['', '.tsx', '.ts', '.js'].map(ext => base + ext).find(f => fs.existsSync(f) && fs.statSync(f).isFile());
      if (resolved) return compileTs(resolved);
    }
    return origRequire(name);
  };
  const out = babel.transformSync(fs.readFileSync(recSrc, 'utf8'), {
    filename: recSrc, babelrc: false, configFile: false,
    plugins: ['@babel/plugin-transform-typescript', '@babel/plugin-transform-modules-commonjs'],
  });
  mod._compile(out.code, recSrc);
  const recordsLib = mod.exports;
  assert.equal(typeof recordsLib.toRow, 'function', 'toRow export');
  assert.equal(typeof recordsLib.fromRow, 'function', 'fromRow export');

  const row = recordsLib.toRow({id: 'r1', title: '생리', date: '2026-12-01', endDate: '2026-12-03', dateNote: '', category: '여성 건강', hospital: '', body: '', original: '', cost: '', planned: false, photos: []}, 'u1');
  assert.equal(row.end_date, '2026-12-03', 'endDate → end_date');
  assert.equal(row.date, '2026-12-01');
  const rowEmpty = recordsLib.toRow({id: 'r2', title: '두통', date: '2026-12-01', endDate: '', dateNote: '', category: '일상·증상', hospital: '', body: '', original: '', cost: '', planned: false, photos: []}, 'u1');
  assert.equal(rowEmpty.end_date, null, '빈 endDate → null');
  const rowSame = recordsLib.toRow({id: 'r3', title: '두통', date: '2026-12-01', endDate: '2026-12-01', dateNote: '', category: '일상·증상', hospital: '', body: '', original: '', cost: '', planned: false, photos: []}, 'u1');
  assert.equal(rowSame.end_date, null, '같은 날 endDate → null');

  (async () => {
    const fromRange = await recordsLib.fromRow({id: 'r1', date: '2026-12-01', end_date: '2026-12-03', category: '여성 건강', title: '생리', date_note: '', photos: []});
    assert.equal(fromRange.endDate, '2026-12-03', 'end_date → endDate');
    // end_date 컬럼이 없던 시절의 행(키 없음 / null) — 하루짜리 기록으로 하위 호환
    const fromOld = await recordsLib.fromRow({id: 'old', date: '2026-12-01', category: '일상·증상', title: '두통', date_note: null, photos: []});
    assert.equal(fromOld.date, '2026-12-01');
    assert.equal(!!fromOld.endDate, false, '옛 행(컬럼 없음)은 endDate 없음');
    assert.equal(isRangeRecord(fromOld), false, '옛 행은 하루짜리');
    const fromNull = await recordsLib.fromRow({id: 'n', date: '2026-12-01', end_date: null, category: '일상·증상', title: '두통', date_note: null, photos: []});
    assert.equal(!!fromNull.endDate, false, 'end_date null → endDate 없음');
    const fromBad = await recordsLib.fromRow({id: 'b', date: '2026-12-01', end_date: '2026-11-01', category: '일상·증상', title: '두통', date_note: null, photos: []});
    assert.equal(!!fromBad.endDate, false, '시작일보다 앞선 end_date 무시');
    console.log('PASS: records.ts — endDate ↔ end_date 매핑(빈 값·무효 → null), end_date 없는 옛 행 하위 호환');
    await testChatApi();
  })().catch(e => {console.error(e); process.exit(1);});
}

// ── 3) api/chat.js ────────────────────────────────────────────
async function testChatApi() {
  const file = 'api/chat.js';
  const out = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    filename: file, babelrc: false, configFile: false,
    plugins: ['@babel/plugin-transform-modules-commonjs'],
  });
  const mod = new Module(file);
  mod.filename = path.resolve(file);
  mod.paths = Module._nodeModulePaths(path.dirname(mod.filename));
  mod._compile(out.code, mod.filename);
  const api = mod.exports;
  const handler = api.default;

  // 직접 단위 검사
  assert.equal(api.normalizeEndDate('2026-12-01', '2026-12-03'), '2026-12-03');
  assert.equal(api.normalizeEndDate('2026-12-01', '2026-12-01'), null);
  assert.equal(api.normalizeEndDate('2026-12-01', '2026-11-30'), null);
  assert.equal(api.normalizeEndDate('2026-12-01', null), null);
  assert.equal(api.normalizeEndDate('2026-12-01', '2026-13-01'), null);
  assert.equal(api.normalizeEndDate('2026-12-01', '2026-02-30'), null);

  async function call(body, geminiReply) {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.SUPABASE_URL = 'https://proj.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-key';
    require(path.resolve(root, 'src/lib/apiGuard.cjs')).resetRateLimit();
    const captured = [];
    const originalFetch = global.fetch;
    global.fetch = async (url, init = {}) => {
      const u = String(url);
      const rpc = usageMock.usageRpcResponse(u, init);
      if (rpc) return rpc;
      if (u.includes('/auth/v1/user')) return usageMock.jsonRes(200, {id: 'user-1', email: 'u@example.com'});
      if (u.includes('/rest/v1/profiles')) return usageMock.jsonRes(200, []);
      captured.push({url, request: JSON.parse(init.body)});
      return {ok: true, status: 200, json: async () => ({candidates: [{content: {parts: [{text: JSON.stringify(geminiReply)}]}}]})};
    };
    const resObj = {statusCode: 200, payload: null};
    const res = {status(code) {resObj.statusCode = code; return res;}, json(p) {resObj.payload = p; return res;}};
    try {
      await handler({method: 'POST', headers: {authorization: 'Bearer token-ok'}, body}, res);
    } finally {
      global.fetch = originalFetch;
    }
    return {...resObj, captured};
  }
  const extractedBase = {date: '2026-12-01', date_note: null, category: '여성 건강', title: '생리', hospital: null, body: '1일부터 3일까지 생리했어', cost: null, planned: false};
  const reply = (extracted, extra = {}) => ({intent: 'single', summary: null, items: [], extracted, missing: [], question: null, new_medications: [], ...extra});

  // SYSTEM 프롬프트: end_date 스키마 + 기간 규칙
  const r1 = await call({messages: [{role: 'user', content: '1일부터 3일까지 생리했어'}], mode: 'record', context: {records: [], healthCard: null}},
    reply({...extractedBase, end_date: '2026-12-03'}));
  const systemPrompt = r1.captured[0].request.system_instruction.parts[0].text;
  assert.match(systemPrompt, /"end_date": null/, 'SYSTEM JSON 스키마에 end_date');
  assert.match(systemPrompt, /- end_date: 기간 기록의 종료일/);
  assert.match(systemPrompt, /하나의 연속된 기간·사건/, '연속 기간 규칙');
  assert.match(systemPrompt, /종료일을 버리거나 별개의 항목으로 쪼개지 않는다/);
  assert.match(systemPrompt, /하루만 말했거나 기간이 아니면 end_date는 null/);
  assert.equal(r1.statusCode, 200);
  assert.equal(r1.payload.extracted.end_date, '2026-12-03', '유효한 기간 유지');
  assert.equal(r1.payload.extracted.date, '2026-12-01', '시작일 유지');
  assert.equal(r1.payload.intent, 'single');

  // PAST_SYSTEM 프롬프트: end_date 스키마 + 규칙
  const r2 = await call({messages: [{role: 'user', content: '예전에 1일부터 3일까지 생리했었어'}], mode: 'past'},
    reply({...extractedBase, date: '2026-11-01', end_date: '2026-11-03'}, {}));
  const pastPrompt = r2.captured[0].request.system_instruction.parts[0].text;
  assert.match(pastPrompt, /"extracted":\{date,date_note,end_date,category,title,hospital,body,cost,planned\}/, 'PAST JSON 스키마에 end_date');
  assert.match(pastPrompt, /- end_date: 기간 기록의 종료일/);
  assert.match(pastPrompt, /하나의 연속된 기간·사건/);
  assert.equal(r2.payload.extracted.end_date, '2026-11-03');

  // 서버 정규화 — 같은 날 → null
  const r3 = await call({messages: [{role: 'user', content: '12월 1일 두통'}], mode: 'record'},
    reply({...extractedBase, date: '2026-12-01', end_date: '2026-12-01'}));
  assert.equal(r3.payload.extracted.end_date, null, '같은 날 end_date → null');
  // 앞선 날 → null
  const r4 = await call({messages: [{role: 'user', content: '12월 1일 두통'}], mode: 'record'},
    reply({...extractedBase, date: '2026-12-01', end_date: '2026-11-30'}));
  assert.equal(r4.payload.extracted.end_date, null, '앞선 날 end_date → null');
  // 형식 오류 → null
  const r5 = await call({messages: [{role: 'user', content: '12월 1일 두통'}], mode: 'record'},
    reply({...extractedBase, date: '2026-12-01', end_date: '12/3'}));
  assert.equal(r5.payload.extracted.end_date, null, '형식 오류 end_date → null');
  // 누락 / null → null 키 채워짐
  const r6 = await call({messages: [{role: 'user', content: '12월 1일 두통'}], mode: 'record'}, reply({...extractedBase}));
  assert.equal(r6.payload.extracted.end_date, null, '누락 → null');
  const r7 = await call({messages: [{role: 'user', content: '12월 1일 두통'}], mode: 'record'}, reply({...extractedBase, end_date: null}));
  assert.equal(r7.payload.extracted.end_date, null, 'null 유지');
  // camelCase endDate 로 와도 end_date 로 통일
  const r8 = await call({messages: [{role: 'user', content: '1일부터 3일까지 생리했어'}], mode: 'record'},
    reply({...extractedBase, endDate: '2026-12-03'}));
  assert.equal(r8.payload.extracted.end_date, '2026-12-03', 'endDate 별칭 호환');
  assert.equal('endDate' in r8.payload.extracted, false, 'endDate 키 제거');
  // batch items 각각 정규화
  const r9 = await call({messages: [{role: 'user', content: '12월 1일부터 3일 생리, 12월 5일 두통'}], mode: 'record'},
    reply(null, {intent: 'batch', items: [
      {...extractedBase, date: '2026-12-01', end_date: '2026-12-03'},
      {...extractedBase, title: '두통', category: '일상·증상', date: '2026-12-05', end_date: '2026-12-04'},
    ]}));
  assert.equal(r9.payload.items[0].end_date, '2026-12-03', 'batch 유효 기간 유지');
  assert.equal(r9.payload.items[1].end_date, null, 'batch 앞선 날 → null');

  console.log('PASS: /api/chat — SYSTEM·PAST_SYSTEM end_date 스키마/기간 규칙, 서버 정규화(null·같은 날·앞선 날·형식 오류 → null, endDate 별칭, batch)');

  await testGeminiClient();
}

// ── 4) gemini.ts 응답 정규화 ──────────────────────────────────
async function testGeminiClient() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {url: 'https://localhost/', pretendToBeVisual: true});
  const {window} = dom;
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame']) {
    if (key in window) {
      try {Object.defineProperty(global, key, {value: window[key], configurable: true, writable: true});} catch {}
    }
  }
  global.IS_REACT_ACT_ENVIRONMENT = true;
  window.HTMLElement.prototype.scrollIntoView = function () {};

  const uiState = {session: null, recordsRows: [], healthCardRow: null};
  const supabaseMock = {
    _state: uiState,
    auth: {
      getSession: async () => ({data: {session: uiState.session}}),
      getUser: async () => ({data: {user: uiState.session?.user || null}}),
      onAuthStateChange: () => ({data: {subscription: {unsubscribe() {}}}}),
      signOut: async () => ({error: null}),
    },
    rpc: async () => ({data: null, error: null}),
    from(table) {
      if (table === 'profiles') {
        return {select() {const chain = {eq() {return chain;}, maybeSingle: async () => ({data: null, error: {code: '42P01', message: 'no table'}})}; return chain;}, upsert: async () => ({error: null})};
      }
      if (table === 'health_cards') {
        return uiCloud.makeCloudHealthCardsTable(uiState);
      }
      if (table === 'records') {
        return uiCloud.makeCloudRecordsTable(uiState);
      }
      throw new Error('unexpected table ' + table);
    },
    storage: {from() {return {upload: async () => ({error: null}), createSignedUrl: async () => ({data: {signedUrl: 'https://signed.example/x'}, error: null}), getPublicUrl: (p) => ({data: {publicUrl: `https://x/${p}`}}), remove: async () => ({error: null})};}},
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

  const gemini = loadFile(path.join(root, 'src/lib/gemini.ts'));
  const jsonRes = (payload) => ({ok: true, status: 200, json: async () => payload});
  let replyPayload = null;
  global.fetch = async (url) => {
    if (String(url) === '/api/chat') return jsonRes(replyPayload);
    throw new Error('unexpected fetch ' + url);
  };
  const base = {date_note: null, category: '여성 건강', title: '생리', hospital: null, body: null, cost: null, planned: false};
  const send = () => gemini.sendChat([{role: 'user', content: '1일부터 3일까지 생리했어'}]);

  replyPayload = {intent: 'single', extracted: {...base, date: '2026-12-01', end_date: '2026-12-03'}, items: [], missing: [], question: null};
  assert.equal((await send()).extracted.end_date, '2026-12-03', '유효 기간 유지');
  replyPayload = {intent: 'single', extracted: {...base, date: '2026-12-01', end_date: '2026-12-01'}, items: [], missing: [], question: null};
  assert.equal((await send()).extracted.end_date, null, '같은 날 → null');
  replyPayload = {intent: 'single', extracted: {...base, date: '2026-12-01', end_date: '2026-11-01'}, items: [], missing: [], question: null};
  assert.equal((await send()).extracted.end_date, null, '앞선 날 → null');
  replyPayload = {intent: 'single', extracted: {...base, date: '2026-12-01'}, items: [], missing: [], question: null};
  assert.equal((await send()).extracted.end_date, null, '누락 → null');
  replyPayload = {intent: 'single', extracted: {...base, date: '2026-12-01', endDate: '2026-12-04'}, items: [], missing: [], question: null};
  const alias = await send();
  assert.equal(alias.extracted.end_date, '2026-12-04', 'endDate 별칭 → end_date');
  assert.equal('endDate' in alias.extracted, false);
  replyPayload = {intent: 'batch', extracted: null, items: [
    {...base, date: '2026-12-01', end_date: '2026-12-03'},
    {...base, date: '2026-12-05', end_date: '2026-12-05'},
  ], missing: [], question: null};
  const batch = await send();
  assert.equal(batch.items[0].end_date, '2026-12-03');
  assert.equal(batch.items[1].end_date, null, 'batch 같은 날 → null');

  console.log('PASS: gemini.ts — 응답 end_date 정규화(같은 날·앞선 날·누락 → null, endDate 별칭, batch)');

  await testUi(loadFile, jsonRes, supabaseMock);
}

// ── 5) App UI 통합 테스트 ─────────────────────────────────────
async function testUi(loadFile, jsonRes, supabaseMock) {
  const React = require('react');
  const {createRoot} = require('react-dom/client');
  const {act} = React;
  const App = loadFile(path.join(root, 'src/App.tsx')).default;

  function text() {return document.body.textContent || '';}
  function allButtons() {return [...document.querySelectorAll('button')];}
  function byLabel(label) {return allButtons().find(b => b.getAttribute('aria-label') === label);}
  function byText(label) {return allButtons().find(b => (b.textContent || '').trim() === label);}
  function confirmRecordBtn() {return allButtons().filter(b => (b.textContent || '').trim() === '기록하기' && !b.getAttribute('aria-label')).pop();}
  async function settle(ms = 30) {await act(async () => {await new Promise(r => setTimeout(r, ms));});}
  async function tap(el) {assert.ok(el, '요소를 찾을 수 없음'); await act(async () => {el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));}); await settle();}
  function setInput(el, value) {
    assert.ok(el, '입력 요소를 찾을 수 없음');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, value);
    el.dispatchEvent(new window.Event('input', {bubbles: true}));
  }
  async function sendMessage(value) {
    const ta = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
    assert.ok(ta, '채팅 입력창');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    await act(async () => {setter.call(ta, value); ta.dispatchEvent(new window.Event('input', {bubbles: true}));});
    const send = byLabel('전송');
    assert.ok(send, '전송 버튼');
    await act(async () => {send.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));});
    await settle(120);
  }

  const state = supabaseMock._state;
  state.calls = {chat: []};
  global.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u === '/api/chat') {
      state.calls.chat.push({body: JSON.parse(init.body)});
      if (state.chatReject) throw new Error('Failed to fetch');
      return state.chatResponse;
    }
    if (u === '/api/health-card') return jsonRes({done: true, question: null, medications: [], allergies: [], conditions: [], familyHistory: []});
    if (u === '/api/transcribe') return jsonRes({text: ''});
    throw new Error('unexpected fetch ' + u);
  };

  const REC_KEY = 'onrecord.entries.v1';
  let reactRoot;
  async function mount() {
    document.body.innerHTML = '<div id="root"></div>';
    reactRoot = createRoot(document.getElementById('root'));
    await act(async () => {reactRoot.render(React.createElement(App));});
    await settle(1700);
  }
  async function unmount() {await act(async () => {reactRoot.unmount();});}
  function deviceMode() {
    // AI 채팅은 로그인 후에만 쓸 수 있다 — 기본 건강카드가 있는 로그인 사용자로 연다.
    uiCloud.loginSession(state);
    state.healthCardRow = {medications: ['루틴약'], allergies: [], conditions: [], family_history: [], past_medications: [], supplements: [], vaccinations: [], specialty_cards: {}};
    window.localStorage.setItem('healstory.first_run.done', '1');
  }
  function storedRecords() {return JSON.parse(window.localStorage.getItem(REC_KEY) || '[]');}

  // 이번 달 안에서 한 주(일~토) 안에 들어가는 월~목 시작 3일 연속을 고른다.
  const now = new Date();
  const Y = now.getFullYear(), M = now.getMonth();
  const lastDay = new Date(Y, M + 1, 0).getDate();
  let startDay = 1;
  for (let dd = 1; dd + 2 <= lastDay; dd++) {
    const w = new Date(Y, M, dd).getDay();
    if (w >= 1 && w <= 4) {startDay = dd; break;}
  }
  const pad = (n) => String(n).padStart(2, '0');
  const D1 = `${Y}-${pad(M + 1)}-${pad(startDay)}`;
  const D2 = `${Y}-${pad(M + 1)}-${pad(startDay + 1)}`;
  const D3 = `${Y}-${pad(M + 1)}-${pad(startDay + 2)}`;
  const shortLabel = `${M + 1}월 ${startDay}일 ~ ${startDay + 2}일`;
  const fullLabel = `${Y}년 ${M + 1}월 ${startDay}일 ~ ${startDay + 2}일`;

  const rangeRec = {id: 'range1', title: '생리', date: D1, endDate: D3, dateNote: '', category: '여성 건강', hospital: '', body: '1일부터 3일까지 생리했어', original: '', cost: '', planned: false, photos: []};
  const singleRec = {id: 'single1', title: '두통', date: D1, dateNote: '', category: '일상·증상', hospital: '', body: '', original: '', cost: '', planned: false, photos: []};

  window.localStorage.clear();
  state.session = null; state.recordsRows = []; state.healthCardRow = null;
  deviceMode();
  uiCloud.seedCloudRecords(state, [rangeRec, singleRec]);
  window.history.replaceState({}, '', '/');
  window.confirm = () => true;
  await mount();

  // ── A) 캘린더 연속 막대 ──
  await tap(byLabel('캘린더'));
  const bars = [...document.querySelectorAll('[data-range-bar="range1"]')];
  assert.equal(bars.length, 3, '기간 기록은 시작일~종료일 3칸에 모두 표시');
  assert.deepEqual(bars.map(b => b.getAttribute('data-range-date')), [D1, D2, D3], '12/1·12/2·12/3 순서');
  assert.equal(bars[0].getAttribute('data-cap-left'), 'round', '시작일 왼쪽 둥글게');
  assert.equal(bars[0].getAttribute('data-cap-right'), 'flat', '이어지는 시작일 오른쪽 평평');
  assert.equal(bars[1].getAttribute('data-cap-left'), 'flat', '중간일 왼쪽 평평');
  assert.equal(bars[1].getAttribute('data-cap-right'), 'flat', '중간일 오른쪽 평평');
  assert.equal(bars[2].getAttribute('data-cap-left'), 'flat', '종료일 왼쪽 평평');
  assert.equal(bars[2].getAttribute('data-cap-right'), 'round', '종료일 오른쪽 둥글게');
  assert.equal((bars[0].textContent || '').trim(), '생리', '시작일 칸에 제목');
  assert.equal((bars[1].textContent || '').trim(), '', '중간일 칸은 이어지는 막대만(제목 없음)');
  assert.equal((bars[2].textContent || '').trim(), '', '종료일 칸은 이어지는 막대만');
  assert.equal(bars[0].style.borderRadius, '9999px 0 0 9999px', '시작일 모서리: 왼쪽 둥글게·오른쪽 평평');
  assert.equal(bars[2].style.borderRadius, '0 9999px 9999px 0', '종료일 모서리: 오른쪽 둥글게·왼쪽 평평');
  // range 바는 격자 칸 안에 있고, 하루짜리 기록은 기존 알약 UI 그대로(데이터 속성 없음)
  assert.ok(document.querySelector(`[data-cal-day="${D2}"] [data-range-bar="range1"]`), '중간일 칸에 막대 조각');
  assert.equal(document.querySelector('[data-range-bar="single1"]'), null, '하루짜리 기록은 기간 막대 아님');
  assert.ok((document.querySelector(`[data-cal-day="${D1}"]`).textContent || '').includes('두통'), '하루짜리 기록은 기존 알약으로 표시');

  // ── B) 선택일 목록·기록 상세의 기간 라벨 ──
  await tap(document.querySelector(`[data-cal-day="${D2}"]`));
  assert.ok(text().includes(fullLabel), '중간일을 눌러 연 상세에 기간 라벨 표시');
  assert.ok(text().includes(`${shortLabel} · 여성 건강`), '선택일 목록 카드에 기간 라벨 표시');
  assert.equal(document.querySelectorAll('[data-range-bar="range1"]').length >= 3, true, '상세가 열려도 달력 유지');

  // ── C) 기록 수정 폼의 종료일(min=시작일) ──
  await tap(byText('수정하기'));
  const detailEnd = document.querySelector('[data-detail-end-date] input');
  assert.ok(detailEnd, '기록 수정 폼에 종료일 입력칸');
  assert.equal(detailEnd.type, 'date', '종료일은 date 입력');
  assert.equal(detailEnd.value, D3, '기존 종료일 표시');
  assert.equal(detailEnd.getAttribute('min'), D1, '종료일 min = 시작일');
  await act(async () => {setInput(detailEnd, D2);});
  await settle();
  await tap(byText('저장하기'));
  const edited = storedRecords().find(r => r.id === 'range1');
  assert.equal(edited.endDate, D2, '종료일 수정 저장');
  assert.equal(edited.date, D1);
  await tap(byLabel('뒤로가기'));
  assert.equal(document.querySelector('[data-detail-end-date]'), null, '상세 닫힘');

  // ── D) AI 초안 미리보기·수정 폼의 기간 라벨과 종료일 ──
  state.chatResponse = jsonRes({intent: 'single', summary: null, items: [], extracted: {date: D1, date_note: null, end_date: D3, category: '여성 건강', title: '생리', hospital: null, body: '1일부터 3일까지 생리했어', cost: null, planned: false}, missing: [], question: null, new_medications: []});
  await tap(byLabel('기록하기'));
  await sendMessage('1일부터 3일까지 생리했어');
  assert.equal(state.calls.chat.length, 1);
  assert.ok(text().includes(fullLabel), 'AI 초안 미리보기에 기간 라벨');
  await tap(byText('수정하기'));
  const draftEnd = document.querySelector('[data-draft-end-date] input');
  assert.ok(draftEnd, 'AI 초안 수정 폼에 종료일 입력칸');
  assert.equal(draftEnd.value, D3, 'AI가 뽑은 종료일 표시');
  assert.equal(draftEnd.getAttribute('min'), D1, '종료일 min = 시작일');
  await tap(confirmRecordBtn());
  const savedRange = storedRecords().find(r => r.date === D1 && r.endDate === D3 && r.title === '생리' && r.id !== 'range1');
  assert.ok(savedRange, '확정 저장된 기간 기록에 endDate 포함');
  await unmount();

  // ── E) Gemini 전체 장애 시 로컬 기간 파서 ──
  window.localStorage.clear();
  state.session = null; state.recordsRows = []; state.healthCardRow = null;
  deviceMode();
  window.history.replaceState({}, '', '/');
  state.chatReject = true;
  state.calls.chat = [];
  await mount();
  await tap(byLabel('기록하기'));
  await sendMessage('1일부터 3일까지 생리했어');
  const todayD = new Date();
  const ty = todayD.getFullYear(), tm = todayD.getMonth() + 1;
  assert.ok(text().includes(`${ty}년 ${tm}월 1일 ~ 3일`), 'Gemini 장애 시 로컬 기간 파서 초안 표시');
  assert.ok(text().includes('생리'), '분류·제목 추출');
  await tap(byText('수정하기'));
  const fallbackEnd = document.querySelector('[data-draft-end-date] input');
  assert.equal(fallbackEnd.value, `${ty}-${pad(tm)}-03`, '로컬 파서 종료일');
  assert.equal(((text().match(/여성 건강/) || []).length) > 0, true, '여성 건강 카테고리');
  await unmount();

  console.log('PASS: App UI — 달력 연속 막대(둥근/평평 끝), 선택일·상세 기간 라벨, 종료일 편집, AI 초안 기간 라벨·수정, Gemini 장애 시 로컬 기간 파서');

  // 정적 검증: 마이그레이션 SQL
  const sql = fs.readFileSync('docs/supabase-records-end-date.sql', 'utf8');
  assert.match(sql, /do \$\$/i, 'DO 블록으로 date 컬럼 타입 확인');
  assert.match(sql, /pg_catalog\.format_type\(a\.atttypid, a\.atttypmod\)/i, 'date 컬럼의 실제 타입을 읽는다');
  assert.match(sql, /add column if not exists end_date %s/i, '같은 타입으로 end_date 추가(if not exists)');
  assert.match(sql, /from information_schema\.columns/i, '확인용 select');
  assert.match(sql, /column_name in \('date', 'end_date'\)/);
  assert.match(sql, /notify pgrst, 'reload schema'/i);
  assert.doesNotMatch(sql, /drop |delete |update public\.records/i, '기존 행을 건드리지 않는다');
  assert.doesNotMatch(sql, /policy/i, '기존 RLS를 바꾸지 않는다');
  console.log('PASS: docs/supabase-records-end-date.sql — DO 블록(같은 타입), if not exists, 확인 select, 기존 행·RLS 무변경');
  console.log('ALL PASS: 기간 기록(end_date) 및 캘린더 연속 막대');
}
