// 캘린더 카테고리 관리 바텀시트 UI 통합 테스트
// - 안내 문구, 삭제 버튼·최소 1개 방어·선택 카테고리 삭제 시 '전체' 복귀·스낵바
// - 포인터/터치 드래그(핸들 즉시 드래그, 250ms 롱프레스) 순서 이동·드래그 강조·touchAction none
// - localStorage('healstory.categories') 저장·복원, 캘린더 상단 CategoryFilter 순서 즉시 반영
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
const CAT_KEY = 'healstory.categories';
const DEFAULT_ORDER = ['일상·증상', '여성 건강', '치과·교정', '검사·치료'];
function text() {return document.body.textContent || '';}
function allButtons() {return [...document.querySelectorAll('button')];}
function byLabel(label) {return allButtons().find(b => b.getAttribute('aria-label') === label);}
function byText(label) {return allButtons().find(b => (b.textContent || '').trim() === label);}
function click(el) {assert.ok(el, '요소를 찾을 수 없음'); el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));}
async function settle(ms = 30) {await act(async () => {await new Promise(r => setTimeout(r, ms));});}
async function tap(el) {await act(async () => {click(el);}); await settle();}
function rows() {return [...document.querySelectorAll('[data-cat-row]')];}
function rowNames() {return rows().map(r => r.getAttribute('data-cat-row'));}
function storedCats() {try {return JSON.parse(window.localStorage.getItem(CAT_KEY) || 'null');} catch {return null;}}
function filterButtons() {return [...document.querySelectorAll('button[aria-pressed]')];}
function filterOrder() {
  return filterButtons().map(b => (b.textContent || '').replace(/check|circle/g, '').trim());
}
function filterBtn(label) {return filterButtons().find(b => (b.textContent || '').replace(/check|circle/g, '').trim() === label);}

// 포인터 이벤트 — jsdom에 PointerEvent 생성자가 없으면 MouseEvent에 pointerId/pointerType을 붙여 보낸다.
function pointer(type, el, {clientY = 0, pointerId = 1, pointerType = 'touch'} = {}) {
  assert.ok(el, '포인터 대상 요소를 찾을 수 없음');
  const ev = new window.MouseEvent(type, {bubbles: true, cancelable: true, clientY, button: 0});
  Object.defineProperty(ev, 'pointerId', {value: pointerId, configurable: true});
  Object.defineProperty(ev, 'pointerType', {value: pointerType, configurable: true});
  Object.defineProperty(ev, 'isPrimary', {value: true, configurable: true});
  el.dispatchEvent(ev);
}
// jsdom은 레이아웃이 없으므로 행 높이 56px의 세로 목록으로 getBoundingClientRect를 흉내 낸다(현재 순서 기준).
const ROW_TOP = 100;
function mockRowRects() {
  for (const el of rows()) {
    el.getBoundingClientRect = () => {
      const idx = Math.max(0, rows().indexOf(el));
      const top = ROW_TOP + idx * 56;
      return {top, bottom: top + 56, height: 56, width: 358, left: 16, right: 374, x: 16, y: top, toJSON() {return {};}};
    };
  }
}

