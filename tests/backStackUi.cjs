// 뒤로가기(Android 하드웨어 back·브라우저 뒤로) 히스토리 스택 UI 통합 테스트 (jsdom + React)
// - history.pushState sentinel + popstate로 한 번에 레이어 하나만 닫힘
// - 바텀시트/모달 겹침(카테고리 시트 → 추가 모달), 상세 → 수정, 오버레이(채팅·고객센터 단계), 탭 → home
// - 인증 흐름(로그인 → 온보딩 마지막 장 → 이전 슬라이드), 메인 진입 후 history 상태 정리
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');
const {JSDOM} = require('jsdom');

const root = process.cwd();
const uiCloud = require('./uiCloudMock.cjs');

// ── jsdom globals ──
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'https://localhost/', pretendToBeVisual: true,
});
const {window} = dom;
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (key in window) {
    try {Object.defineProperty(global, key, {value: window[key], configurable: true, writable: true});} catch {}
  }
}
window.HTMLElement.prototype.scrollIntoView = function () {};
global.IS_REACT_ACT_ENVIRONMENT = true;

// ── supabase mock (기기 모드라 실제 호출은 없지만 초기화용) ──
const state = {session: null, recordsRows: [], healthCardRow: null};
const supabaseMock = {
  auth: {
    getSession: async () => ({data: {session: state.session}}),
    getUser: async () => ({data: {user: state.session?.user || null}}),
    onAuthStateChange: () => ({data: {subscription: {unsubscribe() {}}}}),
    signOut: async () => ({error: null}),
  },
  rpc: async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function'}}),
  from(table) {
    if (table === 'profiles') {
      return {
        select() {const chain = {eq() {return chain;}, maybeSingle: async () => ({data: null, error: {code: '42P01', message: 'no table'}})}; return chain;},
        upsert: async () => ({error: null}),
      };
    }
    if (table === 'health_cards') {
      return uiCloud.makeCloudHealthCardsTable(state);
    }
    if (table === 'records') {
      return uiCloud.makeCloudRecordsTable(state);
    }
    throw new Error('unexpected table ' + table);
  },
};
global.fetch = async (url) => {throw new Error('unexpected fetch ' + url);};

// ── module loader ──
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
      const resolved = ['', '.tsx', '.ts', '.js', '/index.tsx', '/index.ts', '/index.js']
        .map(ext => base + ext)
        .find(f => fs.existsSync(f) && fs.statSync(f).isFile());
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
const App = loadFile(path.join(root, 'src/App.tsx')).default;

// ── helpers ──
const REC_KEY = 'onrecord.entries.v1';
function text() {return document.body.textContent || '';}
function allButtons() {return [...document.querySelectorAll('button')];}
function byLabel(label) {return allButtons().find(b => b.getAttribute('aria-label') === label);}
function byContains(label) {return allButtons().find(b => (b.textContent || '').includes(label));}
function byExact(label) {return allButtons().find(b => (b.textContent || '').trim() === label);}
function click(el) {assert.ok(el, '요소를 찾을 수 없음'); el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));}
async function settle(ms = 30) {await act(async () => {await new Promise(r => setTimeout(r, ms));});}
async function tap(el) {await act(async () => {click(el);}); await settle();}
function tabSelected(label) {
  const tab = document.querySelector(`[role="tab"][aria-label="${label}"]`);
  return tab ? tab.getAttribute('aria-selected') : null;
}
function hasSentinel() {const s = window.history.state; return !!(s && s.__healstoryBack);}
function todayStr() {const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;}
function record(over = {}) {
  return {id: 'r1', date: todayStr(), dateNote: '', category: '일상·증상', title: '두통 기록', hospital: '온유내과', body: '머리가 아팠어요', original: '두통', cost: '', planned: false, photos: [], ...over};
}

