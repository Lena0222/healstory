// 첫 방문 힌트·캘린더 CategoryFilter·채팅 첫 기록 힌트 닫기·상단바 빈 설정 아이콘 제거 UI 통합 테스트
// (jsdom + React + supabase 모킹)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');
const {JSDOM} = require('jsdom');

const root = process.cwd();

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

// ── supabase mock (동적 상태) ──
const state = {session: null, recordsRows: [], healthCardRow: null};
const supabaseMock = {
  auth: {
    getSession: async () => ({data: {session: state.session}}),
    getUser: async () => ({data: {user: state.session?.user || null}}),
    onAuthStateChange: () => ({data: {subscription: {unsubscribe() {}}}}),
    signOut: async () => ({error: null}),
    updateUser: async () => ({data: {user: state.session?.user || null}, error: null}),
  },
  rpc: async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function'}}),
  from(table) {
    if (table === 'profiles') {
      return {
        select() {
          const chain = {eq() {return chain;}, maybeSingle: async () => ({data: null, error: {code: '42P01', message: 'no table'}})};
          return chain;
        },
        upsert: async () => ({error: null}),
      };
    }
    if (table === 'health_cards') {
      return {
        select() {const chain = {eq() {return chain;}, maybeSingle: async () => ({data: state.healthCardRow, error: null})}; return chain;},
        upsert: async () => ({error: null}),
      };
    }
    if (table === 'records') {
      return {
        select() {const chain = {order: async () => ({data: state.recordsRows, error: null})}; return chain;},
        upsert: async () => ({error: null}),
        delete: () => ({eq: async () => ({error: null})}),
      };
    }
    throw new Error('unexpected table ' + table);
  },
};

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
const TopAppBar = loadFile(path.join(root, 'src/components/TopAppBar.tsx')).default;
const CategoryFilter = loadFile(path.join(root, 'src/components/CategoryFilter.tsx')).default;

// ── helpers ──
function text() {return document.body.textContent || '';}
function allButtons() {return [...document.querySelectorAll('button')];}
function byLabel(label) {return allButtons().find(b => b.getAttribute('aria-label') === label);}
function click(el) {assert.ok(el, '버튼을 찾을 수 없음'); el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));}
async function settle(ms = 30) {await act(async () => {await new Promise(r => setTimeout(r, ms));});}
async function tap(el) {await act(async () => {click(el);}); await settle();}
function byText(label) {return allButtons().find(b => (b.textContent || '').trim() === label);}
function fabHintEl() {return document.querySelector('[data-fab-hint-phase]');}
async function waitForFabPhase(expected, timeoutMs = 1800) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const el = fabHintEl();
    if ((el?.getAttribute('data-fab-hint-phase') || null) === expected) return el;
    await settle(50);
  }
  return fabHintEl();
}
function filterButtons() {
  return allButtons().filter(b => b.hasAttribute('aria-pressed') && /circle|check/.test(b.textContent || ''));
}
function filterBtn(label) {
  return filterButtons().find(b => (b.textContent || '').trim().endsWith(label));
}

let reactRoot;
async function mount(waitMs = 1750) {
  document.body.innerHTML = '<div id="root"></div>';
  reactRoot = createRoot(document.getElementById('root'));
  await act(async () => {reactRoot.render(React.createElement(App));});
  await settle(waitMs);
}
async function unmount() {
  await act(async () => {reactRoot.unmount();});
}
function reset() {
  window.localStorage.clear();
  state.session = null;
  state.recordsRows = [];
  state.healthCardRow = null;
}
function deviceMode() {
  window.localStorage.setItem('storage_mode', 'device');
  window.localStorage.setItem('healstory.first_run.done', '1');
}
function record(over = {}) {
  return {id: 'r1', date: '2026-12-01', dateNote: '', category: '일상·증상', title: '두통', hospital: '', body: '두통', original: '두통', cost: '', planned: false, photos: [], ...over};
}

