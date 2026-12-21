// 채팅 스타터 칩 문구·past 모드 진입, 당일 예정 검사 '검사결과 기록하기' 버튼, 결과 저장 시 기존 예정 기록 업데이트 UI 통합 테스트
// (jsdom + React + supabase/fetch 모킹)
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

// ── helpers ──
const REC_KEY = 'onrecord.entries.v1';
function text() {return document.body.textContent || '';}
function allButtons() {return [...document.querySelectorAll('button')];}
function byLabel(label) {return allButtons().find(b => b.getAttribute('aria-label') === label);}
function byText(label) {return allButtons().find(b => (b.textContent || '').trim() === label);}
function click(el) {assert.ok(el, '요소를 찾을 수 없음'); el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));}
async function settle(ms = 30) {await act(async () => {await new Promise(r => setTimeout(r, ms));});}
async function tap(el) {await act(async () => {click(el);}); await settle();}
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function shiftDate(isoStr, days) {
  const d = new Date(isoStr + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dowOf(isoStr) {return new Date(isoStr + 'T12:00:00').getDay();}
function examButton() {return document.querySelector('[data-exam-result-button]');}
function weeklyDayButtons() {
  // jsdom은 flex:1을 'flex: 1 1 0%'로 정규화한다. 주간 날짜 버튼은 세로 stretch, GNB 탭은 center.
  return allButtons().filter(b => b.style.flexGrow === '1' && b.style.flexDirection === 'column' && b.style.alignItems === 'stretch');
}
function recordsInStorage() {return JSON.parse(window.localStorage.getItem(REC_KEY) || '[]');}
function setRecords(recs) {window.localStorage.setItem(REC_KEY, JSON.stringify(recs));}
async function sendMessage(value) {
  const ta = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
  assert.ok(ta, '채팅 입력창');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  await act(async () => {setter.call(ta, value); ta.dispatchEvent(new window.Event('input', {bubbles: true}));});
  const send = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === '전송');
  assert.ok(send, '전송 버튼');
  await act(async () => {send.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));});
  await settle(80);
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
function record(over = {}) {
  return {
    id: 'r1', date: todayStr(), dateNote: '', category: '일상·증상', title: '두통', hospital: '', body: '두통',
    original: '두통', cost: '', planned: false, photos: [], ...over,
  };
}