let reactRoot;
async function mount(waitMs = 1750) {
  document.body.innerHTML = '<div id="root"></div>';
  reactRoot = createRoot(document.getElementById('root'));
  await act(async () => {reactRoot.render(React.createElement(App));});
  await settle(waitMs);
}
async function unmount() {await act(async () => {reactRoot.unmount();});}
function deviceMode() {
  window.localStorage.setItem('storage_mode', 'device');
  window.localStorage.setItem('healstory.first_run.done', '1');
}
async function openCalendar() {
  await tap(byLabel('캘린더'));
  assert.ok(byLabel('카테고리 관리'), '캘린더 상단 카테고리 관리(tune) 버튼');
}
async function openSheet() {
  await tap(byLabel('카테고리 관리'));
  const catSheet = document.querySelector('[data-cat-sheet]');
  assert.ok(catSheet, '카테고리 관리 바텀시트 열림');
  assert.equal(catSheet.style.position, 'relative', '카테고리 시트는 flex 아이템(relative)');
  assert.equal(catSheet.style.maxWidth, 'var(--app-max-w)', '카테고리 시트도 앱 셸 최대 폭 토큰(--app-max-w)을 따른다');
  assert.equal(catSheet.style.boxSizing, 'border-box');
  assert.doesNotMatch(catSheet.getAttribute('style') || '', /translateX/, 'left 50% translateX 오프셋 없음');
  const catLayer = catSheet.parentElement;
  assert.equal(catLayer.style.display, 'flex', '카테고리 시트 중앙 정렬 레이어');
  assert.equal(catLayer.style.justifyContent, 'center');
  assert.equal(catLayer.style.alignItems, 'flex-end');
  mockRowRects();
}
async function closeSheet() {
  const closeBtn = byLabel('카테고리 닫기') || byText('close');
  await tap(closeBtn);
  assert.equal(document.querySelector('[data-cat-sheet]'), null, '카테고리 시트 닫힘');
}

