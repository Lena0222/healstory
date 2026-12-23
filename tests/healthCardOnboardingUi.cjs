// Health card onboarding UI integration test (jsdom + React) — 로그인·빈 카드 상태에서
// 1차 유도 질문(프리뷰 아님) → 2차 병합 프리뷰(가족력·태그) → 저장(upsert+백업) 흐름을 검증한다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');
const {JSDOM} = require('jsdom');

const root = process.cwd();

// ── jsdom globals ──
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'https://localhost/',
  pretendToBeVisual: true,
});
const {window} = dom;
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (key in window) {
    try {Object.defineProperty(global, key, {value: window[key], configurable: true, writable: true});} catch {}
  }
}
window.HTMLElement.prototype.scrollIntoView = function () {};
global.IS_REACT_ACT_ENVIRONMENT = true;

// ── Supabase mock ──
const USER = {id: 'test-user-id', email: 'test@example.com', created_at: '2026-01-01T00:00:00.000Z'};
const supabaseState = {upserts: [], selects: []};
const supabaseMock = {
  auth: {
    getSession: async () => ({data: {session: {user: USER}}}),
    getUser: async () => ({data: {user: USER}}),
    onAuthStateChange: () => ({data: {subscription: {unsubscribe() {}}}}),
    signOut: async () => ({}),
  },
  rpc: async () => ({error: null}),
  from(table) {
    if (table === 'health_cards') {
      return {
        select(cols) {
          supabaseState.selects.push(cols);
          const chain = {eq() {return chain;}, maybeSingle: async () => ({data: null, error: null})};
          return chain;
        },
        upsert(payload, opts) {
          supabaseState.upserts.push({table, payload, opts});
          return Promise.resolve({error: null});
        },
      };
    }
    if (table === 'records') {
      return {
        select() {const chain = {order: async () => ({data: [], error: null})}; return chain;},
        upsert: async () => ({error: null}),
        delete: () => ({eq: async () => ({error: null})}),
      };
    }
    throw new Error('unexpected table ' + table);
  },
};