(async () => {
  const today = todayStr();

  // ════════════════════════════════════════════════════════════
  // 1) 채팅 스타터 칩 — 새 문구 4개 + '예전에 다녀온 진료 추가하기'는 past 모드로 진입
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  setRecords([record()]);
  chatResponder = (body) => body.mode === 'past'
    ? {intent: 'single', summary: null, items: [], extracted: null, missing: [], question: '언제쯤 다녀오셨나요?', new_medications: []}
    : {intent: 'single', summary: null, items: [], extracted: null, missing: [], question: '어떤 진료였는지 알려주세요.', new_medications: []};
  await mount();
  await tap(byLabel('기록하기'));
  const chips = ['진료를 다녀왔어요', '예전에 다녀온 진료 추가하기', '검사 예약이 있어요', '저장된 내 기록 요약해줘'];
  for (const chip of chips) {
    assert.ok(byText(chip), `스타터 칩 표시: ${chip}`);
    assert.equal(byText(chip).style.height, '48px', `스타터 칩 터치 영역 48px: ${chip}`);
  }
  assert.doesNotMatch(text(), /지난 기록을 정리할래요/, '이전 문구 제거');
  assert.doesNotMatch(text(), /지난 기록 요약해줘/, '이전 문구 제거');

  // '예전에 다녀온 진료 추가하기' → past 모드 + 기존 past 분기 메시지
  await tap(byText('예전에 다녀온 진료 추가하기'));
  assert.equal(chatCalls.length, 1, '/api/chat 1회 호출');
  assert.equal(chatCalls[0].url, '/api/chat');
  assert.equal(chatCalls[0].body.mode, 'past', 'past 모드로 요청');
  assert.equal(chatCalls[0].body.messages[chatCalls[0].body.messages.length - 1].content, '예전에 다녀온 진료를 추가로 기록하고 싶어요. 질문해줘.', 'past 진입 메시지');
  assert.match(text(), /언제쯤 다녀오셨나요\?/, 'AI 질문 표시');
  // 대화가 이어져도 past 모드 유지
  await sendMessage('2022년 겨울쯤이에요');
  assert.equal(chatCalls.length, 2);
  assert.equal(chatCalls[1].body.mode, 'past', '후속 답변도 past 모드 유지');
  assert.ok(chatCalls[1].body.messages.some(m => m.content === '2022년 겨울쯤이에요'));
  await tap(byLabel('뒤로가기'));
  // 채팅 세션 유지 — 다시 열면 떠나기 전 past 대화가 그대로 이어진다(저장/새 주제 전까지).
  await tap(byLabel('기록하기'));
  assert.match(text(), /언제쯤 다녀오셨나요\?/, '다시 열어도 past 대화가 유지된다');
  await tap(byLabel('뒤로가기'));
  await unmount();

  // 저장된 세션이 없는 새 시작에서 다른 칩은 record 모드로 그대로 전송
  reset(); deviceMode(); setRecords([record()]);
  chatResponder = (body) => ({intent: 'single', summary: null, items: [], extracted: null, missing: [], question: body.mode === 'past' ? '언제쯤 다녀오셨나요?' : '어떤 진료였는지 알려주세요.', new_medications: []});
  await mount();
  await tap(byLabel('기록하기'));
  await tap(byText('검사 예약이 있어요'));
  assert.equal(chatCalls.length, 1);
  assert.equal(chatCalls[0].body.mode, 'record', '일반 칩은 record 모드');
  assert.equal(chatCalls[0].body.messages[chatCalls[0].body.messages.length - 1].content, '검사 예약이 있어요');
  await tap(byLabel('뒤로가기'));
  await unmount();

  reset(); deviceMode(); setRecords([record()]);
  chatResponder = (body) => ({intent: 'single', summary: null, items: [], extracted: null, missing: [], question: body.mode === 'past' ? '언제쯤 다녀오셨나요?' : '어떤 진료였는지 알려주세요.', new_medications: []});
  await mount();
  await tap(byLabel('기록하기'));
  await tap(byText('저장된 내 기록 요약해줘'));
  assert.equal(chatCalls.length, 1);
  assert.equal(chatCalls[0].body.mode, 'record');
  assert.equal(chatCalls[0].body.messages[chatCalls[0].body.messages.length - 1].content, '저장된 내 기록 요약해줘');
  await tap(byLabel('뒤로가기'));
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 2) '검사결과 기록하기' 버튼 노출 조건
  // ════════════════════════════════════════════════════════════
  const dow = dowOf(today);
  // 같은 주 안의 오늘이 아닌 날짜 (일요일이 오늘이면 월요일, 아니면 이번 주 일요일)
  const otherDate = dow === 0 ? shiftDate(today, 1) : shiftDate(today, -dow);
  assert.notEqual(otherDate, today);

  reset();
  deviceMode();
  setRecords([
    record({id: 'exam-today', date: today, category: '검사·치료', title: '갑상선 초음파 검사', hospital: '온유내과', body: '결과지 받으면 이 기록에 첨부하기', original: '내일 갑상선 초음파 검사 예약했어', planned: true}),
    record({id: 'done-today', date: today, category: '일상·증상', title: '두통', planned: false}),
    record({id: 'exam-other', date: otherDate, category: '검사·치료', title: '혈액검사 예정', planned: true}),
  ]);
  await mount();

  // 오늘 선택 상태 — 버튼 노출
  const btn = examButton();
  assert.ok(btn, '당일 예정 검사 기록이 있으면 검사결과 기록하기 버튼 노출');
  assert.match(btn.textContent, /검사결과 기록하기/);
  assert.equal(btn.getAttribute('aria-label'), '검사결과 기록하기');
  assert.equal(btn.style.height, '48px', '터치 영역 48px');
  const btnStyle = btn.getAttribute('style') || '';
  assert.match(btnStyle, /background-color:\s*var\(--color-primary-soft\)/, 'primary-soft 배경 토큰');
  assert.match(btnStyle, /border:\s*1px solid var\(--color-primary\)/, 'primary 테두리 토큰');
  assert.match(btnStyle, /border-radius:\s*var\(--radius-md\)/, 'radius md 토큰');
  assert.match(btnStyle, /font-size:\s*16px/, '버튼 글씨 16px');
  assert.match(btn.textContent, /biotech/, '검사 아이콘');

  // 위치: '오늘의 기록' 카드 목록 아래, SectionDivider(다가오는 일정 위) 앞
  const cardEl = [...document.querySelectorAll('[role="button"]')].find(el => (el.textContent || '').includes('갑상선 초음파 검사'));
  assert.ok(cardEl, '오늘의 기록 카드');
  const upcomingLabel = [...document.querySelectorAll('span')].find(el => (el.textContent || '').trim() === '다가오는 일정');
  assert.ok(upcomingLabel, '다가오는 일정 섹션');
  assert.ok(cardEl.compareDocumentPosition(btn) & Node.DOCUMENT_POSITION_FOLLOWING, '카드 목록 아래에 버튼');
  assert.ok(btn.compareDocumentPosition(upcomingLabel) & Node.DOCUMENT_POSITION_FOLLOWING, 'SectionDivider 다가오는 일정 위에 버튼');

  // 다른 날짜 선택 시 미노출 (그 날짜에도 검사 예정 기록이 있어도 오늘이 아니면 숨김)
  const weekBtns = weeklyDayButtons();
  assert.equal(weekBtns.length, 7, '주간 날짜 버튼 7개');
  const otherDayNum = String(Number(otherDate.split('-')[2]));
  const otherBtn = weekBtns.find(b => (b.textContent || '').trim().startsWith(otherDayNum));
  assert.ok(otherBtn, '다른 날짜 버튼');
  await tap(otherBtn);
  assert.equal(examButton(), null, '오늘이 아닌 날짜를 선택하면 버튼 미노출');
  // 오늘 다시 선택 → 노출
  const todayBtn = weekBtns.find(b => (b.textContent || '').trim().startsWith(String(Number(today.split('-')[2]))));
  assert.ok(todayBtn, '오늘 날짜 버튼');
  await tap(todayBtn);
  assert.ok(examButton(), '오늘 선택 시 버튼 다시 노출');
  await unmount();

  // 비검사 예정 기록만 있거나, 검사 기록이 다녀온 기록이면 미노출
  reset();
  deviceMode();
  setRecords([
    record({id: 'plan-1', date: today, category: '일상·증상', title: '내과 진료 예약', hospital: '내과', body: '감기약 상담', planned: true}),
    record({id: 'done-exam', date: today, category: '검사·치료', title: '피검사 완료', planned: false}),
  ]);
  await mount();
  assert.equal(examButton(), null, '비검사 예정/완료 기록만 있으면 버튼 미노출');
  await unmount();

  // 카테고리가 검사·치료가 아니어도 제목·본문에 검사/검진이 있고 예정이면 노출
  reset();
  deviceMode();
  setRecords([record({id: 'exam-title', date: today, category: '갑상선·내분비', title: '갑상선 초음파 검사', body: '', planned: true})]);
  await mount();
  assert.ok(examButton(), '카테고리가 검사·치료가 아니어도 제목에 검사/검진이 있는 예정 기록이면 버튼 노출');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 3) 버튼 클릭 → 검사 결과 채팅 진입(첫 안내 메시지) → 입력·저장 시 기존 예정 기록(r.id)을 업데이트
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  const baseExam = record({
    id: 'exam-today', date: today, category: '검사·치료', title: '갑상선 초음파 검사', hospital: '온유내과',
    body: '결과지 받으면 이 기록에 첨부하기', original: '내일 갑상선 초음파 검사 예약했어', planned: true, photos: [],
  });
  setRecords([baseExam, record({id: 'done-today', date: today, category: '일상·증상', title: '두통', planned: false})]);
  chatResponder = () => ({
    intent: 'single', summary: null, items: [],
    extracted: {
      date: null, date_note: null, category: '검사·치료', title: '갑상선 초음파 결과', hospital: '온유내과',
      body: '결절이 줄었고 정상 범위라고 하셨어요.', cost: '12000', planned: false,
    },
    missing: [], question: null, new_medications: [],
  });
  await mount();

  // 버튼 클릭 → 채팅 열림 + 첫 안내 메시지
  await tap(examButton());
  const GUIDE = '오늘 예정된 [갑상선 초음파 검사] 검사 결과는 어땠나요? 결과나 의사 선생님 말씀을 편하게 적어주세요.';
  assert.match(text(), /오늘 예정된 \[갑상선 초음파 검사\] 검사 결과는 어땠나요\? 결과나 의사 선생님 말씀을 편하게 적어주세요\./, '첫 안내 메시지 표시');
  assert.ok(document.querySelector('[data-exam-result-guide]'), '검사 결과 안내 말풍선');
  assert.ok(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), '채팅 입력창 열림');
  assert.equal(byText('진료를 다녀왔어요'), undefined, '검사 결과 채팅에서는 일반 스타터 칩 숨김');

  // 저장 없이 닫으면 기존 예정 기록 그대로 + 다음 일반 채팅은 평소처럼
  await tap(byLabel('뒤로가기'));
  assert.equal(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), null, '채팅 닫힘');
  assert.equal(recordsInStorage()[0].planned, true, '닫기만 하면 예정 기록 유지');
  await tap(byLabel('기록하기'));
  assert.match(text(), /진료 내용을 편하게 말해줘요/, '일반 기록 채팅은 기본 안내');
  assert.ok(byText('예전에 다녀온 진료 추가하기'), '일반 채팅 스타터 칩 복귀');
  assert.doesNotMatch(text(), /오늘 예정된 \[/, '일반 채팅에서는 검사 안내 없음');
  await tap(byLabel('뒤로가기'));

  // 다시 버튼 클릭 → 결과 입력 → 저장
  await tap(examButton());
  assert.ok(text().includes(GUIDE), '다시 연 검사 결과 채팅에서도 첫 안내 메시지 표시');
  const RESULT_TEXT = '결절이 줄었고 정상이라고 하셨어요. 병원비는 12000원';
  await sendMessage(RESULT_TEXT);
  assert.equal(chatCalls.length, 1, '/api/chat 1회 호출');
  assert.equal(chatCalls[0].body.mode, 'record');
  assert.equal(chatCalls[0].body.messages.length, 1, '안내 말풍선은 API 대화에 보내지 않고 사용자 답변부터 전달');
  assert.equal(chatCalls[0].body.messages[0].role, 'user');
  assert.equal(chatCalls[0].body.messages[0].content, RESULT_TEXT);
  assert.ok(chatCalls[0].body.context.records.some(r => r.title === '갑상선 초음파 검사' && r.planned === true), '저장 기록 참고 데이터에 예정 검사 포함');
  // 미리보기 — 다녀온 진료로 전환된 상태
  assert.match(text(), /이렇게 기록할까요\?/, '미리보기 표시');
  assert.match(text(), /검사·치료 · 다녀온 진료/, '미리보기 상태가 다녀온 진료로 전환');
  assert.match(text(), /갑상선 초음파 결과/, '보완된 제목 표시');

  // 저장 확정
  const saveBtn = allButtons().find(b => (b.textContent || '').trim() === '기록하기' && !b.getAttribute('aria-label'));
  assert.ok(saveBtn, '미리보기 저장 버튼');
  await tap(saveBtn);
  await settle(60);

  assert.equal(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), null, '저장 후 채팅 닫힘');
  const saved = recordsInStorage();
  assert.equal(saved.length, 2, '중복 카드 없이 2건 유지');
  const updated = saved.find(r => r.id === 'exam-today');
  assert.ok(updated, '기존 예정 기록 id 유지');
  assert.equal(updated.planned, false, 'planned: false로 전환');
  assert.equal(updated.date, today, '날짜 유지');
  assert.equal(updated.category, '검사·치료');
  assert.equal(updated.title, '갑상선 초음파 결과', '제목 보완');
  assert.equal(updated.hospital, '온유내과');
  assert.equal(updated.cost, '12000', '비용 보완');
  assert.equal(updated.body, '결과지 받으면 이 기록에 첨부하기\n결절이 줄었고 정상 범위라고 하셨어요.', '기존 메모 + 결과 반영');
  assert.equal(updated.original, '내일 갑상선 초음파 검사 예약했어\n' + RESULT_TEXT, '원문 보존 + 결과 원문 추가');
  assert.equal(saved.filter(r => r.id !== 'exam-today').length, 1, '다른 기록은 그대로');
  assert.match(text(), /검사 결과를 기록했어요!/, '저장 완료 안내');
  // 완료 기록이 되어 버튼은 사라진다
  assert.equal(examButton(), null, '결과 저장 후 버튼 미노출');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 4) 여러 검사 예정 기록이 있으면 첫 번째를 대상으로 안내
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  setRecords([
    record({id: 'exam-a', date: today, category: '검사·치료', title: '피검사 예정', planned: true}),
    record({id: 'exam-b', date: today, category: '검사·치료', title: '초음파 예정', planned: true}),
  ]);
  await mount();
  await tap(examButton());
  assert.match(text(), /오늘 예정된 \[피검사 예정\] 검사 결과는 어땠나요\?/, '첫 번째 예정 검사가 대상');
  await tap(byLabel('뒤로가기'));
  await unmount();

  console.log('PASS: examResultUi — 스타터 칩 새 문구·past 모드 진입, 당일 예정 검사 결과 기록 버튼 노출/미노출, 클릭 시 채팅 문맥 진입 및 기존 예정 기록 업데이트');
})().catch(e => {console.error(e); process.exit(1);});
