// 복용약 루틴/간헐 추출 → 미리보기 '복용약 카드에 추가할까요?' UI → 건강카드 저장·표시 UI 통합 테스트
// (jsdom + React + supabase/fetch 모킹, 기기 저장 모드)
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

// ── supabase mock ──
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

// ── /api/chat fetch mock ──
const chatCalls = [];
let chatResponder = null;
global.fetch = async (url, init) => {
  const body = init && init.body ? JSON.parse(init.body) : null;
  if (String(url).includes('/api/chat')) {
    chatCalls.push({url: String(url), body});
    const payload = chatResponder ? chatResponder(body, chatCalls.length - 1) : {intent: 'single', summary: null, items: [], extracted: null, missing: [], question: '조금 더 알려주세요.', new_medications: []};
    return {ok: true, status: 200, json: async () => payload};
  }
  throw new Error('unexpected fetch ' + url);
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
const med = loadFile(path.join(root, 'src/lib/medication.ts'));

// ── helpers ──
const REC_KEY = 'onrecord.entries.v1';
const HC_KEY = 'healstory.health_card';
function text() {return document.body.textContent || '';}
function allButtons() {return [...document.querySelectorAll('button')];}
function byLabel(label) {return allButtons().find(b => b.getAttribute('aria-label') === label);}
function byText(label) {return allButtons().find(b => (b.textContent || '').trim() === label);}
function click(el) {assert.ok(el, '요소를 찾을 수 없음'); el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));}
async function settle(ms = 30) {await act(async () => {await new Promise(r => setTimeout(r, ms));});}
async function tap(el) {await act(async () => {click(el);}); await settle();}
function recordsInStorage() {return JSON.parse(window.localStorage.getItem(REC_KEY) || '[]');}
function healthCardInStorage() {return JSON.parse(window.localStorage.getItem(HC_KEY) || 'null');}
function setRecords(recs) {window.localStorage.setItem(REC_KEY, JSON.stringify(recs));}
function setHealthCard(card) {window.localStorage.setItem(HC_KEY, JSON.stringify(card));}
function record(over = {}) {
  return {id: 'r1', date: '2026-12-01', dateNote: '', category: '일상·증상', title: '두통', hospital: '', body: '두통', original: '두통', cost: '', planned: false, photos: [], ...over};
}
function medRow(name) {return document.querySelector(`[data-med-suggestion="${name}"]`);}
function medFreqBtn(name) {return medRow(name)?.querySelector('[data-med-freq]');}
function medAddBtn(name) {return medRow(name)?.querySelector(`button[aria-label="${name} 복용약에 추가"]`);}
async function sendMessage(value) {
  const ta = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
  assert.ok(ta, '채팅 입력창');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  await act(async () => {setter.call(ta, value); ta.dispatchEvent(new window.Event('input', {bubbles: true}));});
  const send = allButtons().find(b => b.getAttribute('aria-label') === '전송');
  assert.ok(send, '전송 버튼');
  await act(async () => {send.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));});
  await settle(80);
}
function confirmSave() {
  const confirm = allButtons().filter(b => (b.textContent || '').trim() === '기록하기' && !b.getAttribute('aria-label')).pop();
  assert.ok(confirm, '미리보기 기록하기 버튼');
  return confirm;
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
  chatCalls.length = 0;
  chatResponder = null;
}
function deviceMode() {
  window.localStorage.setItem('storage_mode', 'device');
  window.localStorage.setItem('healstory.first_run.done', '1');
}