// ── module loader (src/*.ts(x) via babel) ──
const modCache = new Map();
function loadFile(filename) {
  filename = fs.realpathSync(filename);
  if (modCache.has(filename)) return modCache.get(filename).exports;
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  modCache.set(filename, mod);
  let source = fs.readFileSync(filename, 'utf8');
  if (filename.startsWith(path.join(root, 'src')) || filename.startsWith(path.join(root, 'api'))) {
    source = babel.transformSync(source, {
      filename,
      babelrc: false,
      configFile: false,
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
      const resolved = ['', '.tsx', '.ts', '.js', '/index.tsx', '/index.ts', '/index.js']
        .map(ext => base + ext)
        .find(f => fs.existsSync(f) && fs.statSync(f).isFile());
      if (!resolved) throw new Error('Cannot resolve ' + name + ' from ' + filename);
      return loadFile(resolved);
    }
    return require(name);
  };
  mod._compile(source, filename);
  return mod.exports;
}

// exact follow-up question from the API module
const api = loadFile(path.join(root, 'api/health-card.js'));
const FOLLOWUP = api.HEALTH_CARD_FOLLOWUP_QUESTION;

// ── fetch mock ──
const fetchCalls = [];
function jsonResponse(payload) {
  return {ok: true, status: 200, json: async () => payload};
}
global.fetch = async (url, init) => {
  const body = init && init.body ? JSON.parse(init.body) : null;
  fetchCalls.push({url: String(url), body});
  if (String(url).includes('/api/health-card')) {
    const userMsgs = (body.messages || []).filter(m => m.role === 'user');
    if (userMsgs.length <= 1) {
      const partial = {medications: ['고혈압약'], allergies: ['[급성] 새우'], conditions: [], familyHistory: []};
      return jsonResponse({done: false, question: FOLLOWUP, ...partial, partial});
    }
    return jsonResponse({
      done: true,
      question: null,
      medications: ['고혈압약'],
      allergies: ['[급성] 새우', '[지연성] 유제품'],
      conditions: [],
      familyHistory: ['부 - 고혈압'],
    });
  }
  throw new Error('unexpected fetch ' + url);
};

// ── render App ──
const React = require('react');
const {createRoot} = require('react-dom/client');
const {act} = React;

function text() {return document.body.textContent || '';}
function buttons(label) {
  return [...document.querySelectorAll('button')].filter(b => (b.textContent || '').trim() === label || b.getAttribute('aria-label') === label);
}
function setTextarea(ta, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  setter.call(ta, value);
  ta.dispatchEvent(new window.Event('input', {bubbles: true}));
}
async function settle(ms = 30) {
  await act(async () => {await new Promise(r => setTimeout(r, ms));});
}

(async () => {
  const App = loadFile(path.join(root, 'src/App.tsx')).default;
  const rootEl = document.getElementById('root');
  const reactRoot = createRoot(rootEl);
  await act(async () => {reactRoot.render(React.createElement(App));});
  await settle(1700); // splash + initial cloud fetch

  assert.match(text(), /오늘의 기록|Healstory/, '홈 화면이 렌더되어야 함');
  assert.equal(supabaseState.selects.some(c => /family_history/.test(c)), true, '로그인 모드 건강카드 조회는 family_history 포함 컬럼으로 시도');

  // 1) 기록하기 FAB → 건강카드 온보딩 모드
  const fab = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === '기록하기');
  await act(async () => {fab.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));});
  await settle();
  assert.match(text(), /기본 건강카드를 먼저 만들어요/, '건강카드 온보딩 인사말');
  assert.match(text(), /복용 중인 약, 알레르기, 기록한 증상·부작용 중/, '1차 진입 안내 문구');

  // 2) 1차 답변 전송
  let ta = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
  assert.ok(ta, '입력창 존재');
  await act(async () => {setTextarea(ta, '고혈압약 먹고 있고 새우 알레르기 있는데 급성이에요');});
  const send = () => [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === '전송');
  await act(async () => {send().dispatchEvent(new window.MouseEvent('click', {bubbles: true}));});
  await settle(80);

  assert.equal(fetchCalls.length, 1, '1차 답변에서 API 1회 호출');
  assert.equal(fetchCalls[0].url, '/api/health-card');
  assert.equal(fetchCalls[0].body.messages.length, 1);
  assert.equal(fetchCalls[0].body.previous, undefined);
  assert.match(text(), /좋아요, 기록해 둘게요! 혹시 이런 내용도 같이 등록해 두실래요\?/, '1차 답변 뒤 유도 질문 표시');
  assert.match(text(), /알레르기 세부/);
  assert.match(text(), /가족력\(집안 내력\)/);
  assert.doesNotMatch(text(), /이걸 기본 건강카드로 등록할게요/, '1차 답변만으로는 프리뷰로 넘어가지 않음');
  assert.match(text(), /고혈압약 먹고 있고 새우 알레르기 있는데 급성이에요/, '사용자 메시지가 대화에 남음');

  // 3) 2차 답변 전송 → 합쳐진 최종 미리보기
  ta = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
  await act(async () => {setTextarea(ta, '엄마가 당뇨 있고 유제품은 몇 시간 뒤에 배가 아파요');});
  await act(async () => {send().dispatchEvent(new window.MouseEvent('click', {bubbles: true}));});
  await settle(80);

  assert.equal(fetchCalls.length, 2, '2차 답변에서 API 2회째 호출');
  assert.equal(fetchCalls[1].body.messages.length, 3, '대화(user-assistant-user) 전체 전달');
  assert.deepEqual(fetchCalls[1].body.messages.map(m => m.role), ['user', 'assistant', 'user']);
  assert.deepEqual(fetchCalls[1].body.previous, {medications: ['고혈압약'], allergies: ['[급성] 새우'], conditions: [], familyHistory: []}, '1차 추출분을 previous로 전달');
  assert.match(text(), /이걸 기본 건강카드로 등록할게요!/, '2차 답변 뒤 프리뷰 표시');
  assert.match(text(), /가족력/, '미리보기에 가족력 행');
  assert.match(text(), /\[급성\] 새우, \[지연성\] 유제품/);
  assert.match(text(), /부 - 고혈압/);

  // 4) 저장 확정
  const confirm = [...document.querySelectorAll('button')].filter(b => (b.textContent || '').trim() === '기록하기' && !b.getAttribute('aria-label')).pop();
  assert.ok(confirm, '미리보기 저장 버튼');
  await act(async () => {confirm.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));});
  await settle(80);

  assert.equal(supabaseState.upserts.length, 1, '건강카드 upsert 1회');
  const payload = supabaseState.upserts[0].payload;
  assert.equal(payload.user_id, USER.id);
  assert.deepEqual(payload.medications, ['고혈압약']);
  assert.deepEqual(payload.allergies, ['[급성] 새우', '[지연성] 유제품']);
  assert.deepEqual(payload.conditions, []);
  assert.deepEqual(payload.family_history, ['부 - 고혈압']);
  assert.equal(supabaseState.upserts[0].opts.onConflict, 'user_id');
  assert.match(text(), /기본 건강카드를 등록했어요!/, '저장 토스트');
  assert.equal(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), null, '저장 후 채팅 닫힘');
  assert.deepEqual(JSON.parse(window.localStorage.getItem('healstory.health_card.family_history.test-user-id')), ['부 - 고혈압'], '가족력 localStorage 백업(사용자별 키)');

  await act(async () => {reactRoot.unmount();});
  console.log('PASS: 건강카드 온보딩 UI — 1차 유도 질문(프리뷰 아님) → 2차 병합 프리뷰(가족력·태그) → 저장(upsert+백업)');
  process.exit(0);
})().catch(e => {console.error(e); process.exit(1);});