(async () => {
  // ════════════════════════════════════════════════════════════
  // 0) 온보딩·저장 방식 선택 중에는 힌트 타이머가 시작되지 않고, 메인 진입 때부터 보여준다
  // ════════════════════════════════════════════════════════════
  reset();
  await mount();
  assert.match(text(), /건너뛰기/, '첫 실행 온보딩 화면');
  await settle(4000);
  assert.equal(window.localStorage.getItem('healstory.fab_hint.seen'), null, '온보딩 중에는 힌트 표시 기록 없음');
  assert.equal(fabHintEl(), null, '온보딩 중에는 힌트 없음');
  await tap(byText('건너뛰기'));
  assert.match(text(), /이 기기에 저장/, '저장 방식 선택 화면');
  await tap(allButtons().find(b => (b.textContent || '').includes('이 기기에 저장')));
  await tap(byText('선택 후 계속'));
  await settle(60);
  assert.equal(fabHintEl()?.getAttribute('data-fab-hint-phase'), 'shown', '메인 진입 시점부터 힌트 표시');
  assert.equal(window.localStorage.getItem('healstory.fab_hint.seen'), '1', '메인에 표시될 때 1회 기록');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 1) FAB 힌트 — 첫 접속에만 표시 → 3.2초 뒤 페이드아웃 → 렌더 제거 → 재방문 시 없음
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  await mount();
  assert.match(text(), /기억나는 내용을 남겨보세요/, '기록 0건 첫 접속에 FAB 힌트 표시');
  assert.ok(fabHintEl(), 'FAB 힌트 래퍼');
  assert.equal(fabHintEl().getAttribute('data-fab-hint-phase'), 'shown');
  assert.equal(fabHintEl().style.opacity, '1');
  assert.match(fabHintEl().style.transition, /opacity 0\.6s ease/, 'opacity 0.6s ease transition');
  assert.equal(window.localStorage.getItem('healstory.fab_hint.seen'), '1', '표시 시작 시 1회 기록');

  // 4) 상단 빈 설정 아이콘 제거 — 홈·건강카드·MY에는 없고 캘린더에만 tune
  assert.equal(byLabel('설정'), undefined, '홈 상단 설정 아이콘 없음');
  assert.equal(allButtons().some(b => /settings/.test(b.textContent || '')), false, '홈 상단 settings 글리프 없음');
  await tap(byLabel('건강카드'));
  assert.equal(byLabel('설정'), undefined, '건강카드 상단 설정 아이콘 없음');
  assert.equal(allButtons().some(b => /settings/.test(b.textContent || '')), false, '건강카드 상단 settings 글리프 없음');
  await tap(byLabel('프로필'));
  assert.equal(byLabel('설정'), undefined, 'MY 상단 설정 아이콘 없음');
  assert.equal(allButtons().some(b => /settings/.test(b.textContent || '')), false, 'MY 상단 settings 글리프 없음');

  // 2) 캘린더 — tune 버튼 + CategoryFilter 컴포넌트
  await tap(byLabel('캘린더'));
  const tune = byLabel('카테고리 필터');
  assert.ok(tune, '캘린더 상단 tune 필터 버튼');
  assert.match(tune.textContent || '', /tune/);
  let filters = filterButtons();
  assert.equal(filters.length, 3, '접힌 상태 1줄 3개 (전체·일상·증상·여성 건강)');
  assert.ok(filterBtn('전체') && filterBtn('일상·증상') && filterBtn('여성 건강'));
  assert.equal(filterBtn('전체').getAttribute('aria-pressed'), 'true');
  assert.equal(filterBtn('일상·증상').getAttribute('aria-pressed'), 'false');
  // Figma CategoryFilter 정체성: 48px 터치 래퍼 + 32px 외형, 8px 라운드(9999 알약 아님), 16px 라벨
  const shape = filterBtn('전체').firstElementChild;
  assert.equal(filterBtn('전체').style.height, '48px', 'CategoryFilter 터치 래퍼 48px');
  assert.equal(shape.style.height, '32px', 'CategoryFilter 외형 32px');
  assert.equal(shape.style.fontSize, '16px', 'CategoryFilter 라벨 16px');
  assert.match(shape.getAttribute('style') || '', /border-radius:\s*var\(--radius-sm\)/, 'radius sm(8px) 사용');
  assert.equal((filterBtn('전체').getAttribute('style') || '').includes('9999'), false, '알약(9999) 스타일 제거');
  assert.match(filterBtn('전체').textContent, /check/, '선택된 전체는 체크 아이콘');
  assert.match(filterBtn('일상·증상').textContent, /circle/, '미선택은 카테고리 색 점');

  // 카테고리 선택 → 선택 상태 변경
  await tap(filterBtn('일상·증상'));
  assert.equal(filterBtn('일상·증상').getAttribute('aria-pressed'), 'true');
  assert.equal(filterBtn('전체').getAttribute('aria-pressed'), 'false');
  await tap(filterBtn('전체'));
  assert.equal(filterBtn('전체').getAttribute('aria-pressed'), 'true');

  // tune 토글로 펼침/접힘
  await tap(tune);
  filters = filterButtons();
  assert.equal(filters.length, 5, '펼침 상태 5개 (치과·교정·검사·치료 포함)');
  assert.ok(filterBtn('치과·교정') && filterBtn('검사·치료'));
  await tap(filterBtn('치과·교정'));
  assert.equal(filterBtn('치과·교정').getAttribute('aria-pressed'), 'true');
  await tap(tune);
  assert.equal(filterButtons().length, 3, 'tune 다시 누르면 접힘');

  // 탭 전환 중에도 FAB 힌트는 같은 주기로 사라짐 (아직 표시 중)
  assert.equal(fabHintEl()?.getAttribute('data-fab-hint-phase'), 'shown');
  await tap(byLabel('홈'));
  assert.ok(fabHintEl(), '탭 전환해도 같은 힌트 유지');
  await tap(byLabel('캘린더'));

  // 약 3.2초 뒤 fading (opacity 0 + 0.6s ease), 잠시 뒤 렌더 제거
  const fading = await waitForFabPhase('fading', 4000);
  assert.equal(fading?.getAttribute('data-fab-hint-phase'), 'fading', '약 3.2초 뒤 fading');
  assert.equal(fading.style.opacity, '0', 'opacity 0으로 페이드');
  assert.match(fading.style.transition, /opacity 0\.6s ease/);
  const gone = await waitForFabPhase(null);
  assert.equal(gone, null, 'transition 종료 후 렌더에서 숨김');
  assert.doesNotMatch(text(), /기억나는 내용을 남겨보세요/);
  await tap(byLabel('홈'));
  await tap(byLabel('건강카드'));
  assert.doesNotMatch(text(), /기억나는 내용을 남겨보세요/, '탭을 오가도 다시 뜨지 않음');
  await unmount();

  // 재방문(로컬 키 유지) → 처음부터 뜨지 않음
  await mount();
  assert.equal(fabHintEl(), null, '재방문 시 FAB 힌트 없음');
  assert.doesNotMatch(text(), /기억나는 내용을 남겨보세요/);
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 2-2) 기존 유저(기록 있음) — FAB 힌트 없음, 채팅 '오늘의 첫 기록' 힌트 없음
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  window.localStorage.setItem('onrecord.entries.v1', JSON.stringify([record()]));
  await mount();
  assert.equal(fabHintEl(), null, '기록이 있으면 FAB 힌트 없음');
  await tap(byLabel('기록하기'));
  assert.match(text(), /진료 내용을 편하게 말해줘요/, '채팅 열림');
  assert.doesNotMatch(text(), /오늘의 첫 기록을 해보세요/, '기록이 있는 유저에게는 첫 기록 힌트 없음');
  assert.equal(byLabel('힌트 닫기'), undefined, '힌트 닫기 버튼 없음');
  await tap(byLabel('뒤로가기'));
  // 기록이 있던 사용자가 기록을 모두 삭제해도 첫 방문 힌트를 다시 띄우지 않는다
  await tap(byLabel('프로필'));
  const dm = allButtons().find(el => (el.textContent || '').includes('내 데이터 관리'));
  await tap(dm);
  const delAll = [...document.querySelectorAll('[role="button"]')].find(el => (el.textContent || '').includes('이 기기의 기록 모두 삭제'));
  await tap(delAll);
  await tap(byText('모두 삭제'));
  await settle(80);
  assert.equal(fabHintEl(), null, '기록을 모두 삭제해도 FAB 힌트를 다시 띄우지 않음');
  assert.equal(window.localStorage.getItem('healstory.fab_hint.seen'), null, '표시한 적 없으므로 키도 기록하지 않음');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 3) 채팅 첫 기록 힌트 — 기록 0건 유저에게만 + 닫기 버튼 → 즉시 닫힘 + 저장 → 재진입/재방문 시 없음
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  await mount();
  await tap(byLabel('기록하기'));
  assert.match(text(), /오늘의 첫 기록을 해보세요/, '기록 0건 유저에게 첫 기록 힌트');
  const dismiss = byLabel('힌트 닫기');
  assert.ok(dismiss, '힌트 닫기 버튼');
  assert.equal(dismiss.style.width, '48px', '닫기 버튼 터치 영역 48px');
  assert.equal(dismiss.style.height, '48px', '닫기 버튼 터치 영역 48px');
  await tap(dismiss);
  assert.doesNotMatch(text(), /오늘의 첫 기록을 해보세요/, '닫기 누르면 즉시 닫힘');
  assert.equal(window.localStorage.getItem('healstory.chat_hint.dismissed'), '1', '닫힘 상태 저장');
  await tap(byLabel('뒤로가기'));
  await tap(byLabel('기록하기'));
  assert.doesNotMatch(text(), /오늘의 첫 기록을 해보세요/, '채팅 다시 열어도 닫힘 유지');
  await unmount();
  await mount();
  await tap(byLabel('기록하기'));
  assert.doesNotMatch(text(), /오늘의 첫 기록을 해보세요/, '재방문(새로고침)에도 닫힘 유지');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 3-2) healthcard 모드 힌트는 기존대로 (닫기 버튼 없이 유지)
  // ════════════════════════════════════════════════════════════
  reset();
  window.localStorage.setItem('healstory.first_run.done', '1');
  state.session = {access_token: 't', user: {
    id: 'user-1', email: 'u@example.com', created_at: '2026-01-01T00:00:00.000Z',
    app_metadata: {provider: 'email'}, identities: [{provider: 'email'}],
    user_metadata: {nickname: '지현', username: 'jihyun_01', terms_agreed_at: '2026-01-01T00:00:00.000Z'},
  }};
  state.healthCardRow = null;
  await mount();
  await tap(byLabel('기록하기'));
  assert.match(text(), /복용 중인 약, 알레르기, 진단·부작용/, 'healthcard 모드 힌트 유지');
  assert.equal(byLabel('힌트 닫기'), undefined, 'healthcard 힌트에는 닫기 버튼 없음');
  assert.doesNotMatch(text(), /오늘의 첫 기록을 해보세요/);
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 4-2) 컴포넌트 호환성 — 기본 TopAppBar(Root)는 기존대로 settings 유지, hideAction이면 없음
  // ════════════════════════════════════════════════════════════
  document.body.innerHTML = '<div id="t1"></div><div id="t2"></div>';
  const r1 = createRoot(document.getElementById('t1'));
  await act(async () => {r1.render(React.createElement(TopAppBar, {type: 'Root', title: 'Healstory'}));});
  const t1 = document.getElementById('t1');
  assert.ok([...t1.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === '설정'), '기본 Root TopAppBar는 settings 유지');
  await act(async () => {r1.unmount();});

  const r2 = createRoot(document.getElementById('t2'));
  await act(async () => {r2.render(React.createElement(TopAppBar, {type: 'Root', title: 'Healstory', hideAction: true}));});
  const t2 = document.getElementById('t2');
  assert.equal(t2.querySelectorAll('button').length, 0, 'hideAction이면 우측 액션 버튼 미렌더');
  await act(async () => {r2.unmount();});

  document.body.innerHTML = '<div id="cf"></div>';
  const rc = createRoot(document.getElementById('cf'));
  await act(async () => {rc.render(React.createElement(CategoryFilter, {state: 'Selected', label: '전체', categoryColor: 'var(--color-on-surface-variant)'}));});
  const cfBtn = document.querySelector('#cf button');
  assert.equal(cfBtn.style.height, '48px');
  assert.equal(cfBtn.firstElementChild.style.height, '32px');
  assert.equal(cfBtn.firstElementChild.style.fontSize, '16px');
  assert.equal(cfBtn.getAttribute('aria-pressed'), 'true');
  await act(async () => {rc.unmount();});

  console.log('PASS: uiHintsUi — FAB 첫 접속 힌트 페이드아웃, 캘린더 CategoryFilter(tune 토글), 채팅 첫 기록 힌트 닫기, 상단 빈 설정 아이콘 제거');
})().catch(e => {console.error(e); process.exit(1);});