(async () => {
  // ════════════════════════════════════════════════════════════
  // 0) 순수 함수 — parseNewMedications/format/append (문자열 호환 포함)
  // ════════════════════════════════════════════════════════════
  assert.deepEqual(med.parseNewMedications([{name: '혈압약', frequency: 'routine'}, {name: '타이레놀', frequency: 'occasional'}]), [
    {name: '혈압약', frequency: 'routine'}, {name: '타이레놀', frequency: 'occasional'},
  ]);
  assert.deepEqual(med.parseNewMedications(['혈압약', '타이레놀', '[간헐] 부루펜', '유산균(루틴)']), [
    {name: '혈압약', frequency: 'routine'}, {name: '타이레놀', frequency: 'occasional'},
    {name: '부루펜', frequency: 'occasional'}, {name: '유산균', frequency: 'routine'},
  ], '구버전 문자열 배열 호환');
  assert.deepEqual(med.parseNewMedications(undefined), []);
  assert.equal(med.formatMedicationEntry({name: '혈압약', frequency: 'routine'}), '[루틴] 혈압약');
  assert.equal(med.formatMedicationEntry({name: '타이레놀', frequency: 'occasional'}), '[간헐] 타이레놀');
  assert.deepEqual(med.parseMedicationEntry('[간헐] 타이레놀'), {tag: 'occasional', label: '간헐', name: '타이레놀'});
  assert.deepEqual(med.parseMedicationEntry('고혈압약'), {tag: null, label: null, name: '고혈압약'});
  assert.equal(med.isMedNameInCard('혈압약', ['[루틴] 혈압약']), true);
  assert.equal(med.isMedNameInCard('타이레놀', ['[루틴] 혈압약']), false);
  assert.equal(med.appendMedicationNote('내과 방문', [{name: '혈압약', frequency: 'routine'}]), '내과 방문\n[복용약] 혈압약(루틴)');
  assert.equal(med.appendMedicationNote('두통으로 타이레놀 복용', [{name: '타이레놀', frequency: 'occasional'}]), '두통으로 타이레놀 복용', '이미 언급된 약은 중복 추가 안 함');

  // ════════════════════════════════════════════════════════════
  // 1) 루틴/간헐 약 추출 → 미리보기 배지·토글·추가 → 기록 body·건강카드 저장 → 건강카드 탭·기본 건강 정보 표시
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  setRecords([record()]);
  setHealthCard({medications: ['[루틴] 갑상선약', '고혈압약'], allergies: [], conditions: [], familyHistory: []});
  chatResponder = () => ({
    intent: 'single', summary: null, items: [],
    extracted: {date: '2026-12-19', date_note: null, category: '일상·증상', title: '혈압약 처방', hospital: '온유내과', body: '내과 방문', cost: null, planned: false},
    missing: [], question: null,
    new_medications: [
      {name: '혈압약', frequency: 'routine'},
      {name: '타이레놀', frequency: 'occasional'},
      {name: '갑상선약', frequency: 'routine'},
      {name: '부루펜', frequency: 'occasional'},
    ],
  });
  await mount();
  await tap(byLabel('기록하기'));
  await sendMessage('매일 먹는 혈압약 처방받았고 두통 있어서 타이레놀 먹었어요');

  assert.equal(chatCalls.length, 1, '/api/chat 1회 호출');
  assert.match(text(), /이렇게 기록할까요\?/, '미리보기 표시');
  assert.match(text(), /복용약 카드에 추가할까요\?/, '복용약 카드 추가 제안 영역');
  assert.ok(document.querySelector('[data-med-suggestion-box]'), '제안 영역');

  // 카드에 이미 있는 약(갑상선약)은 제안에서 제외
  assert.ok(medRow('혈압약'), '혈압약 제안');
  assert.ok(medRow('타이레놀'), '타이레놀 제안');
  assert.ok(medRow('부루펜'), '부루펜 제안');
  assert.equal(medRow('갑상선약'), null, '이미 건강카드에 있는 약은 제안에서 숨김');

  // [루틴]/[간헐] 배지
  assert.equal(medFreqBtn('혈압약').getAttribute('data-med-freq'), 'routine');
  assert.equal((medFreqBtn('혈압약').textContent || '').trim(), '[루틴]', '루틴 배지');
  assert.equal(medFreqBtn('타이레놀').getAttribute('data-med-freq'), 'occasional');
  assert.equal((medFreqBtn('타이레놀').textContent || '').trim(), '[간헐]', '간헐 배지');
  assert.match(medFreqBtn('혈압약').getAttribute('aria-label'), /혈압약 복용 유형 루틴, 눌러서 변경/);

  // 배지 탭 → [루틴] ↔ [간헐] 토글
  await tap(medFreqBtn('혈압약'));
  assert.equal(medFreqBtn('혈압약').getAttribute('data-med-freq'), 'occasional', '루틴 → 간헐');
  assert.equal((medFreqBtn('혈압약').textContent || '').trim(), '[간헐]');
  await tap(medFreqBtn('혈압약'));
  assert.equal(medFreqBtn('혈압약').getAttribute('data-med-freq'), 'routine', '간헐 → 루틴 복귀');
  // 부루펜은 [간헐] → [루틴]으로 바꿔 두고 추가하지 않음(기록 body 반영 확인용)
  await tap(medFreqBtn('부루펜'));
  assert.equal(medFreqBtn('부루펜').getAttribute('data-med-freq'), 'routine');

  // '추가' → healthCard.medications 에 "[루틴] 혈압약" / "[간헐] 타이레놀" 저장
  await tap(medAddBtn('혈압약'));
  assert.deepEqual(healthCardInStorage().medications, ['[루틴] 갑상선약', '고혈압약', '[루틴] 혈압약'], '[루틴] 혈압약 저장');
  assert.equal(medRow('혈압약'), null, '추가한 약은 제안에서 사라짐');
  assert.match(text(), /\[루틴\] 혈압약을\(를\) 복용약에 추가했어요\./, '추가 스낵바');
  await tap(medAddBtn('타이레놀'));
  assert.deepEqual(healthCardInStorage().medications, ['[루틴] 갑상선약', '고혈압약', '[루틴] 혈압약', '[간헐] 타이레놀'], '[간헐] 타이레놀 저장');
  assert.ok(medRow('부루펜'), '부루펜 제안은 남아 있음');

  // 기록 저장 → body 에 [복용약] 줄(토글한 빈도 반영)
  await tap(confirmSave());
  assert.match(text(), /기록을 저장했어요!/, '저장 스낵바');
  const saved = recordsInStorage().filter(r => r.title === '혈압약 처방')[0];
  assert.ok(saved, '새 기록 저장됨');
  assert.equal(saved.body, '내과 방문\n[복용약] 혈압약(루틴), 타이레놀(간헐), 갑상선약(루틴), 부루펜(루틴)', '기록 body에 [복용약] 줄과 토글 반영 빈도');

  // 건강카드 탭 — [루틴]/[간헐] 배지로 표시
  await tap(byLabel('건강카드'));
  const chips = [...document.querySelectorAll('[data-med-chip]')];
  const chipOf = (name) => chips.find(c => (c.textContent || '').replace(/\[(루틴|간헐)\]/g, '').trim() === name);
  assert.ok(chipOf('혈압약'), '건강카드에 혈압약 칩');
  assert.equal(chipOf('혈압약').getAttribute('data-med-chip'), 'routine');
  assert.ok(chipOf('혈압약').querySelector('[data-med-badge="routine"]'), '혈압약 [루틴] 배지');
  assert.equal((chipOf('혈압약').querySelector('[data-med-badge]').textContent || '').trim(), '[루틴]');
  assert.ok(chipOf('타이레놀').querySelector('[data-med-badge="occasional"]'), '타이레놀 [간헐] 배지');
  assert.equal((chipOf('타이레놀').querySelector('[data-med-badge]').textContent || '').trim(), '[간헐]');
  assert.equal(chipOf('고혈압약').getAttribute('data-med-chip'), 'none', '접두사 없는 기존 약은 그대로 표시');
  assert.equal(chipOf('고혈압약').querySelector('[data-med-badge]'), null);
  assert.equal(chipOf('갑상선약').getAttribute('data-med-chip'), 'routine');

  // 기본 건강 정보 화면 — 배지 + 이름으로 표시
  await tap(allButtons().find(b => (b.textContent || '').trim() === '기본 건강 정보 수정하기'));
  assert.match(text(), /기본 건강 정보/, '기본 건강 정보 화면');
  const editBadges = [...document.querySelectorAll('[data-med-badge]')];
  assert.ok(editBadges.some(b => b.getAttribute('data-med-badge') === 'routine' && (b.textContent || '').includes('[루틴]')), '수정 화면 [루틴] 배지');
  assert.ok(editBadges.some(b => b.getAttribute('data-med-badge') === 'occasional' && (b.textContent || '').includes('[간헐]')), '수정 화면 [간헐] 배지');
  assert.ok(byLabel('[간헐] 타이레놀 삭제'), '수정 화면 삭제 버튼 라벨 유지');
  await tap(byLabel('뒤로가기'));
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 2) 구버전 문자열 배열 응답도 안전하게 파싱 + body 자동 [복용약] 보강
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  setRecords([record()]);
  setHealthCard({medications: [], allergies: [], conditions: [], familyHistory: []});
  chatResponder = () => ({
    intent: 'single', summary: null, items: [],
    extracted: {date: '2026-12-19', date_note: null, category: '일상·증상', title: '두통 진료', hospital: '내과', body: null, cost: null, planned: false},
    missing: [], question: null,
    new_medications: ['혈압약', '[간헐] 타이레놀'],
  });
  await mount();
  await tap(byLabel('기록하기'));
  await sendMessage('혈압약 얘기');
  assert.ok(medRow('혈압약'), '문자열 배열도 제안으로 표시');
  assert.equal(medFreqBtn('혈압약').getAttribute('data-med-freq'), 'routine');
  assert.equal(medFreqBtn('타이레놀').getAttribute('data-med-freq'), 'occasional');
  await tap(confirmSave());
  const saved2 = recordsInStorage().filter(r => r.title === '두통 진료')[0];
  assert.equal(saved2.body, '[복용약] 혈압약(루틴), 타이레놀(간헐)', 'body가 비어 있으면 [복용약] 줄만 남김');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 3) body에 이미 약 이름이 있으면 [복용약] 줄을 중복으로 붙이지 않는다 + '괜찮아요'로 제안 닫기
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  setRecords([record()]);
  setHealthCard({medications: [], allergies: [], conditions: [], familyHistory: []});
  chatResponder = () => ({
    intent: 'single', summary: null, items: [],
    extracted: {date: '2026-12-19', date_note: null, category: '일상·증상', title: '두통', hospital: '', body: '두통으로 타이레놀 복용', cost: null, planned: false},
    missing: [], question: null,
    new_medications: [{name: '타이레놀', frequency: 'occasional'}],
  });
  await mount();
  await tap(byLabel('기록하기'));
  await sendMessage('두통 있어서 타이레놀 먹음');
  assert.ok(medRow('타이레놀'));
  await tap(byText('괜찮아요'));
  assert.equal(document.querySelector('[data-med-suggestion-box]'), null, '괜찮아요 → 제안 영역 닫힘');
  await tap(confirmSave());
  const saved3 = recordsInStorage().filter(r => r.title === '두통' && r.body.includes('타이레놀'))[0];
  assert.equal(saved3.body, '두통으로 타이레놀 복용', '이미 약 이름이 있으면 [복용약] 줄 추가 안 함');
  assert.deepEqual(healthCardInStorage().medications, [], '괜찮아요로 건강카드에는 추가되지 않음');
  await unmount();

  console.log('PASS: medicationUi — 루틴/간헐 약 추출 제안([루틴]/[간헐] 배지·토글·추가·괜찮아요), 기록 body [복용약] 줄, 건강카드 medications 저장, 건강카드 탭·기본 건강 정보 배지 표시, 구버전 문자열 배열 호환');
})().catch(e => {console.error(e); process.exit(1);});
