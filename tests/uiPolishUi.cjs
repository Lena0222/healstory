// UI 통합 테스트 — 채팅 직접 입력 위치·우측 아이콘 통일(mic + arrow_upward), 건강카드 등록됨 배지 색,
// 수정 화면 저장하기·뒤로가기, 진료 기록 과별 요약·연도·월별 팝업, 캘린더 카테고리 순서 반영(즉시·새로고침),
// 온보딩 dvh 레이아웃·하단 다음 버튼 고정
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');
const {JSDOM} = require('jsdom');
const uiCloud = require('./uiCloudMock.cjs');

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

// ── supabase mock (기기 모드 위주) ──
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
global.fetch = async (url) => {
  const u = String(url);
  if (u.includes('/api/chat')) return {ok: true, status: 200, json: async () => ({intent: 'single', items: [], missing: [], question: '더 알려주세요', new_medications: []})};
  throw new Error('unexpected fetch ' + u);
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
      if (!resolved) throw new Error('Cannot resolve ' + name + ' from ' + filename);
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
const {CategoryFilterBar} = loadFile(path.join(root, 'src/components/CategoryFilter.tsx'));

// ── helpers ──
const REC_KEY = 'onrecord.entries.v1';
const HC_KEY = 'healstory.health_card';
const CAT_KEY = 'healstory.categories';
const DEFAULT_ORDER = ['일상·증상', '여성 건강', '치과·교정', '검사·치료'];
function text() {return document.body.textContent || '';}
function allButtons() {return [...document.querySelectorAll('button')];}
function byLabel(label) {return allButtons().find(b => b.getAttribute('aria-label') === label);}
function byText(label) {return allButtons().find(b => (b.textContent || '').trim() === label);}
function click(el) {assert.ok(el, '요소를 찾을 수 없음'); el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));}
async function settle(ms = 30) {await act(async () => {await new Promise(r => setTimeout(r, ms));});}
async function tap(el) {await act(async () => {click(el);}); await settle();}
function record(over = {}) {
  return {id: 'r1', date: '2026-12-01', dateNote: '', category: '일상·증상', title: '두통', hospital: '', body: '두통', original: '두통', cost: '', planned: false, photos: [], ...over};
}
function setRecords(list) {window.localStorage.setItem(REC_KEY, JSON.stringify(list));}
function setCard(card) {window.localStorage.setItem(HC_KEY, JSON.stringify(card));}
function storedCats() {try {return JSON.parse(window.localStorage.getItem(CAT_KEY) || 'null');} catch {return null;}}
function filterTabs() {return [...document.querySelectorAll('[data-category-filter-bar] [data-category-tab]')];}
function filterOrder() {return filterTabs().map(b => b.getAttribute('data-category-tab'));}
function sheetRows() {return [...document.querySelectorAll('[data-cat-row]')].map(r => r.getAttribute('data-cat-row'));}
function mockRowRects() {
  for (const el of document.querySelectorAll('[data-cat-row]')) {
    el.getBoundingClientRect = () => {
      const idx = [...document.querySelectorAll('[data-cat-row]')].indexOf(el);
      const top = 100 + idx * 56;
      return {top, bottom: top + 56, height: 56, width: 358, left: 16, right: 374, x: 16, y: top, toJSON() {return {};}};
    };
  }
}
function pointer(type, el, {clientY = 0, pointerId = 1, pointerType = 'touch'} = {}) {
  assert.ok(el, '포인터 대상 요소를 찾을 수 없음');
  const ev = new window.MouseEvent(type, {bubbles: true, cancelable: true, clientY, button: 0});
  Object.defineProperty(ev, 'pointerId', {value: pointerId, configurable: true});
  Object.defineProperty(ev, 'pointerType', {value: pointerType, configurable: true});
  Object.defineProperty(ev, 'isPrimary', {value: true, configurable: true});
  el.dispatchEvent(ev);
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
  state.session = null;
  state.recordsRows = [];
  state.healthCardRow = null;
}
function deviceMode() {
  window.localStorage.setItem('storage_mode', 'device');
  window.localStorage.setItem('healstory.first_run.done', '1');
}
// AI 채팅은 로그인 후에만 쓸 수 있다 — 기본 건강카드가 이미 있는 로그인 사용자로 연다.
function loginSession() {
  uiCloud.loginSession(state);
  state.healthCardRow = {medications: ['루틴약'], allergies: [], conditions: [], family_history: [], past_medications: [], supplements: [], vaccinations: [], specialty_cards: {}};
}
function setInput(input, value) {
  const proto = input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new window.Event('input', {bubbles: true}));
}
async function openHealthCard() {
  await tap(byLabel('건강카드'));
  assert.ok(document.querySelector('[data-hc-badge]'), '건강카드 화면');
}
async function openCalendar() {
  await tap(byLabel('캘린더'));
  assert.ok(document.querySelector('[data-category-filter-bar]'), '캘린더 카테고리 필터 바');
}

