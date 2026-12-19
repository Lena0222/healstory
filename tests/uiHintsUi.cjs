// 첫 방문 힌트·캘린더 CategoryFilter·채팅 첫 기록 힌트 닫기·상단바 빈 액션 아이콘(설정·더 보기) 제거 UI 통합 테스트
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
function emptyActionButtons() {
  return allButtons().filter(b => b.getAttribute('aria-label') === '더 보기' || /more_vert/.test(b.textContent || ''));
}
function assertNoEmptyAction(where) {
  assert.equal(emptyActionButtons().length, 0, where + ': 동작 없는 more_vert(더 보기) 버튼 없음');
  assert.equal(byLabel('더 보기'), undefined, where + ': 더 보기 라벨 버튼 없음');
}
// 기록 상세 카드(흰색 surface 카드) 안에 있는지 확인하는 도우미
function closestSurfaceCard(el) {
  let cur = el.parentElement;
  while (cur) {
    const s = cur.getAttribute('style') || '';
    if (/background-color:\s*var\(--color-surface\)/.test(s) && /border-radius/.test(s)) return cur;
    cur = cur.parentElement;
  }
  return null;
}
function menuItems() {
  const menu = document.querySelector('[role="menu"]');
  return menu ? [...menu.querySelectorAll('[role="menuitem"]')] : [];
}
function menuItem(label) {
  return menuItems().find(b => (b.textContent || '').trim() === label);
}
function detailAppBarButtons() {
  const back = byLabel('뒤로가기');
  return back && back.parentElement ? [...back.parentElement.querySelectorAll('button')] : [];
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
  const tune = byLabel('카테고리 관리');
  assert.ok(tune, '캘린더 상단 tune(카테고리 관리) 버튼');
  assert.match(tune.textContent || '', /tune/);
  assert.equal(byLabel('더 보기'), undefined, '캘린더 상단에 빈 더 보기 버튼 없음');
  let filters = filterButtons();
  assert.equal(filters.length, 5, '단일 수평 행 5개 (전체·일상·증상·여성 건강·치과·교정·검사·치료)');
  assert.ok(filterBtn('전체') && filterBtn('일상·증상') && filterBtn('여성 건강') && filterBtn('치과·교정') && filterBtn('검사·치료'));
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

  // tune 클릭 → 카테고리 관리 바텀시트 열림 → 닫기
  await tap(tune);
  assert.match(text(), /카테고리를 추가하고 순서를 바꿀 수 있어요/, 'tune 클릭 시 카테고리 관리 시트 열림');
  assert.ok(allButtons().some(b => (b.textContent || '').includes('카테고리 추가')), '카테고리 추가 버튼');
  const sheetClose = allButtons().find(b => b.getAttribute('aria-label') === '카테고리 닫기') || allButtons().find(b => (b.textContent || '').trim() === 'close');
  await tap(sheetClose);
  assert.doesNotMatch(text(), /카테고리를 추가하고 순서를 바꿀 수 있어요/, '닫기 버튼으로 시트 닫힘');
  await tap(filterBtn('치과·교정'));
  assert.equal(filterBtn('치과·교정').getAttribute('aria-pressed'), 'true');
  await tap(filterBtn('전체'));
  assert.equal(filterBtn('전체').getAttribute('aria-pressed'), 'true');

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
  // 4-1) 서브화면 TopAppBar 빈 액션 아이콘 제거 — 뒤로가기만 있고 더 보기(more_vert) 없음
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  const nowD = new Date();
  const todayStr = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}-${String(nowD.getDate()).padStart(2, '0')}`;
  window.localStorage.setItem('onrecord.entries.v1', JSON.stringify([record({date: todayStr})]));
  await mount();

  // 채팅(기록하기)
  await tap(byLabel('기록하기'));
  assert.ok(byLabel('뒤로가기'), '채팅 뒤로가기 버튼');
  assertNoEmptyAction('기록하기(채팅)');
  await tap(byLabel('뒤로가기'));

  // 홈에서 기록 상세 진입
  const recCard = [...document.querySelectorAll('[role="button"]')].find(el => (el.textContent || '').includes('두통'));
  assert.ok(recCard, '홈 오늘의 기록 카드');
  await tap(recCard);
  assert.match(text(), /기록 상세/, '기록 상세 화면');
  assert.ok(byLabel('뒤로가기'), '기록 상세 뒤로가기 버튼');
  // 기록 상세 상단바(TopAppBar)에는 뒤로가기만 있고 빈 more_vert(더 보기)가 없다.
  assert.equal(detailAppBarButtons().length, 1, '기록 상세 상단바 버튼은 뒤로가기 1개만');
  assert.equal(/more_vert/.test(byLabel('뒤로가기').parentElement.textContent || ''), false, '기록 상세 상단바에 more_vert 없음');
  assert.equal(byLabel('더 보기'), undefined, '기록 상세 상단바에 더 보기 라벨 없음');
  // 대신 본문 카드 안에 라벨 있는 미트볼(기록 메뉴)이 있다.
  assert.ok(byLabel('기록 메뉴'), '기록 상세 본문 카드 내 기록 메뉴 버튼');
  await tap(byLabel('뒤로가기'));

  // 프로필 하위 화면들
  await tap(byLabel('프로필'));
  await tap(allButtons().find(el => (el.textContent || '').includes('내 데이터 관리')));
  assert.match(text(), /내 데이터 관리/, '내 데이터 관리 화면');
  assert.ok(byLabel('뒤로가기'), '내 데이터 관리 뒤로가기 버튼');
  assertNoEmptyAction('내 데이터 관리');
  await tap(byLabel('뒤로가기'));

  await tap(allButtons().find(el => (el.textContent || '').trim().includes('고객센터')));
  assert.match(text(), /자주 묻는 질문/, '고객센터 화면');
  assertNoEmptyAction('고객센터');
  await tap(allButtons().find(el => (el.textContent || '').trim() === '문의 작성'));
  assert.match(text(), /문의 유형/, '문의 작성 화면');
  assert.ok(byLabel('뒤로가기'), '문의 작성 뒤로가기 버튼');
  assertNoEmptyAction('문의 작성');
  await tap(byLabel('뒤로가기'));
  assert.match(text(), /자주 묻는 질문/, '문의 작성 → 고객센터 복귀');
  await tap(byLabel('뒤로가기'));

  await tap(allButtons().find(el => (el.textContent || '').includes('개인정보처리방침')));
  assert.match(text(), /개인정보/, '약관 전문 화면');
  assert.ok(byLabel('뒤로가기'), '약관 전문 뒤로가기 버튼');
  assertNoEmptyAction('약관 전문');
  await tap(byLabel('뒤로가기'));

  // 건강카드 하위 — 기본 건강 정보
  await tap(byLabel('건강카드'));
  await tap(allButtons().find(el => (el.textContent || '').includes('기본 건강 정보')));
  assert.match(text(), /어느 진료과를 가더라도/, '기본 건강 정보 화면');
  assert.ok(byLabel('뒤로가기'), '기본 건강 정보 뒤로가기 버튼');
  assertNoEmptyAction('기본 건강 정보');
  await tap(byLabel('뒤로가기'));

  // 캘린더는 실제 동작이 있는 tune 버튼만 유지
  await tap(byLabel('캘린더'));
  const tune2 = byLabel('카테고리 관리');
  assert.ok(tune2 && /tune/.test(tune2.textContent || ''), '캘린더 tune 버튼 유지');
  assertNoEmptyAction('캘린더');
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

  // ════════════════════════════════════════════════════════════
  // 5) 기록 상세 카드 내 미트볼 메뉴 — 하단 삭제 버튼 미노출·수정하기 유지,
  //    카드 우측 상단 미트볼(기록 메뉴) → 수정하기/삭제하기 메뉴, 바깥 클릭·Escape·토글 닫힘,
  //    수정 모드에서 미트볼 숨김, 삭제하기 → 기존 삭제 확인 다이얼로그
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  window.localStorage.setItem('onrecord.entries.v1', JSON.stringify([record({date: todayStr, title: '두통', hospital: '온유내과', body: '머리가 아팠어요', cost: '5000'})]));
  await mount();
  const recCard5 = [...document.querySelectorAll('[role="button"]')].find(el => (el.textContent || '').includes('두통'));
  assert.ok(recCard5, '홈 오늘의 기록 카드');
  await tap(recCard5);
  assert.match(text(), /기록 상세/, '기록 상세 화면 진입');

  // ① 상단바에는 뒤로가기만 (헤더 미트볼 없음)
  assert.equal(detailAppBarButtons().length, 1, '상단바 버튼은 뒤로가기만');
  assert.equal(/more_vert/.test(byLabel('뒤로가기').parentElement.textContent || ''), false, '상단바 more_vert 없음');
  assert.equal(byLabel('더 보기'), undefined, '상단바 더 보기 라벨 없음');

  // ② 하단: 수정하기 유지, 이 기록 삭제하기 미노출
  const bottomEdit = byText('수정하기');
  assert.ok(bottomEdit, '하단 수정하기 버튼 유지');
  assert.equal(byText('이 기록 삭제하기'), undefined, '하단 이 기록 삭제하기 버튼 미노출');
  assert.doesNotMatch(text(), /이 기록 삭제하기/, '화면에 이 기록 삭제하기 문구 없음');

  // ③ 본문 카드 안 우측 상단 미트볼 버튼
  const menuBtn = byLabel('기록 메뉴');
  assert.ok(menuBtn, '카드 내 기록 메뉴 버튼');
  assert.match(menuBtn.textContent || '', /more_vert/, '미트볼 more_vert 아이콘');
  assert.equal(menuBtn.style.width, '48px', '미트볼 터치 영역 48px');
  assert.equal(menuBtn.style.height, '48px', '미트볼 터치 영역 48px');
  assert.equal(menuBtn.getAttribute('aria-haspopup'), 'menu');
  assert.equal(menuBtn.getAttribute('aria-expanded'), 'false', '초기 메뉴 닫힘');
  const card5 = closestSurfaceCard(menuBtn);
  assert.ok(card5, '미트볼 버튼이 본문 흰색 카드 안에 있음');
  assert.match(card5.textContent || '', /날짜/, '본문 카드에 기록 필드 포함');
  assert.match(card5.textContent || '', /머리가 아팠어요/, '본문 카드에 내용 필드 포함');
  assert.equal(document.querySelector('[role="menu"]'), null, '초기 메뉴 미노출');

  // ④ 미트볼 클릭 → 메뉴 열림(수정하기·삭제하기)
  await tap(menuBtn);
  assert.ok(document.querySelector('[role="menu"]'), '미트볼 클릭 시 메뉴 열림');
  assert.equal(menuBtn.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(menuItems().map(b => (b.textContent || '').trim()), ['수정하기', '삭제하기'], '메뉴 항목은 수정하기·삭제하기');
  assert.equal(menuItem('수정하기').style.height, '48px', '메뉴 항목 터치 영역 48px');
  assert.equal(menuItem('삭제하기').style.height, '48px', '메뉴 항목 터치 영역 48px');

  // ⑤ Escape로 닫힘
  await act(async () => {document.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));});
  await settle();
  assert.equal(document.querySelector('[role="menu"]'), null, 'Escape로 메뉴 닫힘');
  assert.equal(menuBtn.getAttribute('aria-expanded'), 'false');

  // ⑥ 토글(다시 누르면 닫힘)
  await tap(menuBtn);
  assert.ok(document.querySelector('[role="menu"]'), '다시 열림');
  await tap(menuBtn);
  assert.equal(document.querySelector('[role="menu"]'), null, '미트볼 다시 클릭 시 닫힘');

  // ⑦ 바깥 영역 클릭으로 닫힘
  await tap(menuBtn);
  assert.ok(document.querySelector('[role="menu"]'), '메뉴 열림');
  await tap(document.querySelector('h1'));
  assert.equal(document.querySelector('[role="menu"]'), null, '바깥(제목) 클릭 시 메뉴 닫힘');

  // ⑧ 메뉴 수정하기 → 메뉴 닫고 수정 모드 진입(미트볼 숨김)
  await tap(menuBtn);
  await tap(menuItem('수정하기'));
  assert.equal(document.querySelector('[role="menu"]'), null, '수정하기 클릭 시 메뉴 닫힘');
  assert.match(text(), /기록 수정/, '수정 모드 진입');
  assert.ok(byText('저장하기'), '저장하기 버튼 노출');
  assert.equal(byLabel('기록 메뉴'), undefined, '수정 모드에서 미트볼 버튼 숨김');
  assert.equal(byText('이 기록 삭제하기'), undefined, '수정 모드에서도 삭제 버튼 없음');
  // 뒤로가기 → 보기 모드 복귀, 미트볼 다시 노출(닫힌 상태)
  await tap(byLabel('뒤로가기'));
  assert.match(text(), /기록 상세/);
  assert.ok(byLabel('기록 메뉴'), '보기 모드 복귀 시 미트볼 노출');
  assert.equal(document.querySelector('[role="menu"]'), null, '복귀 시 메뉴 닫힘');

  // ⑨ 하단 수정하기 버튼도 그대로 수정 모드 진입
  await tap(byText('수정하기'));
  assert.match(text(), /기록 수정/, '하단 수정하기 → 수정 모드');
  assert.equal(byLabel('기록 메뉴'), undefined, '수정 모드에서 미트볼 숨김');
  await tap(byLabel('뒤로가기'));
  assert.match(text(), /기록 상세/);

  // ⑩ 메뉴 삭제하기 → 메뉴 닫고 기존 삭제 확인 다이얼로그
  await tap(byLabel('기록 메뉴'));
  await tap(menuItem('삭제하기'));
  assert.equal(document.querySelector('[role="menu"]'), null, '삭제하기 클릭 시 메뉴 닫힘');
  const delDialog = document.querySelector('[role="dialog"]');
  assert.ok(delDialog, '삭제 확인 다이얼로그 열림');
  assert.match(delDialog.textContent || '', /이 기록을 삭제할까요\?/, '삭제 확인 다이얼로그 문구');
  assert.match(text(), /기록 상세/, '다이얼로그 뒤 기록 상세 유지');
  // 취소 → 다이얼로그만 닫힘
  await tap(byText('취소'));
  assert.equal(document.querySelector('[role="dialog"]'), null, '취소 시 다이얼로그 닫힘');
  assert.match(text(), /기록 상세/, '취소 후 기록 상세 유지');
  assert.ok(byLabel('기록 메뉴'), '취소 후 미트볼 유지');
  assert.equal(document.querySelector('[role="menu"]'), null, '취소 후 메뉴 닫힘');

  // ⑪ 삭제하기 → 다이얼로그에서 삭제 확정 → 기록 삭제·상세 닫힘
  await tap(byLabel('기록 메뉴'));
  await tap(menuItem('삭제하기'));
  await tap(byText('삭제'));
  assert.equal(document.querySelector('[role="dialog"]'), null, '삭제 후 다이얼로그 닫힘');
  assert.doesNotMatch(text(), /기록 상세/, '삭제 후 기록 상세 닫힘');
  assert.deepEqual(JSON.parse(window.localStorage.getItem('onrecord.entries.v1') || '[]'), [], '기록 삭제 반영');
  await unmount();

  console.log('PASS: uiHintsUi — FAB 첫 접속 힌트 페이드아웃, 캘린더 CategoryFilter(tune 시트), 채팅 첫 기록 힌트 닫기, 상단 빈 액션 아이콘(설정·더 보기) 제거, 기록 상세 카드 미트볼 메뉴(수정하기·삭제하기)');
})().catch(e => {console.error(e); process.exit(1);});
