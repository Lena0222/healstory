// STEP 2 UI 통합 테스트 (jsdom + React)
// 1) 온보딩 카피(문제→미래) + 마지막 장 저장 방식 선택 통합(별도 저장 화면 제거)
// 2) MY 아이폰 PWA 1줄 안내
// 3) 홈 '날짜 미확인 N건' 배지 → 바텀시트에서 날짜 지정·저장
// 4) 기록 상세/수정 시트 카테고리 변경
// 5) AI 추출 카테고리 6종→4종 정규화 + 미리보기 수정 카테고리
// 6) 채팅 인라인 AI 동의 카드 → 즉시 저장 + 보내려던 내용 바로 정리
// 7) CSV 내보내기(다중 줄·따옴표·쉼표·BOM) / 가져오기(다중 줄 본문·카테고리 매핑)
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
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (key in window) {
    try {Object.defineProperty(global, key, {value: window[key], configurable: true, writable: true});} catch {}
  }
}
window.HTMLElement.prototype.scrollIntoView = function () {};
window.HTMLAnchorElement.prototype.click = function () {state.downloadName = this.download;};
global.IS_REACT_ACT_ENVIRONMENT = true;

function jsonRes(status, payload) {
  return {ok: status >= 200 && status < 300, status, json: async () => payload};
}

const state = {};
function freshCalls() {
  return {
    chat: [], healthcard: [], transcribe: [], profileUpserts: [], updateUser: [],
    recUpserts: [], recDeletes: [], rpc: [], signOut: 0,
  };
}
function resetAll() {
  state.session = null;
  state.authCb = null;
  state.calls = freshCalls();
  state.recordsRows = [];
  state.healthCardRow = null;
  state.chatResponse = null;
  state.exportBlob = null;
  state.downloadName = null;
  state.updateUserError = null;
  window.localStorage.clear();
  window.history.replaceState({}, '', '/');
}
global.URL.createObjectURL = (blob) => {state.exportBlob = blob; return 'blob:mock';};
global.URL.revokeObjectURL = () => {};

const supabaseMock = {
  auth: {
    getSession: async () => ({data: {session: state.session}}),
    getUser: async () => ({data: {user: state.session?.user || null}}),
    onAuthStateChange: (cb) => {state.authCb = cb; return {data: {subscription: {unsubscribe() {}}}};},
    signOut: async () => {state.calls.signOut++; state.session = null; return {error: null};},
    updateUser: async (attrs) => {
      state.calls.updateUser.push(JSON.parse(JSON.stringify(attrs)));
      if (state.updateUserError) return {data: {user: null}, error: {message: state.updateUserError}};
      return {data: {user: state.session?.user || null}, error: null};
    },
  },
  rpc: async (name, args) => {state.calls.rpc.push({name, args}); return {data: null, error: null};},
  from(table) {
    if (table === 'profiles') {
      return {
        select() {
          const chain = {eq() {return chain;}, maybeSingle: async () => ({data: null, error: {code: '42P01', message: 'no table'}})};
          return chain;
        },
        upsert: async (payload, opts) => {
          state.calls.profileUpserts.push({payload: JSON.parse(JSON.stringify(payload)), opts});
          return {error: null};
        },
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
        select() {return {order: async () => ({data: state.recordsRows, error: null})};},
        upsert: async (row, opts) => {state.calls.recUpserts.push({row: JSON.parse(JSON.stringify(row)), opts}); uiCloud.writeLocalRecordRow(row); return {error: null};},
        delete: () => ({eq: async (col, val) => {state.calls.recDeletes.push({col, val}); return {error: null};}}),
      };
    }
    throw new Error('unexpected table ' + table);
  },
};

