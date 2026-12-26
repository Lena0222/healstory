// P0 UI 통합 테스트 (jsdom + React + supabase/fetch 모킹)
// - P0-6 약관 공백 해소 표시
// - P0-5 고객센터 운영자 이메일 · FAQ 아코디언 · 문의 실제 제출/실패 처리
// - P0-1 AI 무동의 차단 + 직접 입력(수동 기록) 모달
// - P0-7 postJson Authorization 헤더
// - P0-2 회원탈퇴 실패 시 유지 / 성공 시 완전 초기화
// - P0-3 비밀번호 찾기 redirectTo·재설정 화면·PASSWORD_RECOVERY·변경 완료 안내
// - P0-4 게스트→계정 데이터 이관 모달(성공/실패) · 기기 기록 옮기기 · 가족력 키 분리
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');
const {JSDOM} = require('jsdom');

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
global.IS_REACT_ACT_ENVIRONMENT = true;

const AI_CONSENT_MSG = '채팅 화면의 동의 카드에서 동의해 주세요.';

function jsonRes(status, payload) {
  return {ok: status >= 200 && status < 300, status, json: async () => payload};
}

const state = {};
function freshCalls() {
  return {
    signOut: 0, updateUser: [], resetPassword: [], signOAuth: [], rpc: [],
    recUpserts: [], hcUpserts: [], recDeletes: [], support: [], chat: [], transcribe: [], healthcard: [],
    uploads: [], signed: [], removed: [],
  };
}
function resetAll() {
  state.session = null;
  state.authCb = null;
  state.calls = freshCalls();
  state.recordsRows = [];
  state.healthCardRow = null;
  state.recordsUpsertError = null;
  state.updateUserError = null;
  state.rpcImpl = async () => ({data: null, error: null});
  state.supportResponse = jsonRes(200, {ok: true});
  window.localStorage.clear();
  window.history.replaceState({}, '', '/');
  window.confirm = () => true;
}

const supabaseMock = {
  auth: {
    getSession: async () => ({data: {session: state.session}}),
    getUser: async () => ({data: {user: state.session?.user || null}}),
    onAuthStateChange: (cb) => {state.authCb = cb; return {data: {subscription: {unsubscribe() {}}}};},
    signOut: async () => {
      state.calls.signOut++;
      state.session = null;
      if (state.authCb) state.authCb('SIGNED_OUT', null);
      return {error: null};
    },
    updateUser: async (attrs) => {
      state.calls.updateUser.push(JSON.parse(JSON.stringify(attrs)));
      if (state.updateUserError) return {data: {user: null}, error: {message: state.updateUserError}};
      return {data: {user: state.session?.user || null}, error: null};
    },
    resetPasswordForEmail: async (email, opts) => {state.calls.resetPassword.push({email, opts}); return {error: null};},
    signInWithOAuth: async (args) => {state.calls.signOAuth.push(args); return {data: null, error: null};},
  },
  rpc: async (name, args) => {
    state.calls.rpc.push({name, args});
    return state.rpcImpl(name, args);
  },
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
        select() {
          const chain = {eq() {return chain;}, maybeSingle: async () => ({data: state.healthCardRow, error: null})};
          return chain;
        },
        upsert: async (payload, opts) => {
          state.calls.hcUpserts.push({payload: JSON.parse(JSON.stringify(payload)), opts});
          return {error: null};
        },
      };
    }
    if (table === 'records') {
      return {
        select() {return {order: async () => ({data: state.recordsRows, error: null})};},
        upsert: async (row, opts) => {
          state.calls.recUpserts.push({row: JSON.parse(JSON.stringify(row)), opts});
          return {error: state.recordsUpsertError};
        },
        delete: () => ({eq: async (col, val) => {state.calls.recDeletes.push({col, val}); return {error: null};}}),
      };
    }
    throw new Error('unexpected table ' + table);
  },
  storage: {
    from(bucket) {
      assert.equal(bucket, 'record-photos');
      return {
        upload: async (p, file, opts) => {state.calls.uploads.push({path: p, opts}); return {error: null};},
        createSignedUrl: async (p, ttl) => {
          state.calls.signed.push({path: p, ttl});
          return {data: {signedUrl: `https://signed.example/${p}?token=sig`}, error: null};
        },
        getPublicUrl: (p) => ({data: {publicUrl: `https://xyz.supabase.co/storage/v1/object/public/record-photos/${p}`}}),
        remove: async (paths) => {state.calls.removed.push(...paths); return {error: null};},
      };
    },
  },
};

