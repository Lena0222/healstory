// 건강카드 3단 구조 UI 통합 테스트 (jsdom + React)
// 기본 건강카드 확장(과거 복용약·영양제·예방접종 편집·저장) → 과별 건강카드(과 선택·추천 칩·항목 추가/삭제·저장) → 내 진료 기록 팝업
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
const supabaseState = {upserts: [], selects: [], cardRow: null, records: []};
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
          const chain = {eq() {return chain;}, maybeSingle: async () => ({data: supabaseState.cardRow, error: null})};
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
        select() {const chain = {order: async () => ({data: supabaseState.records, error: null})}; return chain;},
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

const React = require('react');
const {createRoot} = require('react-dom/client');
const {act} = React;

function text() {return document.body.textContent || '';}
function byText(label) {
  return [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim() === label || b.getAttribute('aria-label') === label);
}
function allByText(label) {
  return [...document.querySelectorAll('button')].filter(b => (b.textContent || '').trim() === label || b.getAttribute('aria-label') === label);
}
function setInput(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new window.Event('input', {bubbles: true}));
}
async function settle(ms = 30) {
  await act(async () => {await new Promise(r => setTimeout(r, ms));});
}
async function tap(el) {
  assert.ok(el, 'tap target exists');
  await act(async () => {el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));});
  await settle();
}