let reactRoot;
async function mount(waitMs = 1750) {
  document.body.innerHTML = '<div id="root"></div>';
  reactRoot = createRoot(document.getElementById('root'));
  await act(async () => {reactRoot.render(React.createElement(App));});
  await settle(waitMs);
}
async function unmount() {await act(async () => {reactRoot.unmount();});}
function reset() {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  state.session = null;
  state.recordsRows = [];
  state.healthCardRow = null;
}
function deviceMode() {
  window.localStorage.setItem('storage_mode', 'device');
  window.localStorage.setItem('healstory.first_run.done', '1');
  window.localStorage.setItem('healstory.fab_hint.seen', '1');
  window.localStorage.setItem('healstory.chat_hint.dismissed', '1');
}
// AI 채팅은 로그인 후에만 쓸 수 있다 — 기본 건강카드가 있는 로그인 사용자로 연다.
function loginSession() {
  uiCloud.loginSession(state);
  state.healthCardRow = {medications: ['루틴약'], allergies: [], conditions: [], family_history: [], past_medications: [], supplements: [], vaccinations: [], specialty_cards: {}};
  window.localStorage.setItem('healstory.first_run.done', '1');
  window.localStorage.setItem('healstory.fab_hint.seen', '1');
  window.localStorage.setItem('healstory.chat_hint.dismissed', '1');
}
// 하드웨어/브라우저 뒤로가기: history.back() → popstate. jsdom 히스토리 이동은 비동기라 잠시 기다린다.
async function back() {
  await act(async () => {
    window.history.back();
    await new Promise(r => setTimeout(r, 30));
  });
  await settle(30);
}