global.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u === '/api/chat') {
    state.calls.chat.push({headers: init.headers || {}, body: JSON.parse(init.body)});
    return state.chatResponse || jsonRes(200, {intent: 'single', summary: null, items: [], extracted: null, missing: [], question: '조금 더 알려주세요.', new_medications: []});
  }
  if (u === '/api/health-card') {
    state.calls.healthcard.push({body: JSON.parse(init.body)});
    return jsonRes(200, {done: false, question: '더 알려주세요', medications: [], allergies: [], conditions: [], familyHistory: []});
  }
  if (u === '/api/transcribe') {
    state.calls.transcribe.push({body: JSON.parse(init.body)});
    return jsonRes(200, {text: '받아쓰기'});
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
const csvLib = loadFile(path.join(root, 'src/lib/csv.ts'));

// ── helpers ──
function text() {return document.body.textContent || '';}
function buttons() {return [...document.querySelectorAll('button')];}
function byLabel(label) {return buttons().find(b => b.getAttribute('aria-label') === label);}
function byExact(label) {return buttons().find(b => (b.textContent || '').trim() === label);}
function byContains(label) {return [...document.querySelectorAll('button,[role="button"]')].find(b => (b.textContent || '').includes(label));}
function click(el) {assert.ok(el, '요소를 찾을 수 없음'); el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));}
function setInput(el, value) {
  assert.ok(el, '입력칸을 찾을 수 없음');
  const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new window.Event('input', {bubbles: true}));
}
function setSelect(el, value) {
  assert.ok(el, 'select를 찾을 수 없음');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new window.Event('change', {bubbles: true}));
}
async function settle(ms = 30) {await act(async () => {await new Promise(r => setTimeout(r, ms));});}
async function tap(el) {await act(async () => {click(el);}); await settle();}

let reactRoot;
async function mount(wait = 1700) {
  document.body.innerHTML = '<div id="root"></div>';
  reactRoot = createRoot(document.getElementById('root'));
  await act(async () => {reactRoot.render(React.createElement(App));});
  await settle(wait);
}
async function unmount() {await act(async () => {reactRoot.unmount();});}

const REC_KEY = 'onrecord.entries.v1';
const today = (() => {const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;})();
function deviceMode() {
  window.localStorage.setItem('healstory.first_run.done', '1');
  window.localStorage.setItem('storage_mode', 'device');
}
// AI 채팅은 로그인 후에만 쓸 수 있다 — 기본 건강카드가 있는 로그인 사용자로 연다.
function loginSession() {
  window.localStorage.setItem('healstory.first_run.done', '1');
  state.session = {access_token: 'access-token', user: loggedInUser()};
  state.healthCardRow = {medications: ['약A'], allergies: [], conditions: [], family_history: []};
}
function loginScreen() {window.localStorage.setItem('healstory.first_run.done', '1');}
function loggedInUser(metaOver = {}) {
  return {
    id: 'user-1', email: 'me@example.com', created_at: '2026-01-01T00:00:00.000Z',
    app_metadata: {provider: 'email'}, identities: [{provider: 'email'}],
    user_metadata: {
      nickname: '지현', username: 'jihyun_01', terms_agreed_at: '2026-12-16T00:00:00.000Z',
      sensitive_agreed_at: '2026-12-16T00:00:00.000Z', ai_transfer_agreed: true, marketing_agreed: false,
      ...metaOver,
    },
  };
}
function rec(over = {}) {
  return {id: 'r1', date: today, dateNote: '', category: '일상·증상', title: '두통', hospital: '', body: '두통', original: '두통', cost: '', planned: false, photos: [], ...over};
}
function stored() {try {return JSON.parse(window.localStorage.getItem(REC_KEY) || '[]');} catch {return [];}}