(async () => {
  supabaseState.cardRow = {
    medications: ['[루틴] 혈압약'],
    allergies: ['[급성] 새우'],
    conditions: [],
    family_history: ['부 - 고혈압'],
    past_medications: ['갑상선 저하증 - 씬지로이드 (2년)'],
    supplements: ['유산균'],
    vaccinations: ['가다실9 접종'],
    specialty_cards: {'치과·교정': ['임플란트 개수']},
  };
  supabaseState.records = [
    {id: 'r1', user_id: USER.id, date: '2026-12-18', category: '여성 건강', title: '생리 기록', note: null, original: null, hospital: null, cost: null, planned: false, date_note: null, photos: [], updated_at: ''},
    {id: 'r2', user_id: USER.id, date: '2026-12-10', category: '여성 건강', title: '산부인과 진료', note: null, original: null, hospital: null, cost: null, planned: false, date_note: null, photos: [], updated_at: ''},
    {id: 'r3', user_id: USER.id, date: '2026-12-15', category: '치과·교정', title: '교정 정기 진료', note: null, original: null, hospital: null, cost: null, planned: false, date_note: null, photos: [], updated_at: ''},
  ];

  const App = loadFile(path.join(root, 'src/App.tsx')).default;
  const reactRoot = createRoot(document.getElementById('root'));
  await act(async () => {reactRoot.render(React.createElement(App));});
  await settle(1700); // splash + initial cloud fetch

  // v2 컬럼까지 포함해 조회
  assert.equal(supabaseState.selects.some(c => /past_medications/.test(c) && /specialty_cards/.test(c)), true, '로그인 모드 건강카드 조회는 v2 컬럼 포함');

  // 건강카드 탭 이동
  await tap(byText('건강카드'));
  assert.match(text(), /기본 건강카드/, '건강카드 메인 화면');

  // ── 1) 3단 구조 순서: 기본 건강카드 → 과별 건강카드 → 내 진료 기록 ──
  const basic = document.querySelector('[data-hc-section="basic"]');
  const specialty = document.querySelector('[data-hc-section="specialty"]');
  const recordsSec = document.querySelector('[data-hc-section="records"]');
  assert.ok(basic && specialty && recordsSec, '3개 섹션이 모두 렌더된다');
  assert.ok(basic.compareDocumentPosition(specialty) & window.Node.DOCUMENT_POSITION_FOLLOWING, '과별 건강카드는 기본 건강카드 아래');
  assert.ok(specialty.compareDocumentPosition(recordsSec) & window.Node.DOCUMENT_POSITION_FOLLOWING, '내 진료 기록은 과별 건강카드 아래');
  assert.match(basic.textContent, /기본 건강카드/);
  assert.match(specialty.textContent, /과별 건강카드/);
  assert.match(recordsSec.textContent, /내 진료 기록/);

  // 기본 건강카드 확장 표시
  assert.match(basic.textContent, /과거 장기복용 약/, '과거 장기복용 약 라벨');
  assert.match(basic.textContent, /갑상선 저하증 - 씬지로이드 \(2년\)/, '과거 장기복용 약 값');
  assert.match(basic.textContent, /자주 먹는 영양제/, '자주 먹는 영양제 라벨');
  assert.match(basic.textContent, /유산균/);
  assert.match(basic.textContent, /예방접종 이력/, '예방접종 이력 라벨');
  assert.match(basic.textContent, /가다실9 접종/);

  // 과별 건강카드 표시
  assert.match(specialty.textContent, /치과·교정/);
  assert.match(specialty.textContent, /임플란트 개수/);
  assert.ok(document.querySelector('[data-specialty-card="치과·교정"]'), '과별 카드 데이터 속성');
  assert.match(specialty.textContent, /과별 카드 추가/, '과별 카드 추가 버튼');

  // ── 2) 내 진료 기록: 과별 N건 요약 행 → 연도·월별 팝업 ──
  const gynRow = document.querySelector('[data-record-group="여성 건강"]');
  assert.ok(gynRow, '여성 건강 요약 행');
  assert.match(gynRow.textContent, /2건/);
  await tap(gynRow);
  const sheet = document.querySelector('[data-record-sheet="여성 건강"]');
  assert.ok(sheet, '과별 진료 기록 팝업 열림');
  assert.deepEqual([...sheet.querySelectorAll('[data-record-month-group]')].map(g => g.getAttribute('data-record-month-group')), ['2026년 12월']);
  assert.deepEqual([...sheet.querySelectorAll('[data-record-item]')].map(b => b.getAttribute('data-record-item')), ['r1', 'r2']);
  await tap(byText('기록 팝업 닫기'));
  assert.equal(document.querySelector('[data-record-sheet]'), null, '팝업 닫힘');

  // ── 3) 기본 건강 정보 수정: 과거 복용약·영양제·예방접종 편집 → 저장 ──
  await tap(byText('기본 건강 정보 수정하기'));
  assert.match(text(), /어느 진료과를 가더라도/, '기본 건강 정보 오버레이');
  assert.ok(document.querySelector('input[placeholder="예: 갑상선 저하증 - 씬지로이드 (2년)"]'), '과거 장기복용 약 입력칸');
  const suppInput = document.querySelector('input[placeholder="예: 유산균, 비타민D, 오메가3"]');
  assert.ok(suppInput, '자주 먹는 영양제 입력칸');
  const vaccInput = document.querySelector('input[placeholder="예: 가다실9 접종, 독감"]');
  assert.ok(vaccInput, '예방접종 이력 입력칸');

  await act(async () => {setInput(suppInput, '오메가3');});
  await tap(suppInput.parentElement.querySelector('button'));
  await act(async () => {setInput(vaccInput, '독감');});
  await tap(vaccInput.parentElement.querySelector('button'));
  assert.match(text(), /오메가3/, '영양제 칩 추가');
  assert.match(text(), /독감/, '예방접종 칩 추가');

  await tap(byText('저장하기'));
  await settle(60);
  assert.match(text(), /저장이 완료됐어요/, '기본 건강 정보 저장 완료 스낵바');
  let last = supabaseState.upserts[supabaseState.upserts.length - 1].payload;
  assert.deepEqual(last.supplements, ['유산균', '오메가3'], '영양제 저장');
  assert.deepEqual(last.vaccinations, ['가다실9 접종', '독감'], '예방접종 저장');
  assert.deepEqual(last.past_medications, ['갑상선 저하증 - 씬지로이드 (2년)'], '과거 장기복용 약 유지');
  assert.deepEqual(last.specialty_cards, {'치과·교정': ['임플란트 개수']}, '과별 카드 유지');
  assert.deepEqual(JSON.parse(window.localStorage.getItem('healstory.health_card.ext.test-user-id')).supplements, ['유산균', '오메가3'], '확장 필드 사용자별 백업');
  assert.match(document.querySelector('[data-hc-section="basic"]').textContent, /오메가3/, '건강카드에 새 영양제 표시');
  assert.match(document.querySelector('[data-hc-section="basic"]').textContent, /독감/, '건강카드에 새 예방접종 표시');

  // ── 4) 과별 건강카드: 새 과 선택 → 추천 칩·직접 입력 추가 → 저장 ──
  await tap(byText('+ 과별 카드 추가·편집'));
  assert.ok(document.querySelector('[data-specialty-sheet]'), '과별 건강카드 시트 열림');
  assert.equal(document.querySelector('[data-specialty-sheet]').getAttribute('role'), 'dialog');
  const specRoot = document.querySelector('[data-specialty-sheet-root]');
  const specSheet = document.querySelector('[data-specialty-sheet]');
  assert.equal(specRoot.style.display, 'flex', '과별 카드 시트 루트 flex 중앙 정렬');
  assert.equal(specRoot.style.justifyContent, 'center');
  assert.equal(specRoot.style.alignItems, 'flex-end');
  assert.equal(specSheet.style.position, 'relative', '과별 카드 시트 본체는 flex 아이템');
  assert.equal(specSheet.style.maxWidth, 'var(--app-max-w)');
  assert.equal(specSheet.style.boxSizing, 'border-box');
  assert.doesNotMatch(specSheet.getAttribute('style') || '', /translateX/, 'left 50% translateX 오프셋 없음');
  assert.ok(document.querySelector('[data-specialty-option="여성 건강"]'), '여성 건강 과 선택 칩');
  assert.ok(document.querySelector('[data-specialty-option="치과·교정"]'), '치과·교정 과 선택 칩');
  await tap(document.querySelector('[data-specialty-option="여성 건강"]'));
  assert.equal(document.querySelector('[data-specialty-option="여성 건강"]').getAttribute('aria-pressed'), 'true', '선택된 과 표시');
  // 추천 칩(가다실 접종·피임약 장기복용 이력)
  const hintVacc = document.querySelector('[data-specialty-hint="가다실 접종"]');
  assert.ok(hintVacc, '여성 건강 추천 칩: 가다실 접종');
  assert.ok(document.querySelector('[data-specialty-hint="피임약 장기복용 이력"]'), '여성 건강 추천 칩: 피임약 장기복용 이력');
  await tap(hintVacc);
  const specInput = document.querySelector('[data-specialty-input]');
  assert.ok(specInput, '과별 항목 입력칸');
  await act(async () => {setInput(specInput, '피임약 장기복용 이력');});
  await tap(document.querySelector('[data-specialty-add]'));
  assert.ok(document.querySelector('[data-specialty-draft-item="가다실 접종"]'), '추천 칩으로 추가됨');
  assert.ok(document.querySelector('[data-specialty-draft-item="피임약 장기복용 이력"]'), '직접 입력으로 추가됨');

  const sheetSave = [...document.querySelectorAll('[data-specialty-sheet] button')].find(b => (b.textContent || '').trim() === '저장하기');
  await tap(sheetSave);
  await settle(60);
  assert.equal(document.querySelector('[data-specialty-sheet]'), null, '저장 후 시트 닫힘');
  last = supabaseState.upserts[supabaseState.upserts.length - 1].payload;
  assert.deepEqual(last.specialty_cards, {
    '치과·교정': ['임플란트 개수'],
    '여성 건강': ['가다실 접종', '피임약 장기복용 이력'],
  }, '과별 건강카드 저장');
  assert.ok(document.querySelector('[data-specialty-card="여성 건강"]'), '메인 화면에 여성 건강 카드 표시');
  assert.match(document.querySelector('[data-specialty-card="여성 건강"]').textContent, /피임약 장기복용 이력/);
  assert.match(document.querySelector('[data-hc-section="specialty"]').textContent, /2개 과/, '과별 카드 개수 배지');

  // ── 5) 과별 건강카드 편집: 항목 삭제 → 저장 ──
  await tap(document.querySelector('[data-specialty-edit="여성 건강"]'));
  assert.ok(document.querySelector('[data-specialty-sheet]'), '편집 시트 열림');
  const removeBtn = document.querySelector('[data-specialty-sheet] button[aria-label="가다실 접종 삭제"]');
  assert.ok(removeBtn, '항목 삭제 버튼');
  await tap(removeBtn);
  assert.equal(document.querySelector('[data-specialty-draft-item="가다실 접종"]'), null, '삭제 즉시 목록에서 빠짐');
  assert.ok(document.querySelector('[data-specialty-draft-item="피임약 장기복용 이력"]'), '남은 항목 유지');
  const editSave = [...document.querySelectorAll('[data-specialty-sheet] button')].find(b => (b.textContent || '').trim() === '저장하기');
  await tap(editSave);
  await settle(60);
  last = supabaseState.upserts[supabaseState.upserts.length - 1].payload;
  assert.deepEqual(last.specialty_cards, {
    '치과·교정': ['임플란트 개수'],
    '여성 건강': ['피임약 장기복용 이력'],
  }, '삭제 후 저장');

  // ── 6) 직접 과 추가: 안과 → 항목 추가 → 저장 ──
  await tap(byText('+ 과별 카드 추가·편집'));
  const customInput = document.querySelector('input[aria-label="다른 과 직접 입력"]');
  await act(async () => {setInput(customInput, '안과');});
  await tap(byText('과 추가'));
  assert.equal(document.querySelector('[data-specialty-option="안과"]').getAttribute('aria-pressed'), 'true', '직접 추가한 과 선택');
  const eyeInput = document.querySelector('[data-specialty-input]');
  await act(async () => {setInput(eyeInput, '라식 수술 (2024)');});
  await tap(document.querySelector('[data-specialty-add]'));
  const eyeSave = [...document.querySelectorAll('[data-specialty-sheet] button')].find(b => (b.textContent || '').trim() === '저장하기');
  await tap(eyeSave);
  await settle(60);
  last = supabaseState.upserts[supabaseState.upserts.length - 1].payload;
  assert.deepEqual(last.specialty_cards['안과'], ['라식 수술 (2024)'], '직접 추가한 과 저장');
  assert.ok(document.querySelector('[data-specialty-card="안과"]'), '메인 화면에 안과 카드 표시');

  await act(async () => {reactRoot.unmount();});
  console.log('PASS: 건강카드 3단 구조 UI — 기본 확장 편집 저장, 과별 카드 추가·삭제·직접 과·저장, 내 진료 기록 과별 팝업');
  process.exit(0);
})().catch(e => {console.error(e); process.exit(1);});
