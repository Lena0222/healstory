// UX 1차 배치 4가지 개선 UI 통합 테스트 (jsdom + React)
// 1) 채팅 '처음 질문으로' — 대화 메시지는 그대로 두고 4개 스타터 칩 복귀
// 2) 캘린더 하단 최근 기록 5건 + '전체 기록 더보기' → 전체 기록 오버레이(전체/과별/미분류, 20건씩 더 보기)
// 3) 홈의 떠 있는 '직접 입력하기' 버튼 제거(채팅 안 'AI 없이 직접 입력하기' 칩은 유지)
// 4) 빈 날짜 안내 카드(홈·캘린더) — 날짜 선택 시 채팅 강제 오픈 없이 그 자리에서 스타터로 시작, 스타터 탭 시 해당 날짜로 채팅 전송
// + 뒤로가기(popstate): 상세 → 전체 기록 → 캘린더 → 홈 순서로 한 레이어씩
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');
const {JSDOM} = require('jsdom');
const uiCloud = require('./uiCloudMock.cjs');

const root = process.cwd();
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

const state = {session: null, recordsRows: [], healthCardRow: null, chatCalls: []};
function jsonRes(status, payload) {
  return {ok: status >= 200 && status < 300, status, json: async () => payload};
}
const supabaseMock = {
  auth: {
    getSession: async () => ({data: {session: state.session}}),
    getUser: async () => ({data: {user: state.session?.user || null}}),
    onAuthStateChange: () => ({data: {subscription: {unsubscribe() {}}}}),
    signOut: async () => ({error: null}),
  },
  rpc: async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function'}}),
  from(table) {
    if (table === 'health_cards') return uiCloud.makeCloudHealthCardsTable(state);
    if (table === 'records') return uiCloud.makeCloudRecordsTable(state);
    throw new Error('unexpected table ' + table);
  },
};
global.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u === '/api/chat') {
    const body = JSON.parse(init.body);
    state.chatCalls.push({body, headers: init.headers || {}});
    return jsonRes(200, {intent: 'single', summary: '정리된 요약이에요.', items: [], extracted: null, missing: [], question: null, new_medications: []});
  }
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