global.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u === '/api/support') {
    state.calls.support.push({headers: init.headers || {}, body: JSON.parse(init.body)});
    return state.supportResponse;
  }
  if (u === '/api/chat') {
    state.calls.chat.push({headers: init.headers || {}, body: JSON.parse(init.body)});
    return jsonRes(200, {intent: 'single', summary: null, items: [], extracted: null, missing: [], question: '조금 더 알려주세요.', new_medications: []});
  }
  if (u === '/api/transcribe') {
    state.calls.transcribe.push({headers: init.headers || {}, body: JSON.parse(init.body)});
    return jsonRes(200, {text: '받아쓰기'});
  }
  if (u === '/api/health-card') {
    state.calls.healthcard.push({headers: init.headers || {}, body: JSON.parse(init.body)});
    return jsonRes(200, {done: false, question: '더 알려주세요', medications: [], allergies: [], conditions: [], familyHistory: []});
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

// ── helpers ──
function text() {return document.body.textContent || '';}
function buttons() {return [...document.querySelectorAll('button')];}
function byLabel(label) {return buttons().find(b => b.getAttribute('aria-label') === label);}
function byExact(label) {return buttons().find(b => (b.textContent || '').trim() === label);}
function byContains(label) {return buttons().find(b => (b.textContent || '').includes(label));}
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
  const rootEl = document.getElementById('root');
  reactRoot = createRoot(rootEl);
  await act(async () => {reactRoot.render(React.createElement(App));});
  await settle(wait);
}
async function unmount() {await act(async () => {reactRoot.unmount();});}

const today = (() => {const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;})();
function deviceMode() {
  window.localStorage.setItem('healstory.first_run.done', '1');
  window.localStorage.setItem('storage_mode', 'device');
}
function loginScreen() {
  window.localStorage.setItem('healstory.first_run.done', '1');
}
function loggedInUser(over = {}, metaOver = {}) {
  return {
    id: 'user-1', email: 'me@example.com', created_at: '2026-01-01T00:00:00.000Z',
    app_metadata: {provider: 'email'}, identities: [{provider: 'email'}],
    user_metadata: {
      nickname: '지현', username: 'jihyun_01', terms_agreed_at: '2026-12-16T00:00:00.000Z',
      sensitive_agreed_at: '2026-12-16T00:00:00.000Z', ai_transfer_agreed: true, marketing_agreed: false,
      ...metaOver,
    },
    ...over,
  };
}
function loginSession(userOver = {}, metaOver = {}) {
  state.session = {access_token: 'access-token', user: loggedInUser(userOver, metaOver)};
}
const localRecord = (id, title) => ({id, date: today, dateNote: '', category: '일상·증상', title, body: '', original: '', hospital: '', cost: '', planned: false, photos: []});