(async () => {
  // ════════════════════════════════════════════════════════════
  // 1) 탭 → 바텀시트 → 추가 모달(겹침): 뒤로가기 한 번에 한 레이어씩
  // ════════════════════════════════════════════════════════════
  reset();
  loginSession();
  uiCloud.seedCloudRecords(state, [record()]);
  await mount();
  assert.equal(tabSelected('홈'), 'true', '메인 홈 진입');
  assert.equal(hasSentinel(), false, '메인 홈(레벨 0)에서는 sentinel 없음');

  await tap(byLabel('캘린더'));
  assert.ok(byLabel('카테고리 관리'), '캘린더 탭 진입');
  assert.equal(hasSentinel(), true, '탭 전환 시 history sentinel 생성');

  await tap(byLabel('카테고리 관리'));
  assert.ok(document.querySelector('[data-cat-sheet]'), '카테고리 관리 바텀시트 열림');
  await tap(byContains('카테고리 추가'));
  assert.match(text(), /표시 색상/, '카테고리 추가 모달 열림');

  // 뒤로가기 1 → 추가 모달만 닫히고 시트 유지
  await back();
  assert.doesNotMatch(text(), /표시 색상/, '뒤로가기 1 → 카테고리 추가 모달 닫힘');
  assert.ok(document.querySelector('[data-cat-sheet]'), '뒤로가기 1 → 카테고리 시트 유지');

  // 뒤로가기 2 → 시트 닫힘, 캘린더 탭 유지
  await back();
  assert.equal(document.querySelector('[data-cat-sheet]'), null, '뒤로가기 2 → 카테고리 시트 닫힘');
  assert.equal(tabSelected('캘린더'), 'true', '뒤로가기 2 → 캘린더 탭 유지');

  // 뒤로가기 3 → 홈 탭, sentinel 소거
  await back();
  assert.equal(tabSelected('홈'), 'true', '뒤로가기 3 → 홈 탭');
  assert.equal(hasSentinel(), false, '홈 복귀 후 sentinel 없음(다음 뒤로가기는 브라우저 기본 동작)');

  // ════════════════════════════════════════════════════════════
  // 2) 오버레이(채팅) 와 상세 → 수정 2중 레이어
  // ════════════════════════════════════════════════════════════
  await tap(byLabel('기록하기'));
  assert.match(text(), /진료 내용을 편하게 말해줘요/, '채팅 오버레이 열림');
  await back();
  assert.doesNotMatch(text(), /진료 내용을 편하게 말해줘요/, '뒤로가기 → 채팅 오버레이 닫힘');
  assert.equal(tabSelected('홈'), 'true', '채팅 닫힘 후 홈 유지');

  const recCard = [...document.querySelectorAll('[role="button"]')].find(el => (el.textContent || '').includes('두통 기록'));
  assert.ok(recCard, '홈 오늘의 기록 카드');
  await tap(recCard);
  assert.match(text(), /기록 상세/, '기록 상세 오버레이 열림');
  await tap(byLabel('기록 메뉴'));
  await tap([...document.querySelectorAll('[role="menuitem"]')].find(b => (b.textContent || '').includes('수정하기')));
  assert.match(text(), /기록 수정/, '기록 수정 모드 진입');

  await back();
  assert.match(text(), /기록 상세/, '뒤로가기 1 → 기록 상세(보기) 복귀');
  assert.doesNotMatch(text(), /기록 수정/, '뒤로가기 1 → 수정 화면 닫힘');
  await back();
  assert.doesNotMatch(text(), /기록 상세/, '뒤로가기 2 → 기록 상세 닫힘');
  assert.equal(tabSelected('홈'), 'true', '상세 닫힘 후 홈 유지');
  assert.equal(hasSentinel(), false, '모든 레이어 닫힌 뒤 sentinel 없음');

  // ════════════════════════════════════════════════════════════
  // 3) 프로필 탭 → 고객센터(오버레이) → 문의 작성(내부 단계) → 뒤로가기 순차 복귀
  // ════════════════════════════════════════════════════════════
  await tap(byLabel('프로필'));
  await tap(byContains('고객센터'));
  assert.match(text(), /운영자 문의 이메일/, '고객센터 메인 열림');
  await tap(byExact('문의 작성'));
  assert.match(text(), /답변 받을 이메일/, '문의 작성(폼) 단계 열림');

  await back();
  assert.match(text(), /운영자 문의 이메일/, '뒤로가기 1 → 고객센터 메인으로');
  await back();
  assert.doesNotMatch(text(), /운영자 문의 이메일/, '뒤로가기 2 → 고객센터 닫힘');
  assert.equal(tabSelected('프로필'), 'true', '고객센터 닫힘 후 프로필 탭 유지');
  await back();
  assert.equal(tabSelected('홈'), 'true', '뒤로가기 3 → 홈 탭');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 4) UI 닫기 버튼으로 레이어를 닫아도 히스토리가 어긋나지 않는다
  //    탭 → 캘린더 → (UI로) 시트 열고 닫기 → 뒤로가기 1번이면 홈
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  await mount();
  await tap(byLabel('캘린더'));
  await tap(byLabel('카테고리 관리'));
  assert.ok(document.querySelector('[data-cat-sheet]'));
  await tap(byLabel('카테고리 닫기'));
  assert.equal(document.querySelector('[data-cat-sheet]'), null, 'UI 닫기 버튼으로 시트 닫힘');
  await settle(60);
  await back();
  assert.equal(tabSelected('홈'), 'true', 'UI로 시트를 닫은 뒤에도 뒤로가기 한 번이면 홈 (유령 엔트리 없음)');
  assert.equal(hasSentinel(), false, '홈에서 sentinel 없음');

  // ════════════════════════════════════════════════════════════
  // 5) 인증 흐름: 온보딩 슬라이드 ← 로그인(온보딩에서 진입) ← 온보딩 마지막 장
  // ════════════════════════════════════════════════════════════
  reset();
  await mount();
  assert.match(text(), /진료실 앞에서/, '온보딩 첫 슬라이드');
  assert.equal(hasSentinel(), false, '온보딩 첫 장(레벨 0)에서는 sentinel 없음');
  await tap(document.querySelector('[data-onboarding-next]'));
  await tap(document.querySelector('[data-onboarding-next]'));
  assert.ok(document.querySelector('[data-onboarding-device]'), '온보딩 마지막 장 도착');
  await tap(document.querySelector('[data-onboarding-account]'));
  assert.match(text(), /이메일 로그인/, '계정으로 저장하기 → 로그인 화면');

  await back();
  assert.ok(document.querySelector('[data-onboarding-device]'), '뒤로가기 1 → 온보딩 마지막 장');
  await back();
  assert.match(text(), /한 줄만 말하면/, '뒤로가기 2 → 온보딩 두 번째 슬라이드');
  await back();
  assert.match(text(), /진료실 앞에서/, '뒤로가기 3 → 온보딩 첫 슬라이드');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 6) 온보딩 → '이 기기에 저장하고 시작하기' → 메인 홈(히스토리 상태 정리)
  // ════════════════════════════════════════════════════════════
  reset();
  await mount();
  await tap(document.querySelector('[data-onboarding-next]'));
  await tap(document.querySelector('[data-onboarding-next]'));
  await tap(document.querySelector('[data-onboarding-device]'));
  await settle(60);
  assert.equal(tabSelected('홈'), 'true', '기기 저장 시작 → 메인 홈');
  assert.equal(hasSentinel(), false, '메인 홈 진입 후 sentinel 없음');

  console.log('PASS: backStackUi — 뒤로가기(back/popstate) 1회 1레이어: 카테고리 시트→추가 모달, 채팅, 상세→수정, 고객센터 단계, 탭→홈, 온보딩·로그인 흐름, UI 닫기 후 히스토리 동기화');
})().catch(e => {console.error(e); process.exit(1);});