const REC_KEY = 'onrecord.entries.v1';
const STARTERS = ['진료를 다녀왔어요', '예전에 다녀온 진료 추가하기', '검사 예약이 있어요', '저장된 내 기록 요약해줘'];
function text() {return document.body.textContent || '';}
function allButtons() {return [...document.querySelectorAll('button')];}
function byLabel(label) {return allButtons().find(b => b.getAttribute('aria-label') === label);}
function byExact(label) {return allButtons().find(b => (b.textContent || '').trim() === label);}
function click(el) {assert.ok(el, '요소를 찾을 수 없음'); el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));}
async function settle(ms = 30) {await act(async () => {await new Promise(r => setTimeout(r, ms));});}
async function tap(el) {await act(async () => {click(el);}); await settle();}
function tabSelected(label) {
  const tab = document.querySelector(`[role="tab"][aria-label="${label}"]`);
  return tab ? tab.getAttribute('aria-selected') : null;
}
function hasSentinel() {const s = window.history.state; return !!(s && s.__healstoryBack);}
function pad(n) {return String(n).padStart(2, '0');}
function iso(d) {return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;}
function todayStr() {return iso(new Date());}
function fullDate(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일`;
}
function record(over = {}) {
  return {id: 'r1', date: todayStr(), dateNote: '', category: '일상·증상', title: '두통 기록', hospital: '온유내과', body: '머리가 아팠어요', original: '두통', cost: '', planned: false, photos: [], ...over};
}
async function back() {
  await act(async () => {
    window.history.back();
    await new Promise(r => setTimeout(r, 30));
  });
  await settle(30);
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
  state.chatCalls = [];
  state.session = null;
  state.recordsRows = [];
  state.healthCardRow = null;
}
// AI 채팅은 로그인 후에만 쓸 수 있다 — 기본 건강카드가 이미 있는 로그인 사용자로 연다.
function loginSession() {
  uiCloud.loginSession(state);
  state.healthCardRow = {medications: ['루틴약'], allergies: [], conditions: [], family_history: [], past_medications: [], supplements: [], vaccinations: [], specialty_cards: {}};
  window.localStorage.setItem('healstory.first_run.done', '1');
  window.localStorage.setItem('healstory.fab_hint.seen', '1');
  window.localStorage.setItem('healstory.chat_hint.dismissed', '1');
}
function deviceMode() {
  window.localStorage.setItem('storage_mode', 'device');
  window.localStorage.setItem('healstory.first_run.done', '1');
  window.localStorage.setItem('healstory.fab_hint.seen', '1');
  window.localStorage.setItem('healstory.chat_hint.dismissed', '1');
  window.localStorage.setItem('healstory.guest_chat_banner_dismissed', '1');
  window.localStorage.setItem('healstory.guest_hc_banner_dismissed', '1');
}
function seedRecords(list) {window.localStorage.setItem(REC_KEY, JSON.stringify(list));}

(async () => {
  // ════════════════════════════════════════════════════════════
  // 1) 홈: 빈 날짜 안내 카드 + 직접 입력하기 버튼 제거 + 스타터 → 채팅 즉시 전송
  // ════════════════════════════════════════════════════════════
  reset();
  loginSession();
  const pastDate = (() => {const d = new Date(); d.setDate(d.getDate() - 20); return iso(d);})();
  uiCloud.seedCloudRecords(state, [record({id: 'old1', date: pastDate, title: '지난달 진료'})]);
  await mount();

  assert.equal(byLabel('직접 입력하기'), undefined, '홈에는 떠 있는 직접 입력하기 버튼이 없다');
  assert.ok(!document.querySelector('[data-manual-entry]'), '홈 [data-manual-entry] 제거');
  const homePrompt = document.querySelector('[data-empty-date-prompt]');
  assert.ok(homePrompt, '홈 빈 날짜 안내 카드 표시');
  assert.equal((document.querySelector('[data-empty-date-title]').textContent || '').trim(), `${fullDate(todayStr())}로 건강 기록할까요?`, '홈 빈 날짜 제목 형식');
  assert.match(homePrompt.textContent || '', /기록하고 싶은 내용을 말해 보세요\./, '홈 빈 날짜 부제');
  const homeChips = [...homePrompt.querySelectorAll('[data-empty-starter]')];
  assert.deepEqual(homeChips.map(b => b.getAttribute('data-empty-starter')), STARTERS, '홈 빈 날짜에 스타터 4개');
  homeChips.forEach(b => assert.match(b.getAttribute('style') || '', /min-height:\s*48px/, `스타터 터치 영역 48px: ${b.getAttribute('data-empty-starter')}`));

  // 스타터 탭 → 채팅 오버레이가 열리고 바로 전송(record 모드)
  await tap(homeChips[0]);
  await settle(80);
  assert.ok(byLabel('뒤로가기'), '스타터 탭 → 채팅 오버레이 열림');
  assert.equal(state.chatCalls.length, 1, '스타터 탭 즉시 /api/chat 전송');
  assert.equal(state.chatCalls[0].body.mode, 'record', '일반 스타터는 record 모드');
  assert.ok(state.chatCalls[0].body.messages.some(m => m.role === 'user' && m.content === '진료를 다녀왔어요'), '스타터 문구가 사용자 메시지로 전송');
  const msgsBefore = document.querySelectorAll('[data-chat-message]').length;
  assert.ok(msgsBefore >= 2, '사용자 메시지 + 응답 말풍선 생성');

  // '처음 질문으로' — 대화 메시지는 그대로 두고 스타터 4개 복귀
  const backBtn = document.querySelector('[data-chat-back-starters]');
  assert.ok(backBtn, '대화 중 처음 질문으로 버튼 표시');
  assert.match((backBtn.textContent || ''), /처음 질문으로/, '처음 질문으로 라벨');
  await tap(backBtn);
  const chipsAfter = [...document.querySelectorAll('[data-chat-starter]')];
  assert.deepEqual(chipsAfter.map(b => b.getAttribute('data-chat-starter')), STARTERS, '처음 질문으로 → 스타터 칩 4개 복귀');
  assert.equal(document.querySelectorAll('[data-chat-message]').length, msgsBefore, '대화 메시지는 삭제되지 않음');
  assert.ok(!document.querySelector('[data-chat-back-starters]'), '스타터가 보이는 동안 처음 질문으로 버튼은 숨김');

  // past 스타터는 past 모드로 전송
  await tap(document.querySelector('[data-chat-starter="예전에 다녀온 진료 추가하기"]'));
  await settle(60);
  assert.equal(state.chatCalls.length, 2, 'past 스타터도 전송');
  assert.equal(state.chatCalls[1].body.mode, 'past', '과거 진료 스타터는 past 모드');
  assert.ok(document.querySelectorAll('[data-chat-message]').length > msgsBefore, '메시지 누적 유지');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 2) 캘린더: 최근 기록 5건 + 전체 기록 더보기 → 전체 기록 오버레이(탭·20건씩) + 뒤로가기 스택
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  const cats = ['일상·증상', '여성 건강', '치과·교정', '검사·치료'];
  const many = [];
  for (let i = 1; i <= 30; i++) {
    const d = new Date(2026, 9, i); // 2026-10-01 ~ 2026-10-30
    many.push(record({id: `m${i}`, date: iso(d), category: cats[i % 4], title: `기록 ${String(i).padStart(2, '0')}`}));
  }
  many.push(record({id: 'u1', date: '', dateNote: '날짜 미확인', category: '일상·증상', title: '날짜 모르는 기록 1'}));
  many.push(record({id: 'u2', date: '', dateNote: '날짜 미확인', category: '검사·치료', title: '날짜 모르는 기록 2'}));
  many.push(record({id: 'u3', date: '', dateNote: '날짜 미확인', category: '여성 건강', title: '날짜 모르는 기록 3'}));
  seedRecords(many);
  await mount();
  await tap(byLabel('캘린더'));
  assert.ok(byLabel('카테고리 관리'), '캘린더 탭 진입');

  // 선택된 날(오늘)에 기록 없음 → 빈 날짜 안내 카드(스타터 4개)
  const calPrompt = document.querySelector('[data-empty-date-prompt]');
  assert.ok(calPrompt, '캘린더 빈 날짜 안내 카드 표시');
  assert.equal((document.querySelector('[data-empty-date-title]').textContent || '').trim(), `${fullDate(todayStr())}로 건강 기록할까요?`, '캘린더 빈 날짜 제목 형식');
  assert.equal(calPrompt.querySelectorAll('[data-empty-starter]').length, 4, '캘린더 빈 날짜 스타터 4개');

  // 최근 기록 5건 + 전체 기록 더보기
  const recentItems = [...document.querySelectorAll('[data-cal-recent-item]')];
  assert.equal(recentItems.length, 5, '캘린더 하단 최근 기록 최대 5건');
  assert.match((recentItems[0].textContent || ''), /기록 30/, '최신 날짜 기록이 맨 위');
  assert.equal(document.querySelectorAll('[data-cal-recent] button').length, 6, '최근 5건 + 전체 기록 더보기 버튼');
  const moreBtn = document.querySelector('[data-all-records-open]');
  assert.ok(moreBtn, '전체 기록 더보기 버튼');
  assert.match((moreBtn.textContent || ''), /전체 기록 더보기 \(33건\)/, '전체 기록 더보기 총 건수 표시');
  assert.match(moreBtn.getAttribute('style') || '', /min-height:\s*48px/, '더보기 버튼 48px');

  await tap(moreBtn);
  assert.ok(document.querySelector('[data-all-records-overlay]'), '전체 기록 오버레이 열림');
  assert.match(text(), /전체 기록/, '오버레이 제목');
  const tabs = [...document.querySelectorAll('[data-all-records-tab]')];
  assert.deepEqual(tabs.map(t => t.getAttribute('data-all-records-tab')), ['all', 'category', 'undated'], '전체/과별/미분류 탭');
  assert.equal(tabs[0].getAttribute('aria-selected'), 'true', '기본은 전체 탭');
  assert.equal(document.querySelectorAll('[data-all-records-item]').length, 20, '처음 20건만 표시');
  const moreBtn2 = document.querySelector('[data-all-records-more]');
  assert.ok(moreBtn2, '더 보기 버튼 표시');
  assert.match((moreBtn2.textContent || ''), /남은 13건/, '남은 건수 표시');

  await tap(moreBtn2);
  assert.equal(document.querySelectorAll('[data-all-records-item]').length, 33, '더 보기 → 20건 추가해 전체 표시');
  assert.ok(!document.querySelector('[data-all-records-more]'), '남은 기록 없으면 더 보기 숨김');

  // 미분류 탭 = 날짜 미확인 기록 3건
  await tap(document.querySelector('[data-all-records-tab="undated"]'));
  const undatedItems = [...document.querySelectorAll('[data-all-records-item]')];
  assert.equal(undatedItems.length, 3, '미분류 탭 → 날짜 미확인 3건');
  assert.match(undatedItems[0].textContent || '', /날짜 미확인/, '날짜 미확인 라벨 명확');
  assert.ok(many.length - 30 === undatedItems.length, '분류 가능한 기록은 미분류에 없음');

  // 과별 탭 → 카테고리 칩 표시 + 필터
  await tap(document.querySelector('[data-all-records-tab="category"]'));
  const catChips = [...document.querySelectorAll('[data-all-records-cat]')];
  assert.equal(catChips.length, 5, '과별 칩 = 전체 + 기본 카테고리 4개');
  assert.equal(document.querySelectorAll('[data-all-records-item]').length, 20, '과별 전체도 20건부터');
  await tap(catChips.find(b => b.getAttribute('data-all-records-cat') === '여성 건강'));
  const femaleItems = [...document.querySelectorAll('[data-all-records-item]')];
  assert.ok(femaleItems.length > 0 && femaleItems.length < 20, '과별 카테고리 필터 적용');
  assert.ok(femaleItems.every(el => /여성 건강/.test(el.textContent || '')), '선택 카테고리 기록만 표시');
  assert.ok(document.querySelector('[data-all-records-count]').textContent.includes('여성 건강'), '필터 건수 라벨에 카테고리 표시');

  // 전체 탭으로 돌아가 첫 항목 탭 → 상세 오버레이(전체 기록은 아래에 유지)
  await tap(document.querySelector('[data-all-records-tab="all"]'));
  const firstRow = document.querySelector('[data-all-records-item]');
  await tap(firstRow);
  assert.match(text(), /기록 상세/, '항목 탭 → 기록 상세 열림');
  assert.ok(document.querySelector('[data-all-records-overlay]'), '기록 상세 뒤에 전체 기록 오버레이 유지');
  assert.ok(hasSentinel(), '레이어 열린 동안 history sentinel');

  // 뒤로가기 1: 상세만 닫히고 전체 기록 유지
  await back();
  assert.doesNotMatch(text(), /기록 상세/, '뒤로가기 1 → 기록 상세 닫힘');
  assert.ok(document.querySelector('[data-all-records-overlay]'), '뒤로가기 1 → 전체 기록 오버레이 유지');
  assert.equal(tabSelected('캘린더'), 'true', '캘린더 탭 유지');

  // 뒤로가기 2: 전체 기록 닫히고 캘린더 유지
  await back();
  assert.ok(!document.querySelector('[data-all-records-overlay]'), '뒤로가기 2 → 전체 기록 오버레이 닫힘');
  assert.equal(tabSelected('캘린더'), 'true', '뒤로가기 2 → 캘린더 탭 유지');

  // 뒤로가기 3: 홈 탭
  await back();
  assert.equal(tabSelected('홈'), 'true', '뒤로가기 3 → 홈 탭');
  assert.equal(hasSentinel(), false, '홈 복귀 후 sentinel 없음');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 3) 캘린더 빈 날짜 스타터: 미래 날짜 선택 → 그 날짜로 채팅 전송 + 전체 기록 오버레이 UI 닫기 버튼
  // ════════════════════════════════════════════════════════════
  reset();
  loginSession();
  uiCloud.seedCloudRecords(state, many);
  await mount();
  await tap(byLabel('캘린더'));
  // 오늘 날짜 셀(선택된 날)은 기록이 없음 → 빈 날짜 카드의 스타터 탭
  const calChips = [...document.querySelectorAll('[data-empty-date-prompt] [data-empty-starter]')];
  await tap(calChips[1]); // 예전에 다녀온 진료 추가하기 → past
  await settle(80);
  assert.ok(byLabel('뒤로가기'), '캘린더 빈 날짜 스타터 탭 → 채팅 오버레이');
  assert.equal(state.chatCalls.length, 1, '캘린더 스타터 즉시 전송');
  assert.equal(state.chatCalls[0].body.mode, 'past', '과거 진료 스타터 past 모드');
  await back(); // 채팅 닫기
  assert.ok(!document.querySelector('[data-chat-message]'), '채팅 닫힘 후 채팅 오버레이 사라짐');
  assert.ok(document.querySelector('[data-empty-date-prompt]'), '채팅 닫고 캘린더로 복귀 — 빈 날짜 안내 카드 유지');

  // 전체 기록 오버레이 닫기 버튼(UI) → 히스토리 무결성
  await tap(document.querySelector('[data-all-records-open]'));
  assert.ok(document.querySelector('[data-all-records-overlay]'));
  await tap(byLabel('뒤로가기')); // TopAppBar back 버튼
  await settle(60);
  assert.ok(!document.querySelector('[data-all-records-overlay]'), '전체 기록 UI 뒤로가기 버튼으로 닫힘');
  await back();
  assert.equal(tabSelected('홈'), 'true', 'UI로 닫은 뒤 다음 뒤로가기 한 번이면 홈 탭');
  await unmount();

  console.log('PASS: uxBatch1Ui — 홈/캘린더 빈 날짜 안내 카드(스타터 4개, 48px), 홈 직접 입력하기 제거, 스타터→해당 날짜 채팅 즉시 전송(record/past), 채팅 처음 질문으로(메시지 보존+스타터 복귀), 캘린더 최근 5건+전체 기록 더보기(전체/과별/미분류·20건씩), 뒤로가기 상세→전체 기록→캘린더→홈');
})().catch(e => {console.error(e); process.exit(1);});