(async () => {
  // ════════════════════════════════════════════════════════════
  // 1) 온보딩 카피 + 첫 진입 동선 정돈
  // ════════════════════════════════════════════════════════════
  resetAll();
  await mount();
  assert.match(text(), /진료실 앞에서/, '1장: 진료실 앞 상황에서 출발');
  assert.match(text(), /기억이 안 날 때/, '1장: 문제 상황 카피');
  assert.equal(/암호화/.test(text()), false, '암호화 과장 표현 없음');
  await tap(document.querySelector('[data-onboarding-next]'));
  assert.match(text(), /한 줄만 말하면/, '2장: 한 줄 입력의 미래');
  assert.match(text(), /내 몸의 기록이 완성돼요/);
  await tap(document.querySelector('[data-onboarding-next]'));
  assert.match(text(), /진료실에서/, '3장: 진료실에서 꺼내 보는 경험');
  assert.match(text(), /안전하게 보관해요/, '3장: 담백한 보관 표현');
  assert.equal(/암호화/.test(text()), false, '온보딩 전체에 암호화 표현 없음');
  assert.equal(document.querySelector('[data-storage-view]'), null, '별도 저장 방식 화면 없음');
  const deviceBtn = document.querySelector('[data-onboarding-device]');
  const accountBtn = document.querySelector('[data-onboarding-account]');
  assert.ok(deviceBtn && /이 기기에 저장하고 시작하기/.test(deviceBtn.textContent || ''), '기기 저장 버튼');
  assert.ok(accountBtn && /계정으로 저장하기/.test(accountBtn.textContent || ''), '계정 저장 버튼');
  // 계정으로 저장하기 → 로그인 화면
  await tap(accountBtn);
  assert.match(text(), /이메일 로그인/, '계정 저장 선택 시 로그인 화면');
  await unmount();

  resetAll();
  await mount();
  await tap(byExact('건너뛰기'));
  assert.match(text(), /진료실에서/, '건너뛰기는 마지막 장(저장 방식 선택)으로 바로 이동');
  await tap(document.querySelector('[data-onboarding-device]'));
  await settle(80);
  assert.equal(window.localStorage.getItem('storage_mode'), 'device', '기기 저장 모드');
  assert.equal(window.localStorage.getItem('healstory.first_run.done'), '1', '첫 실행 완료');
  assert.match(text(), /오늘의 기록|Healstory/, '기기 저장으로 바로 홈 진입');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 2) MY 아이폰 PWA 1줄 안내
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  await mount();
  await tap(byLabel('프로필'));
  const guide = document.querySelector('[data-pwa-guide]');
  assert.ok(guide, 'MY PWA 안내 영역');
  assert.match(guide.textContent || '', /아이폰 사파리에서/);
  assert.match(guide.textContent || '', /공유 버튼 → 홈 화면에 추가/);
  assert.match(guide.textContent || '', /앱처럼 열려요/);
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 3) 홈 '날짜 미확인 N건' → 날짜 지정·확인
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  window.localStorage.setItem(REC_KEY, JSON.stringify([
    rec({id: 'u1', date: '', dateNote: '날짜 미확인', title: '이름 모를 두통', category: '일상·증상'}),
    rec({id: 'd1', date: today, title: '오늘 진료'}),
  ]));
  await mount();
  assert.match(text(), /날짜 미확인 1건/, '홈에 날짜 미확인 N건 표시');
  const undatedBanner = document.querySelector('[data-undated-home]');
  assert.ok(undatedBanner, '날짜 미확인 배지 버튼');
  await tap(undatedBanner);
  assert.ok(document.querySelector('[data-undated-sheet]'), '날짜 미확인 바텀시트 열림');
  assert.match(text(), /날짜 미확인 1건/);
  const row = document.querySelector('[data-undated-row="u1"]');
  assert.ok(row && /이름 모를 두통/.test(row.textContent || ''), '미확인 기록 행');
  const dateInput = document.querySelector('[data-undated-date="u1"]');
  assert.ok(dateInput && dateInput.type === 'date', '날짜 입력칸');
  const saveBtn = document.querySelector('[data-undated-save="u1"]');
  assert.equal(saveBtn.disabled, true, '날짜 선택 전 저장 비활성');
  await act(async () => {setInput(dateInput, '2026-12-15');});
  await tap(document.querySelector('[data-undated-save="u1"]'));
  await settle(60);
  const after = stored();
  const savedRec = after.find(r => r.id === 'u1');
  assert.equal(savedRec.date, '2026-12-15', '날짜 저장');
  assert.equal(savedRec.dateNote, '', '날짜 미확인 메모 정리');
  assert.equal(document.querySelector('[data-undated-home]'), null, '저장 후 홈 배지 사라짐');
  assert.equal(document.querySelector('[data-undated-sheet]'), null, '마지막 건 저장 후 시트 닫힘');
  assert.match(text(), /날짜를 저장했어요\./);
  await unmount();

  // 날짜 있는 기록만 있으면 배지 없음
  resetAll(); deviceMode();
  window.localStorage.setItem(REC_KEY, JSON.stringify([rec({id: 'd1', date: today, title: '오늘 진료'})]));
  await mount();
  assert.equal(document.querySelector('[data-undated-home]'), null, '미확인 기록 없으면 배지 없음');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 4) 기록 상세/수정 시트에서 카테고리 변경
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  window.localStorage.setItem(REC_KEY, JSON.stringify([rec({id: 'c1', date: today, title: '두통 진료', category: '일상·증상', body: '머리가 아팠어요'})]));
  await mount();
  const card = [...document.querySelectorAll('[role="button"]')].find(el => (el.textContent || '').includes('두통 진료'));
  assert.ok(card, '홈 기록 카드');
  await tap(card);
  assert.match(text(), /기록 상세/);
  await tap(byExact('수정하기'));
  const catSelect = document.querySelector('[data-detail-category]');
  assert.ok(catSelect, '수정 시트 카테고리 선택');
  assert.equal(catSelect.value, '일상·증상');
  assert.deepEqual([...catSelect.options].map(o => o.value), ['일상·증상', '여성 건강', '치과·교정', '검사·치료']);
  await act(async () => {setSelect(catSelect, '검사·치료');});
  await tap(byExact('저장하기'));
  await settle(60);
  assert.equal(stored().find(r => r.id === 'c1').category, '검사·치료', '카테고리 변경 저장');
  assert.match(text(), /기록 상세/);
  assert.match(text(), /검사·치료/, '상세 화면에 바뀐 카테고리 표시');
  await unmount();

  // 예전 AI 6종 카테고리로 저장된 기록도 불러올 때 4종으로 정규화
  resetAll(); deviceMode();
  window.localStorage.setItem(REC_KEY, JSON.stringify([
    rec({id: 'legacy1', date: today, title: '갑상선 초음파', category: '갑상선·내분비'}),
    rec({id: 'legacy2', date: today, title: '피부 두드러기', category: '피부·기타'}),
  ]));
  await mount();
  assert.match(text(), /검사·치료/, '갑상선·내분비 → 검사·치료로 표시');
  assert.equal(/갑상선·내분비/.test(text()), false, '예전 카테고리 이름 노출 없음');
  assert.match(text(), /일상·증상/, '피부·기타 → 일상·증상으로 표시');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 5) AI 추출 카테고리 6종→4종 정규화 + 미리보기 수정
  // ════════════════════════════════════════════════════════════
  resetAll(); loginSession();
  state.chatResponse = jsonRes(200, {
    intent: 'single', summary: null, items: [], missing: [], question: null, new_medications: [],
    extracted: {date: today, date_note: null, category: '갑상선·내분비', title: '갑상선 초음파', hospital: '온유내과', body: '갑상선 초음파를 봤어요', cost: null, planned: false},
  });
  await mount();
  await tap(byLabel('기록하기'));
  setInput(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), '오늘 갑상선 초음파 다녀왔어요');
  await tap(byLabel('전송'));
  await settle(100);
  assert.equal(state.calls.chat.length, 1, '/api/chat 호출');
  assert.match(text(), /이렇게 기록할까요\?/, '미리보기 표시');
  assert.match(text(), /검사·치료/, 'AI 갑상선·내분비 → 검사·치료');
  assert.equal(/갑상선·내분비/.test(text()), false, '미리보기에 6종 이름 없음');
  await tap(byExact('수정하기'));
  const draftCat = document.querySelector('[data-draft-category]');
  assert.ok(draftCat, '미리보기 수정 카테고리 선택');
  assert.equal(draftCat.value, '검사·치료');
  await act(async () => {setSelect(draftCat, '치과·교정');});
  const confirmBtn = buttons().filter(b => (b.textContent || '').trim() === '기록하기').pop();
  await tap(confirmBtn);
  await settle(80);
  const savedAi = stored();
  assert.equal(savedAi.length, 1, '기록 저장');
  assert.equal(savedAi[0].category, '치과·교정', '미리보기에서 바꾼 카테고리로 저장');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 6) 채팅 인라인 AI 동의 카드 — 열자마자 표시, 동의 즉시 저장 + 보내려던 내용 정리
  // ════════════════════════════════════════════════════════════
  resetAll(); loginScreen();
  state.session = {access_token: 'access-token', user: loggedInUser({ai_transfer_agreed: false})};
  state.healthCardRow = {medications: ['약A'], allergies: [], conditions: [], family_history: []};
  state.chatResponse = jsonRes(200, {intent: 'single', summary: null, items: [], extracted: null, missing: [], question: '언제쯤이었나요?', new_medications: []});
  await mount();
  await tap(byLabel('기록하기'));
  assert.match(text(), /진료 내용을 편하게 말해줘요/);
  assert.ok(document.querySelector('[data-inline-consent-card]'), '채팅 열면 인라인 동의 카드 표시');
  assert.match(text(), /AI 기록 정리를 쓰려면 동의가 필요해요/);
  assert.match(text(), /지금 동의하고 바로 정리하기/);
  assert.equal(/마이 > 약관 동의 설정/.test(text()), false, '마이페이지 왕복 안내 없음');
  setInput(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), '어제 두통 있었어요');
  await tap(byLabel('전송'));
  await settle(80);
  assert.equal(state.calls.chat.length, 0, '동의 전에는 /api/chat 호출 안 함');
  assert.match(text(), /보내려던 내용은 그대로 두었어요/, '보내려던 내용 보관 안내');
  assert.equal(state.calls.profileUpserts.length, 0, '아직 프로필 저장 안 함');
  await tap(document.querySelector('[data-inline-consent-agree]'));
  await settle(150);
  assert.equal(state.calls.profileUpserts.length, 1, 'profiles upsert 1회');
  assert.equal(state.calls.profileUpserts[0].payload.id, 'user-1');
  assert.equal(state.calls.profileUpserts[0].payload.ai_transfer_agreed, true, 'profile ai_transfer_agreed: true');
  assert.deepEqual(state.calls.profileUpserts[0].opts, {onConflict: 'id'});
  assert.equal(state.calls.updateUser.length, 1, 'auth.updateUser 동기화');
  assert.deepEqual(state.calls.updateUser[0].data, {ai_transfer_agreed: true});
  assert.equal(state.calls.chat.length, 1, '동의 직후 보내려던 내용 바로 정리');
  const sentMsgs = state.calls.chat[0].body.messages;
  assert.equal(sentMsgs[sentMsgs.length - 1].content, '어제 두통 있었어요', '보관했던 메시지 전송');
  assert.equal(document.querySelector('[data-inline-consent-card]'), null, '동의 후 카드 사라짐');
  assert.match(text(), /언제쯤이었나요\?/, 'AI 응답 이어짐');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 7) CSV 내보내기 / 가져오기 (다중 줄·쉼표·따옴표·BOM)
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  window.localStorage.setItem(REC_KEY, JSON.stringify([
    rec({id: 'csv1', date: '2026-12-01', category: '일상·증상', title: '제목 "따옴표", 쉼표', hospital: '서울,내과', body: '첫 줄\n둘째 줄, 쉼표 "인용"\n셋째 줄', cost: '15000'}),
  ]));
  await mount();
  await tap(byLabel('프로필'));
  await tap(byContains('내 데이터 관리'));
  assert.match(text(), /일괄 가져오기 · 내보내기/);
  await tap(byContains('현재 기록 CSV로 내보내기'));
  assert.ok(state.exportBlob, 'CSV Blob 생성');
  assert.equal(state.downloadName, 'healstory-records.csv', '다운로드 파일명');
  const exportBytes = Buffer.from(await state.exportBlob.arrayBuffer());
  assert.deepEqual([...exportBytes.slice(0, 3)], [0xEF, 0xBB, 0xBF], '다운로드 파일이 UTF-8 BOM(EF BB BF)으로 시작');
  const exported = exportBytes.slice(3).toString('utf8');
  assert.ok(exported.includes('"제목 ""따옴표"", 쉼표"'), '제목 큰따옴표 이스케이프');
  assert.ok(exported.includes('"첫 줄\n둘째 줄, 쉼표 ""인용""\n셋째 줄"'), '다중 줄 본문 한 셀 이스케이프');
  const exportedRows = csvLib.parseCsv(exported);
  assert.equal(exportedRows.length, 2, '헤더 + 1건');
  assert.equal(exportedRows[1].length, 7, '내보낸 CSV 열 7개 유지');
  assert.equal(exportedRows[1][4], '첫 줄\n둘째 줄, 쉼표 "인용"\n셋째 줄', '본문 라운드트립');

  // 가져오기: 다중 줄 본문 + 큰따옴표/쉼표 + AI 6종 카테고리(피부·기타 → 일상·증상)
  const csvInput = document.querySelector('input[type="file"][accept*="csv"]');
  assert.ok(csvInput, 'CSV 파일 입력');
  const importText = '\uFEFFdate,category,title,hospital,body,cost,planned\r\n2026-12-10,피부·기타,"두통, ""심함""","A,병원","첫 줄\r\n둘째 줄, ""인용""",15000,false\r\n';
  const fakeFile = {name: 'records.csv', type: 'text/csv', text: async () => importText};
  await act(async () => {
    Object.defineProperty(csvInput, 'files', {value: [fakeFile], configurable: true});
    csvInput.dispatchEvent(new window.Event('change', {bubbles: true}));
  });
  await settle(100);
  assert.match(text(), /1건의 기록을 가져왔어요!/, '가져오기 완료 안내');
  const imported = stored();
  assert.equal(imported.length, 2, '기존 1건 + 가져온 1건');
  const newRec = imported.find(r => r.title === '두통, "심함"');
  assert.ok(newRec, '따옴표·쉼표 제목 보존');
  assert.equal(newRec.date, '2026-12-10');
  assert.equal(newRec.hospital, 'A,병원');
  assert.equal(newRec.body, '첫 줄\r\n둘째 줄, "인용"', '다중 줄 본문이 열 밀림 없이 저장');
  assert.equal(newRec.cost, '15000');
  assert.equal(newRec.category, '일상·증상', '피부·기타 → 일상·증상 매핑');
  assert.equal(newRec.planned, false);
  await unmount();

  console.log('PASS: step2Ui — 온보딩 문제→미래 카피·암호화 표현 정정·마지막 장 저장 선택 통합, MY 아이폰 PWA 안내, 홈 날짜 미확인 N건→날짜 지정, 상세/미리보기 카테고리 변경, AI 6종→4종 정규화, 채팅 인라인 AI 동의 카드 즉시 저장·이어서 정리, CSV 다중 줄 내보내기·가져오기');
})().catch(e => {console.error(e); process.exit(1);});