(async () => {
  // ════════════════════════════════════════════════════════════
  // 1) 문구·삭제 버튼·선택 카테고리 삭제 시 '전체' 복귀·스낵바·필터 반영·저장
  // ════════════════════════════════════════════════════════════
  window.localStorage.clear();
  deviceMode();
  await mount();
  await openCalendar();
  assert.deepEqual(filterOrder(), ['전체', ...DEFAULT_ORDER], '기본 카테고리 필터 순서');
  await tap(filterBtn('치과·교정'));
  assert.equal(filterBtn('치과·교정').getAttribute('aria-pressed'), 'true');
  await openSheet();

  assert.match(text(), /카테고리를 추가하고 순서를 바꿀 수 있어요/, '새 안내 문구 표시');
  assert.doesNotMatch(text(), /본인의 순서를 관리해요/, '예전 안내 문구 없음');
  assert.equal(storedCats().map(c => c.name).join(','), DEFAULT_ORDER.join(','), '초기 목록이 localStorage에 저장됨');
  assert.equal(rows().length, 4, '카테고리 4개 행');
  for (const name of DEFAULT_ORDER) {
    const del = byLabel(`${name} 삭제`);
    assert.ok(del, `${name} 삭제 버튼(aria-label="${name} 삭제")`);
    assert.equal(del.getAttribute('data-cat-delete'), name);
    assert.match(del.textContent || '', /delete_outline/, '삭제 아이콘');
  }
  assert.equal(rows()[0].getAttribute('draggable'), null, 'HTML5 draggable 속성 제거(포인터 이벤트로 대체)');

  // 선택된 calCat(치과·교정)을 삭제 → '전체'로 리셋 + 스낵바
  await tap(byLabel('치과·교정 삭제'));
  assert.match(text(), /"치과·교정" 카테고리를 삭제했어요\./, '삭제 스낵바');
  assert.deepEqual(rowNames(), ['일상·증상', '여성 건강', '검사·치료'], '시트에서 즉시 제거');
  assert.equal(storedCats().some(c => c.name === '치과·교정'), false, 'localStorage에서도 제거');
  assert.deepEqual(filterOrder(), ['전체', '일상·증상', '여성 건강', '검사·치료'], '캘린더 필터에서도 즉시 제거');
  assert.equal(filterBtn('전체').getAttribute('aria-pressed'), 'true', '선택돼 있던 카테고리가 삭제되면 전체로 리셋');
  assert.equal(filterBtn('치과·교정'), undefined, '삭제된 카테고리 필터 없음');

  // ════════════════════════════════════════════════════════════
  // 2) 핸들 즉시 드래그(포인터 이벤트)로 순서 이동 → 강조 스타일 → 캘린더 필터 순서 즉시 반영 → 저장
  // ════════════════════════════════════════════════════════════
  const handle0 = document.querySelector('[data-drag-handle="일상·증상"]');
  assert.ok(handle0, '일상·증상 드래그 핸들');
  assert.equal(rows()[0].getAttribute('data-dragging'), 'false');
  await act(async () => {pointer('pointerdown', handle0, {clientY: ROW_TOP + 10, pointerId: 11, pointerType: 'touch'});});
  await settle(20);
  // 핸들은 즉시 드래그 — 시각 강조·touchAction none
  assert.equal(rows()[0].getAttribute('data-dragging'), 'true', '핸들 pointerdown 즉시 드래그 시작');
  const dragRow0 = rows()[0];
  assert.match(dragRow0.getAttribute('style') || '', /box-shadow:\s*0 6px 18px/, '드래그 중 그림자 강조');
  assert.match(dragRow0.getAttribute('style') || '', /transform:\s*scale\(1\.02\)/, '드래그 중 살짝 떠오르는 효과');
  assert.match(dragRow0.getAttribute('style') || '', /background-color:\s*var\(--color-primary-container\)/, '드래그 중 배경색 강조');
  assert.match(dragRow0.getAttribute('style') || '', /touch-action:\s*none/, '드래그 중 touchAction none');

  // 아래로 한 칸(행1 중심 184 넘기기) → 두 칸(행2 중심 240 넘기기)
  await act(async () => {pointer('pointermove', rows()[0], {clientY: ROW_TOP + 56 + 28 + 10, pointerId: 11});});
  await settle(10);
  assert.deepEqual(rowNames(), ['여성 건강', '일상·증상', '검사·치료'], '한 칸 아래로 이동');
  assert.equal(document.querySelector('[data-cat-row="일상·증상"]').getAttribute('data-dragging'), 'true', '드래그 항목 강조 유지');
  await act(async () => {pointer('pointermove', document.querySelector('[data-cat-row="일상·증상"]'), {clientY: ROW_TOP + 2 * 56 + 28 + 12, pointerId: 11});});
  await settle(10);
  assert.deepEqual(rowNames(), ['여성 건강', '검사·치료', '일상·증상'], '두 칸 아래로 이동');
  await act(async () => {pointer('pointerup', document.querySelector('[data-cat-row="일상·증상"]'), {clientY: ROW_TOP + 2 * 56 + 40, pointerId: 11});});
  await settle(20);
  assert.equal(document.querySelector('[data-cat-row="일상·증상"]').getAttribute('data-dragging'), 'false', 'pointerup 후 드래그 종료');
  assert.deepEqual(storedCats().map(c => c.name), ['여성 건강', '검사·치료', '일상·증상'], '순서 localStorage 저장');

  // 시트 뒤 캘린더 필터 순서도 즉시 반영(닫으면 바로 확인)
  await closeSheet();
  assert.deepEqual(filterOrder(), ['전체', '여성 건강', '검사·치료', '일상·증상'], '캘린더 상단 필터 순서 즉시 반영');

  // 새로고침(리마운트) 후에도 유지
  await unmount();
  await mount();
  await openCalendar();
  assert.deepEqual(filterOrder(), ['전체', '여성 건강', '검사·치료', '일상·증상'], '새로고침 후에도 저장된 순서 유지');

  // ════════════════════════════════════════════════════════════
  // 3) 행 250ms 롱프레스 드래그 — 250ms 전에는 시작되지 않고, 이후 위로 이동
  // ════════════════════════════════════════════════════════════
  await openSheet();
  assert.deepEqual(rowNames(), ['여성 건강', '검사·치료', '일상·증상'], '복원된 시트 순서');
  const rowLast = rows()[2];
  await act(async () => {pointer('pointerdown', rowLast, {clientY: ROW_TOP + 2 * 56 + 10, pointerId: 21, pointerType: 'touch'});});
  await settle(100);
  assert.equal(rows()[2].getAttribute('data-dragging'), 'false', '롱프레스 100ms 시점엔 아직 드래그 아님');
  await settle(200);
  assert.equal(rows()[2].getAttribute('data-dragging'), 'true', '약 250ms 롱프레스 후 드래그 시작');
  assert.match(rows()[2].getAttribute('style') || '', /touch-action:\s*none/);
  // 위로 한 칸: 행1(검사·치료) 중심 184보다 위로
  await act(async () => {pointer('pointermove', rows()[2], {clientY: ROW_TOP + 56 + 20, pointerId: 21});});
  await settle(10);
  assert.deepEqual(rowNames(), ['여성 건강', '일상·증상', '검사·치료'], '롱프레스 드래그로 위로 한 칸 이동');
  await act(async () => {pointer('pointerup', document.querySelector('[data-cat-row="일상·증상"]'), {clientY: ROW_TOP + 100, pointerId: 21});});
  await settle(20);
  assert.equal(document.querySelector('[data-cat-row="일상·증상"]').getAttribute('data-dragging'), 'false', '롱프레스 드래그 종료');

  // 짧은 탭(250ms 미만)은 순서를 바꾸지 않는다
  const row0 = rows()[0];
  await act(async () => {pointer('pointerdown', row0, {clientY: ROW_TOP + 10, pointerId: 31, pointerType: 'touch'});});
  await act(async () => {pointer('pointermove', row0, {clientY: ROW_TOP + 300, pointerId: 31});});
  await act(async () => {pointer('pointerup', row0, {clientY: ROW_TOP + 300, pointerId: 31});});
  await settle(20);
  assert.deepEqual(rowNames(), ['여성 건강', '일상·증상', '검사·치료'], '짧은 탭/스와이프는 순서 유지');

  // ════════════════════════════════════════════════════════════
  // 4) 최소 1개 유지 방어·추가/삭제
  // ════════════════════════════════════════════════════════════
  await tap(byLabel('여성 건강 삭제'));
  await tap(byLabel('검사·치료 삭제'));
  assert.deepEqual(rowNames(), ['일상·증상'], '1개만 남음');
  await tap(byLabel('일상·증상 삭제'));
  assert.match(text(), /카테고리는 최소 1개는 남겨 두어야 해요\./, '마지막 1개는 삭제 막고 스낵바 안내');
  assert.deepEqual(rowNames(), ['일상·증상'], '마지막 카테고리 유지');
  assert.equal(storedCats().length, 1, 'localStorage에도 1개 유지');

  // 카테고리 추가 → localStorage·필터 반영 → 삭제
  await tap(allButtons().find(b => (b.textContent || '').includes('카테고리 추가')));
  const input = document.querySelector('input[placeholder="예. 이비인후과"]');
  assert.ok(input, '카테고리 추가 입력칸');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {setter.call(input, '이비인후과'); input.dispatchEvent(new window.Event('input', {bubbles: true}));});
  await settle(20);
  await tap(byText('추가'));
  assert.deepEqual(rowNames(), ['일상·증상', '이비인후과'], '추가된 카테고리 행');
  assert.equal(storedCats().some(c => c.name === '이비인후과' && c.color), true, '추가분 localStorage 저장');
  await tap(byLabel('이비인후과 삭제'));
  assert.match(text(), /"이비인후과" 카테고리를 삭제했어요\./, '추가한 카테고리 삭제 스낵바');
  assert.deepEqual(rowNames(), ['일상·증상']);
  await closeSheet();
  assert.deepEqual(filterOrder(), ['전체', '일상·증상'], '캘린더 필터에 추가·삭제 반영');

  // 저장된 목록이 비어/깨져 있으면 기본 목록으로 복원
  window.localStorage.setItem(CAT_KEY, 'not-json');
  await unmount();
  await mount();
  await openCalendar();
  assert.deepEqual(filterOrder(), ['전체', ...DEFAULT_ORDER], '깨진 저장값이면 기본 목록으로 복원');
  await unmount();

  console.log('PASS: categorySheetUi — 문구 변경, 삭제(최소 1개 방어·선택 시 전체 복귀·스낵바), 포인터/터치 드래그(핸들 즉시·250ms 롱프레스·강조·touchAction none), localStorage 저장·복원, 캘린더 필터 순서 반영');
})().catch(e => {console.error(e); process.exit(1);});