(async () => {
  // ════════════════════════════════════════════════════════════
  // 1) 채팅 '직접 입력하기' — 본문 중앙이 아니라 입력창 위 작은 보조 칩
  // ════════════════════════════════════════════════════════════
  reset();
  loginSession();
  setRecords([record({id: 'c1', date: '2026-12-01'})]);
  await mount();
  await tap(byLabel('기록하기'));
  const manualBtn = document.querySelector('[data-manual-entry-chat]');
  assert.ok(manualBtn, '채팅 화면 직접 입력하기 버튼');
  assert.equal(manualBtn.getAttribute('aria-label'), '직접 입력하기');
  assert.equal(manualBtn.style.minHeight, '36px', '작은 보조 칩(36px)');
  assert.equal(manualBtn.style.borderRadius, '9999px');
  assert.equal(manualBtn.style.textDecoration, '', '밑줄 텍스트 버튼 스타일 제거');
  // 채팅 스크롤 영역 밖(입력창 바로 위)에 있고, 스크롤 본문을 가리지 않는다.
  const ta = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
  // 채팅 입력창 우측 아이콘 — 음성 입력(mic) + 보내기(arrow_upward) 두 개로 통일
  const actions = document.querySelector('[data-composer-actions]');
  assert.ok(actions, '채팅 입력창 우측 액션 영역');
  const actionButtons = [...actions.querySelectorAll('button')];
  assert.equal(actionButtons.length, 2, '우측 아이콘 버튼 2개(mic + 보내기)');
  assert.equal(actionButtons[0].getAttribute('aria-label'), '음성 입력');
  assert.equal(actionButtons[0].getAttribute('data-mic-button'), 'true');
  assert.equal((actionButtons[0].textContent || '').trim(), 'mic');
  assert.equal(actionButtons[1].getAttribute('aria-label'), '전송');
  assert.equal(actionButtons[1].getAttribute('data-send-button'), 'true');
  assert.equal(actionButtons[1].getAttribute('data-can-send'), 'false');
  assert.equal(actionButtons[1].disabled, true, '빈 입력에서는 보내기 비활성');
  assert.equal((actionButtons[1].textContent || '').trim(), 'arrow_upward', '보내기 아이콘은 arrow_upward');
  assert.equal(byLabel('음성 대화'), undefined, '중복 음성 대화 아이콘 버튼 없음');
  assert.equal(/graphic_eq/.test(document.body.textContent || ''), false, 'graphic_eq 아이콘 없음');
  await act(async () => {setInput(ta, '오늘 두통 있었어');});
  await settle(20);
  assert.equal(actionButtons[1].getAttribute('data-can-send'), 'true', '텍스트 입력 시 보내기 활성');
  assert.equal(actionButtons[1].disabled, false);
  assert.match(actionButtons[1].getAttribute('style') || '', /--color-primary/, '활성 보내기 primary 배경');
  await act(async () => {setInput(ta, '');});
  await settle(20);
  assert.equal(actionButtons[1].getAttribute('data-can-send'), 'false');
  assert.equal(actionButtons[1].disabled, true, '빈 입력으로 돌아가면 보내기 비활성');
  let chatRoot = ta;
  while (chatRoot && !(chatRoot.style && chatRoot.style.position === 'fixed')) chatRoot = chatRoot.parentElement;
  assert.ok(chatRoot, '채팅 오버레이 루트');
  const scrollEl = [...chatRoot.querySelectorAll('div')].find(d => d.style.overflowY === 'auto' && (d.textContent || '').includes('진료 내용을 편하게 말해줘요'));
  assert.ok(scrollEl, '채팅 스크롤 영역');
  assert.equal(scrollEl.contains(manualBtn), false, '직접 입력하기가 스크롤 본문 안에 있지 않음');
  assert.equal(chatRoot.contains(manualBtn), true, '채팅 오버레이 안에 있음');
  // DOM 순서: 스크롤 본문 → 직접 입력 칩 → 입력창(composer)
  assert.equal(manualBtn.compareDocumentPosition(ta) & window.Node.DOCUMENT_POSITION_FOLLOWING, window.Node.DOCUMENT_POSITION_FOLLOWING, '직접 입력 칩이 입력창보다 앞(위)에 있음');
  assert.match(manualBtn.parentElement.getAttribute('style') || '', /justify-content:\s*flex-end/, '입력창 위 우측 정렬 보조 칩');
  // 탭하면 기존처럼 직접 입력 모달이 열린다.
  await tap(manualBtn);
  assert.match(text(), /AI 없이 직접 적어서 저장해요/, '직접 입력 모달 열림');
  await unmount();

  // ChatComposerEmpty도 같은 구조 — 첨부 · 음성 입력(mic) · 보내기(arrow_upward 비활성), 음성 대화 버튼 없음
  {
    const {ChatComposerEmpty} = loadFile(path.join(root, 'src/components/ChatComposerEmpty.tsx'));
    const box = document.createElement('div');
    document.body.appendChild(box);
    const r = createRoot(box);
    await act(async () => {r.render(React.createElement(ChatComposerEmpty));});
    const labels = [...box.querySelectorAll('button')].map(b => b.getAttribute('aria-label'));
    assert.deepEqual(labels, ['첨부', '음성 입력', '전송'], '빈 입력창은 첨부·음성 입력·보내기 구조');
    const emptySend = box.querySelector('[data-send-button]');
    assert.equal((emptySend.textContent || '').trim(), 'arrow_upward', '빈 입력창 보내기 아이콘 arrow_upward');
    assert.equal(emptySend.disabled, true, '빈 입력창 보내기 비활성');
    assert.equal(/graphic_eq|음성 대화/.test(box.innerHTML), false, '중복 음성 대화 아이콘 없음');
    await act(async () => {r.unmount();});
    box.remove();
  }

  // ════════════════════════════════════════════════════════════
  // 2) 건강카드 — 등록됨 배지 구분 색 · 진료 기록 과별 그룹 · 수정 화면 저장/뒤로가기
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  setCard({medications: ['[루틴] 혈압약', '[간헐] 타이레놀'], allergies: ['[급성] 새우'], conditions: [], familyHistory: ['부 - 고혈압']});
  setRecords([
    record({id: 'h1', date: '2026-12-10', category: '여성 건강', title: '산부인과 진료'}),
    record({id: 'h2', date: '2026-12-15', category: '치과·교정', title: '교정 정기 진료'}),
    record({id: 'h3', date: '2026-12-18', category: '여성 건강', title: '생리 기록'}),
    record({id: 'h4', date: '2026-12-05', category: '검사·치료', title: '피검사'}),
    record({id: 'h5', date: '2026-11-20', category: '일상·증상', title: '가벼운 두통'}),
    record({id: 'h6', date: '2026-11-08', category: '여성 건강', title: '생리 시작'}),
    record({id: 'h7', date: '', category: '여성 건강', title: '산부인과 예약 문의', planned: true}),
  ]);
  await mount();
  await openHealthCard();

  // 등록됨 배지 — 성공(초록/틸) 계열, 복용약 [루틴] 배지(primary)와 구분
  const regBadge = document.querySelector('[data-hc-badge="success"]');
  assert.ok(regBadge, '기본 건강카드 등록됨 배지(data-hc-badge=success)');
  assert.equal((regBadge.textContent || '').trim(), '등록됨');
  assert.match(regBadge.style.backgroundColor, /--color-success-container/, '등록됨 배지 배경 success-container');
  assert.match(regBadge.style.color, /--color-success/, '등록됨 배지 글자 success');
  const routine = document.querySelector('[data-med-badge="routine"]');
  assert.ok(routine, '[루틴] 배지 존재');
  assert.equal(routine.style.backgroundColor, 'var(--color-primary)', '[루틴] 배지는 기존 primary 유지');
  assert.notEqual(regBadge.style.backgroundColor, routine.style.backgroundColor, '등록됨 배지 색이 복용약 배지와 겹치지 않음');
  // globals.css 토큰 정의 확인
  const css = fs.readFileSync(path.join(root, 'src/app/globals.css'), 'utf8');
  assert.match(css, /--color-success:\s*#1F6E5E/, 'success 토큰');
  assert.match(css, /--color-success-container:\s*#DDF2EC/, 'success-container 토큰');

  // 내 진료 기록 — 과(카테고리)별 요약 행만 표시(개별 기록은 카드에 펼치지 않음)
  const groups = [...document.querySelectorAll('[data-record-group]')];
  assert.deepEqual(groups.map(g => g.getAttribute('data-record-group')), ['여성 건강', '치과·교정', '검사·치료', '일상·증상'], '과별 요약 행 순서(최신 기록순)');
  assert.ok(groups.every(g => g.tagName === 'BUTTON'), '요약 행은 클릭 가능한 버튼');
  const gyn = document.querySelector('[data-record-group="여성 건강"]');
  assert.match(gyn.textContent || '', /여성 건강/, '요약 행에 과 이름');
  assert.match(gyn.textContent || '', /4건/, '요약 행에 건수(4건)');
  assert.equal(gyn.querySelector('[data-record-group-count]').getAttribute('data-record-group-count'), '4', '그룹 기록 건수');
  assert.ok(gyn.querySelector('[data-record-group-dot]'), '요약 행 색 점');
  assert.doesNotMatch(document.body.textContent || '', /생리 기록/, '건강카드 카드에는 개별 기록을 펼치지 않음');
  assert.doesNotMatch(document.body.textContent || '', /산부인과 진료/, '건강카드 카드에는 개별 기록을 펼치지 않음');
  assert.equal(document.querySelector('[data-record-sheet]'), null, '팝업은 닫힌 상태');

  // 과 요약 행 클릭 → 연도·월별 팝업(최신순, 날짜 미확인은 마지막)
  await tap(gyn);
  const sheet = document.querySelector('[data-record-sheet="여성 건강"]');
  assert.ok(sheet, '여성 건강 과별 기록 팝업 열림');
  assert.equal(sheet.getAttribute('role'), 'dialog');
  // 좌우 꽉 찬 반응형 바텀시트: 루트 flex 중앙 정렬 + 본체 relative width 100% / maxWidth var(--app-max-w) / border-box
  const recRoot = document.querySelector('[data-record-sheet-root]');
  assert.equal(recRoot.style.display, 'flex', '기록 팝업 루트 flex 중앙 정렬');
  assert.equal(recRoot.style.justifyContent, 'center', '기록 팝업 루트 가로 중앙');
  assert.equal(recRoot.style.alignItems, 'flex-end', '기록 팝업 루트 하단 정렬');
  assert.equal(sheet.style.position, 'relative', '기록 팝업 본체는 flex 아이템');
  assert.equal(sheet.style.width, '100%');
  assert.equal(sheet.style.maxWidth, 'var(--app-max-w)', '앱 셸과 같은 최대 폭 토큰(--app-max-w: 모바일 100% / 600px+ 640px)');
  assert.equal(sheet.style.boxSizing, 'border-box', '패딩 포함 좌우 폭 일치');
  assert.doesNotMatch(sheet.getAttribute('style') || '', /translateX/, 'left 50% translateX 오프셋 없음');
  assert.equal(document.querySelector('[data-record-sheet-count]').textContent.trim(), '4건', '팝업 총 건수');
  const monthGroups = [...sheet.querySelectorAll('[data-record-month-group]')];
  assert.deepEqual(monthGroups.map(g => g.getAttribute('data-record-month-group')), ['2026년 12월', '2026년 11월', '날짜 미확인'], '연도·월별 그룹 최신순 + 날짜 미확인 마지막');
  const monthItems = (label) => [...sheet.querySelectorAll(`[data-record-month-group="${label}"] [data-record-item]`)].map(b => b.getAttribute('data-record-item'));
  assert.deepEqual(monthItems('2026년 12월'), ['h3', 'h1'], '2026년 12월 그룹 최신순(12/18 → 12/10)');
  assert.deepEqual(monthItems('2026년 11월'), ['h6'], '2026년 11월 그룹');
  assert.deepEqual(monthItems('날짜 미확인'), ['h7'], '날짜 미확인 그룹');
  assert.match(sheet.textContent || '', /연도·월별로 모아봤어요/);
  // 개별 기록 클릭 → 기존 기록 상세(DetailOverlay) 연결
  await tap(sheet.querySelector('[data-record-item="h3"]'));
  assert.match(text(), /기록 상세/, '기록 상세 화면 열림');
  assert.match(text(), /생리 기록/, '선택한 기록 제목 표시');
  // 뒤로가기 → 상세 닫힘, 팝업은 그대로 남아 있음
  await tap(byLabel('뒤로가기'));
  assert.doesNotMatch(text(), /기록 상세/, '상세 닫힘');
  assert.ok(document.querySelector('[data-record-sheet="여성 건강"]'), '뒤로가기 후 과별 팝업 유지');
  // 닫기 버튼 → 팝업 닫힘
  await tap(byLabel('기록 팝업 닫기'));
  assert.equal(document.querySelector('[data-record-sheet]'), null, '팝업 닫힘');
  // 다른 과도 해당 과 기록만 표시
  await tap(document.querySelector('[data-record-group="치과·교정"]'));
  const dentalSheet = document.querySelector('[data-record-sheet="치과·교정"]');
  assert.ok(dentalSheet, '치과·교정 팝업');
  assert.deepEqual([...dentalSheet.querySelectorAll('[data-record-month-group]')].map(g => g.getAttribute('data-record-month-group')), ['2026년 12월']);
  assert.deepEqual([...dentalSheet.querySelectorAll('[data-record-item]')].map(b => b.getAttribute('data-record-item')), ['h2']);
  // 스크림 클릭으로 닫기
  await tap(document.querySelector('[data-record-sheet-scrim]'));
  assert.equal(document.querySelector('[data-record-sheet]'), null, '스크림 클릭으로 팝업 닫힘');

  // 수정 화면 — 최하단 '저장하기'(기존 '건강카드로 돌아가기' 제거) + 헤더 뒤로가기 복귀
  await tap(byText('기본 건강 정보 수정하기'));
  assert.match(text(), /어느 진료과를 가더라도/, '기본 건강 정보 수정 화면');
  assert.ok(byText('저장하기'), '최하단 저장하기 버튼');
  assert.equal(byText('건강카드로 돌아가기'), undefined, '기존 건강카드로 돌아가기 버튼 제거');
  await tap(byLabel('뒤로가기'));
  assert.equal(document.querySelector('[data-hc-badge]') ? true : false, true, '뒤로가기 → 건강카드 메인 화면 복귀');
  assert.equal(byText('기본 건강 정보 수정하기') ? true : false, true, '건강카드 메인 화면 내용 표시');
  assert.match(text(), /기본 건강카드/, '건강카드 메인 화면 유지');
  // 다시 들어가서 입력칸에 남은 항목까지 저장 → 스낵바 → 메인 복귀
  await tap(byText('기본 건강 정보 수정하기'));
  const medInput = document.querySelector('input[placeholder="약 이름 입력"]');
  assert.ok(medInput, '복용약 입력칸');
  await act(async () => {setInput(medInput, '비타민D');});
  await settle(20);
  await tap(byText('저장하기'));
  await settle(60);
  assert.match(text(), /저장이 완료됐어요/, '저장 완료 스낵바');
  assert.equal(byText('기본 건강 정보 수정하기') ? true : false, true, '저장 후 건강카드 메인 복귀');
  const savedCard = JSON.parse(window.localStorage.getItem(HC_KEY));
  assert.ok(savedCard.medications.includes('비타민D'), '입력칸에 남은 항목까지 저장');
  assert.ok(savedCard.medications.includes('[루틴] 혈압약'), '기존 항목 유지');
  assert.match(text(), /비타민D/, '건강카드에 새 항목 표시');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 3) 캘린더 카테고리 순서 — 시트에서 변경 → 필터 탭 즉시·새로고침 후 반영
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  const nowD = new Date();
  const todayStr = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}-${String(nowD.getDate()).padStart(2, '0')}`;
  setRecords([
    record({id: 'k1', date: todayStr, category: '여성 건강', title: '여성 건강 기록'}),
    record({id: 'k2', date: todayStr, category: '일상·증상', title: '일상 기록'}),
  ]);
  await mount();
  await openCalendar();
  assert.deepEqual(filterOrder(), ['전체', ...DEFAULT_ORDER], '기본 카테고리 필터 순서');
  assert.equal(filterTabs()[0].getAttribute('data-category-tab'), '전체', '전체가 항상 첫 번째');
  // CategoryFilterBar 컴포넌트 자체도 받은 categories 순서 그대로 렌더한다(하드코딩 없음)
  {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const r = createRoot(el);
    const picked = [];
    await act(async () => {r.render(React.createElement(CategoryFilterBar, {categories: [{name: '피부·기타', color: '#111111'}, {name: '갑상선·내분비', color: '#222222'}], selected: '갑상선·내분비', onSelect: n => picked.push(n)}));});
    const tabs = [...el.querySelectorAll('[data-category-tab]')].map(b => b.getAttribute('data-category-tab'));
    assert.deepEqual(tabs, ['전체', '피부·기타', '갑상선·내분비'], 'CategoryFilterBar: 전체 다음 받은 catList 순서 그대로');
    const sel = el.querySelector('[data-category-tab="갑상선·내분비"]');
    assert.equal(sel.getAttribute('aria-pressed'), 'true', '선택 상태 반영');
    await act(async () => {click(el.querySelector('[data-category-tab="피부·기타"]'));});
    assert.deepEqual(picked, ['피부·기타'], '탭 클릭 시 카테고리 이름 콜백');
    await act(async () => {r.unmount();});
    el.remove();
  }

  // 시트에서 '여성 건강'(2번째)을 핸들 드래그로 맨 위로 이동
  await tap(byLabel('카테고리 관리'));
  assert.ok(document.querySelector('[data-cat-sheet]'), '카테고리 관리 시트');
  mockRowRects();
  const handleGyn = document.querySelector('[data-drag-handle="여성 건강"]');
  await act(async () => {pointer('pointerdown', handleGyn, {clientY: 100 + 56 + 10, pointerId: 71, pointerType: 'touch'});});
  await settle(20);
  await act(async () => {pointer('pointermove', document.querySelector('[data-cat-row="여성 건강"]'), {clientY: 100 + 10, pointerId: 71});});
  await settle(10);
  await act(async () => {pointer('pointerup', document.querySelector('[data-cat-row="여성 건강"]'), {clientY: 100 + 10, pointerId: 71});});
  await settle(20);
  assert.deepEqual(sheetRows(), ['여성 건강', '일상·증상', '치과·교정', '검사·치료'], '드래그로 시트 순서 변경');
  assert.deepEqual(storedCats().map(c => c.name), ['여성 건강', '일상·증상', '치과·교정', '검사·치료'], '변경 즉시 localStorage 저장');
  // 시트를 닫으면 캘린더 필터 탭이 새 순서로 즉시 바뀐다.
  await tap(byLabel('카테고리 닫기'));
  assert.deepEqual(filterOrder(), ['전체', '여성 건강', '일상·증상', '치과·교정', '검사·치료'], '캘린더 필터 즉시 반영');

  // 카테고리 추가 → 필터에 끝에 표시 / 삭제 → 필터에서 제거
  await tap(byLabel('카테고리 관리'));
  await tap(allButtons().find(b => (b.textContent || '').includes('카테고리 추가')));
  const addInput = document.querySelector('input[placeholder="예. 이비인후과"]');
  await act(async () => {setInput(addInput, '피부·기타');});
  await settle(20);
  await tap(byText('추가'));
  assert.deepEqual(sheetRows(), ['여성 건강', '일상·증상', '치과·교정', '검사·치료', '피부·기타'], '추가된 카테고리 시트에 표시');
  await tap(byLabel('일상·증상 삭제'));
  assert.deepEqual(sheetRows(), ['여성 건강', '치과·교정', '검사·치료', '피부·기타'], '삭제 후 시트 순서');
  await tap(byLabel('카테고리 닫기'));
  assert.deepEqual(filterOrder(), ['전체', '여성 건강', '치과·교정', '검사·치료', '피부·기타'], '추가·삭제도 캘린더 필터 즉시 반영');
  // 새로고침(리마운트) 후에도 저장된 순서·추가·삭제 그대로
  await unmount();
  await mount();
  await openCalendar();
  assert.deepEqual(filterOrder(), ['전체', '여성 건강', '치과·교정', '검사·치료', '피부·기타'], '새로고침 후에도 catList 순서 유지');

  // 캘린더 내 카테고리 색상 표시도 고정 배열이 아니라 catList의 색을 따른다.
  await unmount();
  window.localStorage.setItem(CAT_KEY, JSON.stringify([
    {name: '여성 건강', color: '#123456'},
    {name: '일상·증상', color: '#6E96D8'},
    {name: '치과·교정', color: '#9E7CD6'},
    {name: '검사·치료', color: '#60BFCA'},
  ]));
  await mount();
  await openCalendar();
  const gynTab = document.querySelector('[data-category-tab="여성 건강"]');
  assert.match(gynTab.innerHTML, /#123456|rgb\(18,\s*52,\s*86\)/, '필터 탭 점 색상이 catList 색을 따름');
  const pills = [...document.querySelectorAll('div')].filter(d => /background-color:\s*rgb\(18,\s*52,\s*86\)|background-color:\s*#123456/.test(d.getAttribute('style') || ''));
  assert.ok(pills.length > 0, '캘린더 기록 색상도 catList의 카테고리 색을 따름');
  // 탭을 누르면 해당 카테고리 기록만 필터링된다.
  await tap(gynTab);
  assert.equal(gynTab.getAttribute('aria-pressed'), 'true', '선택된 카테고리 탭');
  assert.match(text(), /여성 건강 기록/, '필터된 기록 표시');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 4) 온보딩 — dvh(폴백) + 상단 스크롤 + 하단 CTA 고정(잘리지 않음)
  // ════════════════════════════════════════════════════════════
  reset();
  await mount(); // first_run.done 없음 → 스플래시 후 온보딩
  const obView = document.querySelector('[data-onboarding-view]');
  assert.ok(obView, '온보딩 화면');
  assert.equal(obView.style.height, 'var(--app-vh)', '온보딩 높이 var(--app-vh)(100dvh 폴백)');
  assert.equal(obView.style.maxHeight, 'var(--app-vh)');
  assert.equal(obView.style.minHeight, '0px');
  assert.equal(obView.style.display, 'flex');
  assert.equal(obView.style.flexDirection, 'column');
  assert.equal(obView.style.overflow, 'hidden');
  const obContent = document.querySelector('[data-onboarding-content]');
  assert.ok(obContent, '상단 콘텐츠 영역');
  assert.match(obContent.getAttribute('style') || '', /flex:\s*1/, '상단 콘텐츠 flex:1');
  assert.equal(obContent.style.minHeight, '0px');
  assert.equal(obContent.style.overflowY, 'auto', '상단 콘텐츠만 스크롤');
  const obCta = document.querySelector('[data-onboarding-cta]');
  assert.ok(obCta, '하단 CTA 영역');
  assert.equal(obCta.style.flexShrink, '0', '하단 CTA flexShrink:0');
  // jsdom은 env()가 든 padding 단축값을 버리므로 소스에서 safe-area 패딩을 확인한다.
  const appSrcEarly = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  assert.match(appSrcEarly, /data-onboarding-cta[\s\S]{0,220}safe-area-inset-bottom/, '온보딩 하단 safe-area-inset-bottom 패딩');
  const nextBtn = document.querySelector('[data-onboarding-next]');
  assert.ok(nextBtn, '다음 버튼');
  assert.equal((nextBtn.textContent || '').trim(), '다음');
  assert.equal(nextBtn.style.position, 'static', '절대 위치(top:720) 제거');
  assert.equal(nextBtn.style.height, '48px');
  assert.equal(nextBtn.style.width, '100%');
  assert.equal(obContent.contains(nextBtn), false, '다음 버튼은 스크롤 콘텐츠 밖 CTA에 있음');
  // 슬라이드 이동 후 마지막 장에서는 저장 방식 선택을 함께 받는다(별도 저장 방식 화면 없이 한 단계 덜 거침)
  await tap(nextBtn);
  await tap(document.querySelector('[data-onboarding-next]'));
  assert.equal(document.querySelector('[data-onboarding-next]'), null, '마지막 장은 다음 버튼 대신 저장 방식 버튼');
  assert.equal(document.querySelector('[data-storage-view]'), null, '별도 저장 방식 선택 화면 없음');
  const deviceBtn = document.querySelector('[data-onboarding-device]');
  const accountBtn = document.querySelector('[data-onboarding-account]');
  assert.ok(deviceBtn, '이 기기에 저장 버튼');
  assert.ok(accountBtn, '계정으로 저장 버튼');
  assert.match(deviceBtn.textContent || '', /이 기기에 저장하고 시작하기/);
  assert.match(accountBtn.textContent || '', /계정으로 저장하기/);
  assert.equal(obCta.contains(deviceBtn), true, '저장 방식 버튼은 스크롤 콘텐츠 밖 CTA에 있음');
  assert.equal(obCta.style.flexShrink, '0', '온보딩 마지막 장 하단 CTA flexShrink:0');
  assert.match(appSrcEarly, /data-onboarding-cta[\s\S]{0,220}safe-area-inset-bottom/, '온보딩 CTA safe-area-inset-bottom 패딩');
  await unmount();

  // CSS·소스 확인: 100vh 폴백 + dvh 지원, App.tsx에 100vh 직접 사용 없음
  const globals = fs.readFileSync(path.join(root, 'src/app/globals.css'), 'utf8');
  assert.match(globals, /:root\s*\{\s*--app-vh:\s*100vh;/, '--app-vh 100vh 폴백');
  assert.match(globals, /@supports\s*\(height:\s*100dvh\)\s*\{\s*:root\s*\{\s*--app-vh:\s*100dvh;/, '100dvh 지원 시 --app-vh:100dvh');
  assert.match(globals, /:root\s*\{\s*--app-max-w:\s*100%;\s*\}/, '모바일 앱 셸 최대 폭 100%');
  assert.match(globals, /@media\s*\(min-width:\s*600px\)\s*\{\s*:root\s*\{\s*--app-max-w:\s*640px;\s*\}\s*\}/, '600px 이상 앱 셸 최대 폭 640px 중앙');
  const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  assert.equal(/100vh/.test(appSrc), false, 'App.tsx에 100vh 고정 높이 없음');
  assert.match(appSrc, /var\(--app-vh\)/);

  console.log('PASS: uiPolishUi — 채팅 직접 입력 칩 위치·우측 아이콘 통일(mic + arrow_upward, 빈 입력 비활성/텍스트 시 활성, 음성 대화 버튼 없음), 등록됨 배지 success 색 구분, 진료 기록 과별 요약 행·클릭 시 연도·월별 팝업(최신순·날짜 미확인 마지막·기록 상세 연결), 수정 화면 저장하기·스낵바·뒤로가기, 캘린더 카테고리 순서/추가/삭제 즉시·새로고침 반영(CategoryFilterBar catList props), 캘린더 카테고리 색 catList 반영, 온보딩·저장 방식 화면 dvh·스크롤·하단 CTA 고정');
})().catch(e => {console.error(e); process.exit(1);});