(async () => {
  // ════════════════════════════════════════════════════════════
  // 1) 약관 공백 해소 — 개인정보처리방침 · 이용약관 표시
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  await mount();
  await tap(byLabel('프로필'));
  await tap(byContains('개인정보처리방침'));
  let t = text();
  assert.match(t, /운영자\(성명\/상호\):\s*김지현/);
  assert.match(t, /jgim53722@gmail\.com/);
  assert.match(t, /Google LLC \(미국\)/);
  assert.match(t, /Gemini API/);
  assert.match(t, /모델 학습 및 품질 개선에 활용되지 않습니다/);
  assert.match(t, /불필요한 개인식별정보.*직접 입력하지 마/);
  assert.equal(t.includes('[          ]'), false, '개인정보처리방침에 빈 플레이스홀더 없음');
  await tap(byLabel('뒤로가기'));
  await tap(byContains('이용약관'));
  t = text();
  assert.match(t, /김지현\(이하 "운영자"\)/);
  assert.match(t, /시행일: 2026년 12월 20일/);
  assert.match(t, /문의 이메일: jgim53722@gmail\.com/);
  assert.equal(t.includes('[          ]'), false, '이용약관에 빈 플레이스홀더 없음');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 2) 고객센터 — 운영자 이메일 · FAQ 아코디언 · 문의 실제 제출/실패
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  await mount();
  await tap(byLabel('프로필'));
  await tap(byContains('고객센터'));
  assert.match(text(), /운영자 문의 이메일/);
  assert.match(text(), /jgim53722@gmail\.com/);
  assert.match(text(), /자주 묻는 질문/);
  const faqRow = (label) => [...document.querySelectorAll('[role="button"]')].find(el => (el.textContent || '').trim() === label);
  assert.ok(faqRow('로그인 · 이메일 인증'), 'FAQ 4개 중 1번 행');
  assert.equal(/6자리 인증 코드를 보내드려요/.test(text()), false, 'FAQ 답변은 처음엔 접혀 있음');
  await tap(faqRow('로그인 · 이메일 인증'));
  assert.match(text(), /6자리 인증 코드를 보내드려요/, 'FAQ 클릭 시 답변 펼침');
  await tap(faqRow('로그인 · 이메일 인증'));
  assert.equal(/6자리 인증 코드를 보내드려요/.test(text()), false, '다시 클릭하면 닫힘');
  await tap(faqRow('계정 · 기록 삭제'));
  assert.match(text(), /회원탈퇴로 모두 삭제할 수 있어요/);
  await tap(faqRow('계정 · 기록 삭제'));

  await tap(byExact('문의 작성'));
  assert.match(text(), /문의 유형/);
  setInput(document.querySelector('input[type="email"]'), 'me@example.com');
  setInput(document.querySelector('textarea'), '로그인이 잘 안 돼요.');
  const agreeLabel = [...document.querySelectorAll('label')].find(l => (l.textContent || '').includes('답변을 위한 이메일'));
  assert.ok(agreeLabel, '동의 체크박스');
  await tap(agreeLabel.firstElementChild);
  // 실패: 서버 500 → 완료 화면으로 넘어가지 않고 오류 안내
  state.supportResponse = jsonRes(500, {error: '문의 접수 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.'});
  await tap(byExact('문의 보내기'));
  await settle(80);
  assert.equal(state.calls.support.length, 1);
  assert.deepEqual(state.calls.support[0].body, {email: 'me@example.com', title: '계정 · 저장 · 앱 사용', body: '로그인이 잘 안 돼요.'});
  assert.match(text(), /문의 접수 중 문제가 생겼어요/);
  assert.doesNotMatch(text(), /문의가 접수됐어요/, '실패 시 완료 화면 아님');
  assert.match(text(), /문의 유형/, '문의 작성 화면 유지');
  // 성공: 2xx → 완료 화면
  state.supportResponse = jsonRes(200, {ok: true, notified: false});
  await tap(byExact('문의 보내기'));
  await settle(80);
  assert.equal(state.calls.support.length, 2);
  assert.match(text(), /문의가 접수됐어요/, '2xx에서만 완료 화면');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 3) 직접 입력하기(수동 기록) — AI 호출 없이 저장
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  await mount();
  assert.equal(byLabel('직접 입력하기'), undefined, '홈에는 떠 있는 직접 입력하기 버튼 없음 — 채팅 안으로 통합');
  // 기록하기(채팅) 진입 시 직접 입력 버튼 제공
  await tap(byLabel('기록하기'));
  assert.ok(byLabel('직접 입력하기'), '채팅 화면에도 직접 입력하기 버튼');

  await tap(byLabel('직접 입력하기'));
  assert.match(text(), /AI 없이 직접 적어서 저장해요/);
  // 제목 없이 저장 → 오류
  await tap(document.querySelector('[data-manual-save]'));
  assert.match(text(), /제목을 입력해 주세요\./);
  // 입력 후 저장
  setInput(document.querySelector('[data-manual-field="title"] input'), '두통 진료');
  await tap(document.querySelector('[data-manual-date-unknown]'));
  setSelect(document.querySelector('[data-manual-category]'), '검사·치료');
  setInput(document.querySelector('[data-manual-field="hospital"] input'), '온유내과');
  setInput(document.querySelector('[data-manual-field="cost"] input'), '15000');
  setInput(document.querySelector('[data-manual-field="body"] textarea'), '오후에 두통이 심해서 다녀왔어요.');
  await tap(document.querySelector('[data-manual-save]'));
  await settle(60);
  assert.equal(state.calls.chat.length + state.calls.healthcard.length + state.calls.transcribe.length, 0, '수동 입력은 AI 호출 없음');
  assert.match(text(), /기록을 저장했어요!/);
  const saved = JSON.parse(window.localStorage.getItem('onrecord.entries.v1'));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].title, '두통 진료');
  assert.equal(saved[0].date, '', '날짜 미확인 허용');
  assert.equal(saved[0].dateNote, '날짜 미확인');
  assert.equal(saved[0].category, '검사·치료');
  assert.equal(saved[0].hospital, '온유내과');
  assert.equal(saved[0].cost, '15000');
  assert.match(saved[0].body, /두통이 심해서/);
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 4) AI 국외이전 동의 false → 채팅 화면 안 인라인 동의 카드 + [지금 동의하고 바로 정리하기]
  // ════════════════════════════════════════════════════════════
  resetAll(); loginScreen(); loginSession({}, {ai_transfer_agreed: false});
  state.healthCardRow = {medications: ['약A'], allergies: [], conditions: [], family_history: []}; // 건강카드가 비어있지 않아 record 모드
  await mount();
  await tap(byLabel('기록하기'));
  assert.match(text(), /진료 내용을 편하게 말해줘요/);
  assert.ok(document.querySelector('[data-inline-consent-card]'), '채팅 화면 안 인라인 동의 카드 표시');
  assert.match(text(), /지금 동의하고 바로 정리하기/);
  setInput(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), '어제 두통 있었어요');
  await tap(byLabel('전송'));
  await settle(80);
  assert.equal(state.calls.chat.length, 0, '동의 false → /api/chat 호출 없음');
  assert.ok(document.querySelector('[data-inline-consent-card]'), '동의 전에는 카드 유지');
  assert.equal(/마이 > 약관 동의 설정/.test(text()), false, '마이페이지로 보내지 않는다');
  // 음성 입력도 차단
  await tap(byLabel('음성 입력'));
  await settle(50);
  assert.equal(state.calls.transcribe.length, 0, '동의 false → /api/transcribe 호출 없음');
  assert.ok(text().includes(AI_CONSENT_MSG), '음성 입력 차단 안내');
  // 카드에서 바로 동의 → 프로필 저장 + 보내려던 내용 즉시 정리
  await tap(document.querySelector('[data-inline-consent-agree]'));
  await settle(120);
  assert.equal(state.calls.chat.length, 1, '동의 직후 보내려던 내용 /api/chat 호출');
  assert.ok(state.calls.updateUser.some(c => c.data && c.data.ai_transfer_agreed === true), 'updateUser ai_transfer_agreed: true');
  assert.equal(document.querySelector('[data-inline-consent-card]'), null, '동의 후 인라인 카드 제거');
  // AI 없이 직접 입력하기로 이동 가능
  await tap(document.querySelector('[data-manual-entry-chat]'));
  assert.match(text(), /AI 없이 직접 적어서 저장해요/, '직접 입력 모달로 전환');
  await unmount();

  // 건강카드 AI 대화(healthcard 모드)도 인라인 동의 카드로 이어서 진행
  resetAll(); loginScreen(); loginSession({}, {ai_transfer_agreed: false});
  state.healthCardRow = null; // 빈 카드 → healthcard 모드
  await mount();
  await tap(byLabel('기록하기'));
  assert.match(text(), /기본 건강카드를 먼저 만들어요/);
  assert.ok(document.querySelector('[data-inline-consent-card]'), 'healthcard 모드에서도 인라인 동의 카드');
  setInput(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), '고혈압약 먹어요');
  await tap(byLabel('전송'));
  await settle(80);
  assert.equal(state.calls.healthcard.length, 0, '동의 false → /api/health-card 호출 없음');
  await tap(document.querySelector('[data-inline-consent-agree]'));
  await settle(120);
  assert.equal(state.calls.healthcard.length, 1, '동의 직후 보내려던 건강카드 대화 진행');
  await unmount();

  // 동의 true → 호출 시 Authorization: Bearer <access_token> 자동 첨부(P0-7)
  resetAll(); loginScreen(); loginSession({}, {ai_transfer_agreed: true});
  state.healthCardRow = {medications: ['약A'], allergies: [], conditions: [], family_history: []};
  await mount();
  await tap(byLabel('기록하기'));
  setInput(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), '어제 두통 있었어요');
  await tap(byLabel('전송'));
  await settle(100);
  assert.equal(state.calls.chat.length, 1, '동의 true → /api/chat 호출');
  assert.equal(state.calls.chat[0].headers.Authorization, 'Bearer access-token', '세션 토큰 자동 첨부');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 5) 회원탈퇴 — RPC 실패 시 중단(로그아웃 금지) / 성공 시 완전 초기화
  // ════════════════════════════════════════════════════════════
  resetAll(); loginScreen(); loginSession();
  window.localStorage.setItem('healstory.some_key', 'keep');
  await mount();
  await tap(byLabel('프로필'));
  state.rpcImpl = async (name) => name === 'delete_user' ? {data: null, error: {message: 'boom'}} : {data: null, error: null};
  await tap(byContains('회원탈퇴'));
  await settle(80);
  assert.equal(state.calls.rpc.filter(c => c.name === 'delete_user').length, 1);
  assert.match(text(), /회원탈퇴에 실패했어요\. 잠시 후 다시 시도해 주세요\./);
  assert.equal(state.calls.signOut, 0, '실패 시 signOut 하지 않는다');
  assert.equal(window.localStorage.getItem('healstory.some_key'), 'keep', '실패 시 로컬 데이터 유지');
  assert.match(text(), /내 계정/, 'MY 화면 유지');
  // 성공
  state.rpcImpl = async () => ({data: null, error: null});
  await tap(byContains('회원탈퇴'));
  await settle(100);
  assert.equal(state.calls.rpc.filter(c => c.name === 'delete_user').length, 2);
  assert.equal(state.calls.signOut, 1, '성공 시 signOut');
  assert.equal(window.localStorage.length, 0, 'localStorage.clear()');
  assert.match(text(), /진료실 앞에서/, '온보딩으로 초기화');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 6) 비밀번호 찾기 redirectTo = window.location.origin · Google OAuth redirectTo 통일
  // ════════════════════════════════════════════════════════════
  resetAll(); loginScreen();
  await mount();
  assert.match(text(), /이메일 로그인/);
  await tap(byContains('아이디 찾기 · 비밀번호 찾기'));
  await tap(byExact('비밀번호 찾기'));
  setInput(document.querySelector('input[placeholder="이메일"]'), 'me@example.com');
  await tap(byExact('재설정 링크 보내기'));
  await settle(60);
  assert.equal(state.calls.resetPassword.length, 1);
  assert.equal(state.calls.resetPassword[0].email, 'me@example.com');
  assert.equal(state.calls.resetPassword[0].opts.redirectTo, 'https://localhost', 'redirectTo는 현재 origin');
  await tap(byExact('로그인으로 돌아가기'));
  await tap(byContains('Google로 계속하기'));
  assert.equal(state.calls.signOAuth.length, 1);
  assert.equal(state.calls.signOAuth[0].provider, 'google');
  assert.equal(state.calls.signOAuth[0].options.redirectTo, 'https://localhost', 'Google OAuth도 현재 origin');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 7) 비밀번호 재설정 — URL type=recovery / PASSWORD_RECOVERY → 새 비밀번호 설정 화면
  // ════════════════════════════════════════════════════════════
  resetAll(); loginScreen(); loginSession({}, {ai_transfer_agreed: true});
  state.session.access_token = 'rec-token';
  window.history.replaceState({}, '', '/#access_token=rec-token&refresh_token=r&expires_in=3600&type=recovery');
  await mount();
  assert.match(text(), /새 비밀번호 설정/, 'recovery 링크 → 전용 화면');
  const pwInputs = () => [...document.querySelectorAll('input[autocomplete="new-password"]')];
  assert.equal(pwInputs().length, 2, '새 비밀번호 · 재입력');
  assert.equal(document.querySelectorAll('button[data-password-toggle]').length, 2, '눈 토글 포함');
  assert.equal(pwInputs()[0].type, 'password');
  await tap(document.querySelector('button[data-password-toggle]'));
  assert.equal(pwInputs()[0].type, 'text', '눈 토글로 비밀번호 보기');
  // 불일치 오류
  setInput(pwInputs()[0], 'newpass123');
  setInput(pwInputs()[1], 'different1');
  await tap(byExact('비밀번호 변경하기'));
  await settle(60);
  assert.match(text(), /비밀번호가 일치하지 않아요\./);
  assert.equal(state.calls.updateUser.length, 0);
  // 일치 → updateUser → signOut → 로그인 화면 + 완료 안내
  setInput(pwInputs()[1], 'newpass123');
  await tap(byExact('비밀번호 변경하기'));
  await settle(80);
  assert.equal(state.calls.updateUser.length, 1);
  assert.deepEqual(state.calls.updateUser[0], {password: 'newpass123'});
  assert.equal(state.calls.signOut, 1, '변경 후 signOut');
  assert.match(text(), /이메일 로그인/, '로그인 화면으로 이동');
  assert.match(text(), /비밀번호를 변경했어요\. 새 비밀번호로 로그인해 주세요/, '변경 완료 안내');
  await unmount();

  // PASSWORD_RECOVERY 이벤트로도 진입
  resetAll(); loginScreen(); loginSession();
  await mount();
  assert.match(text(), /오늘의 기록/, '메인 화면');
  await act(async () => {state.authCb('PASSWORD_RECOVERY', state.session);});
  await settle(50);
  assert.match(text(), /새 비밀번호 설정/, 'PASSWORD_RECOVERY 이벤트 → 새 비밀번호 설정 화면');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 8) 게스트 → 계정 데이터 이관 (P0-4) · 기기 기록 옮기기 · 가족력 키 분리(P1-2)
  // ════════════════════════════════════════════════════════════
  resetAll(); loginScreen(); loginSession();
  window.localStorage.setItem('onrecord.entries.v1', JSON.stringify([localRecord('guest-1', '기기 기록')]));
  window.localStorage.setItem('healstory.health_card', JSON.stringify({medications: ['약A'], allergies: [], conditions: [], familyHistory: ['부 - 고혈압']}));
  await mount();
  assert.match(text(), /기기 기록을 계정으로 옮길까요\?/, '로그인 직후 1회 이관 확인 모달');
  assert.match(text(), /기기에 저장된 기록 1건과 건강카드를 계정으로 옮길까요\?/, '건수·건강카드 안내');
  await tap(byExact('옮기기'));
  await settle(120);
  assert.equal(state.calls.recUpserts.length, 1, '기록 1건 upsert');
  assert.equal(state.calls.recUpserts[0].row.id, 'guest-1');
  assert.equal(state.calls.recUpserts[0].row.user_id, 'user-1');
  assert.equal(state.calls.hcUpserts.length, 1, '건강카드 upsert');
  assert.deepEqual(state.calls.hcUpserts[0].payload.medications, ['약A']);
  assert.deepEqual(state.calls.hcUpserts[0].payload.family_history, ['부 - 고혈압']);
  assert.equal(window.localStorage.getItem('onrecord.entries.v1'), null, '성공 시 게스트 기록 정리');
  assert.equal(window.localStorage.getItem('healstory.health_card'), null, '성공 시 게스트 건강카드 정리');
  assert.equal(window.localStorage.getItem('healstory.health_card.family_history'), null, '게스트 가족력 키 정리');
  assert.deepEqual(JSON.parse(window.localStorage.getItem('healstory.health_card.family_history.user-1')), ['부 - 고혈압'], '계정별 가족력 키에 백업');
  assert.match(text(), /기기 기록을 계정으로 옮겼어요\./);
  assert.doesNotMatch(text(), /기기 기록을 계정으로 옮길까요\?/, '성공 후 모달 닫힘');
  await unmount();

  // 실패 시: 로컬 데이터 유지 + 오류 안내
  resetAll(); loginScreen(); loginSession();
  window.localStorage.setItem('onrecord.entries.v1', JSON.stringify([localRecord('guest-2', '기기 기록')]));
  state.recordsUpsertError = {message: 'insert failed'};
  await mount();
  assert.match(text(), /기기에 저장된 기록 1건을 계정으로 옮길까요\?/);
  await tap(byExact('옮기기'));
  await settle(120);
  assert.match(text(), /기기 기록을 옮기지 못했어요\. 잠시 후 다시 시도해 주세요\./);
  assert.ok(window.localStorage.getItem('onrecord.entries.v1') !== null, '실패 시 게스트 로컬 데이터 유지');
  assert.deepEqual(JSON.parse(window.localStorage.getItem('onrecord.entries.v1'))[0].id, 'guest-2');
  await unmount();

  // MY > 기기 기록 옮기기: 옮길 게 없으면 안내, 있으면 실제 이관
  resetAll(); loginScreen(); loginSession();
  await mount();
  assert.doesNotMatch(text(), /기기 기록을 계정으로 옮길까요\?/, '게스트 데이터 없으면 모달 없음');
  await tap(byLabel('프로필'));
  await tap(byContains('기기 기록 옮기기'));
  await settle(60);
  assert.match(text(), /옮길 기기 기록이 없어요/);
  await unmount();

  resetAll(); loginScreen(); loginSession();
  window.localStorage.setItem('onrecord.entries.v1', JSON.stringify([localRecord('guest-3', '기기 기록')]));
  await mount();
  // 모달을 먼저 닫고 MY의 기기 기록 옮기기로 직접 이관
  await tap(byExact('취소'));
  await tap(byLabel('프로필'));
  await tap(byContains('기기 기록 옮기기'));
  await settle(120);
  assert.equal(state.calls.recUpserts.length, 1);
  assert.equal(state.calls.recUpserts[0].row.id, 'guest-3');
  assert.equal(window.localStorage.getItem('onrecord.entries.v1'), null);
  assert.match(text(), /기기 기록을 계정으로 옮겼어요\./);
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 9) 클라우드 첨부 사진 — 서명 URL 표시 · 기록 삭제/전체 삭제 시 사진도 삭제(P0-8·P1-9)
  // ════════════════════════════════════════════════════════════
  const photoRow = (id, title) => ({
    id, user_id: 'user-1', date: today, category: '일상·증상', title, note: '메모', original: '',
    hospital: '서울병원', cost: '', planned: false, date_note: '', photos: ['storage:user-1/rec-1/a.png'],
  });
  resetAll(); loginScreen(); loginSession();
  state.recordsRows = [photoRow('rec-p1', '사진 있는 기록')];
  await mount();
  assert.ok(state.calls.signed.some(s => s.path === 'user-1/rec-1/a.png'), 'fetchRecords가 비공개 사진을 서명 URL로 조회');
  const recCard = [...document.querySelectorAll('[role="button"]')].find(el => (el.textContent || '').includes('사진 있는 기록'));
  assert.ok(recCard, '홈 기록 카드');
  await tap(recCard);
  assert.match(text(), /기록 상세/);
  const signedImg = document.querySelector('img[src*="signed.example/user-1/rec-1/a.png"]');
  assert.ok(signedImg, '상세 화면 첨부 사진은 서명 URL로 표시');
  await tap(byLabel('기록 메뉴'));
  await tap(byExact('삭제하기'));
  assert.match(text(), /이 기록을 삭제할까요\?/);
  await tap(byExact('삭제'));
  await settle(60);
  assert.ok(state.calls.recDeletes.some(d => d.col === 'id' && d.val === 'rec-p1'), '기록 행 삭제');
  assert.ok(state.calls.removed.includes('user-1/rec-1/a.png'), '기록 삭제 시 클라우드 첨부 사진도 deletePhoto로 삭제');
  await unmount();

  resetAll(); loginScreen(); loginSession();
  state.recordsRows = [photoRow('rec-p2', '전체 삭제용 기록')];
  await mount();
  await tap(byLabel('프로필'));
  await tap(byContains('내 데이터 관리'));
  const deleteAllRow = [...document.querySelectorAll('button, [role="button"]')].find(el => (el.textContent || '').includes('이 기기의 기록 모두 삭제'));
  await tap(deleteAllRow);
  assert.match(text(), /모든 기록을 삭제할까요\?/);
  await tap(byExact('모두 삭제'));
  await settle(60);
  assert.ok(state.calls.recDeletes.some(d => d.col === 'user_id' && d.val === 'user-1'), '전체 기록 행 삭제');
  assert.ok(state.calls.removed.includes('user-1/rec-1/a.png'), '전체 삭제 시 클라우드 첨부 사진도 삭제');
  await unmount();

  console.log('PASS: P0 UI — 약관 공백 해소, 고객센터(이메일·FAQ 아코디언·문의 제출/실패), 직접 입력 모달, AI 동의 차단·토큰 헤더, 회원탈퇴 성공/실패, 비밀번호 재설정(recovery·PASSWORD_RECOVERY·안내), 게스트→계정 이관(성공/실패·기기 기록 옮기기·가족력 키 분리), 첨부 사진 서명 URL 표시·삭제 연동');
  process.exit(0);
})().catch(e => {console.error(e); process.exit(1);});
