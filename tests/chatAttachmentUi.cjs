// 채팅 사진·PDF 첨부 → AI 분석(OCR) UI 통합 테스트 (jsdom + React + supabase/fetch 모킹)
// - 텍스트 없이 사진만 첨부하고 전송 → 기본 안내 문구 + attachments(inline_data용 base64) 전달
// - PDF는 3MB(base64) 초과 시 "파일이 커서 첨부만 되고 AI 자동 읽기는 건너뛰었어요" 안내 후 첨부 없이 전송
// - 한 번에 최대 3개까지만 AI 첨부
// - P0-1 AI 국외이전 동의 false → 첨부 전송도 차단
// - P0-7 로그인 세션 → Authorization: Bearer 헤더 + 클라우드 업로드 파일 원본 사용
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
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'FileReader', 'File', 'Image', 'HTMLCanvasElement']) {
  if (key in window) {
    try {Object.defineProperty(global, key, {value: window[key], configurable: true, writable: true});} catch {}
  }
}
window.HTMLElement.prototype.scrollIntoView = function () {};
// jsdom 캔버스는 2d context가 없다 → 리사이즈 실패 시 원본 그대로 첨부하는 경로를 검증한다.
window.HTMLCanvasElement.prototype.getContext = function () {return null;};
global.IS_REACT_ACT_ENVIRONMENT = true;

const AI_CONSENT_MSG = 'AI 국외이전 동의가 필요한 기능이에요. 마이 > 약관 동의 설정 또는 직접 입력을 이용해 주세요';
const DEFAULT_PROMPT = '첨부한 사진·문서 내용을 읽고 건강 기록으로 정리해 주세요.';
const SKIP_TOO_LARGE = '파일이 커서 첨부만 되고 AI 자동 읽기는 건너뛰었어요';

function jsonRes(status, payload) {
  return {ok: status >= 200 && status < 300, status, json: async () => payload};
}

const state = {};
function freshCalls() {
  return {
    signOut: 0, updateUser: [], resetPassword: [], signOAuth: [], rpc: [],
    recUpserts: [], hcUpserts: [], recDeletes: [], uploads: [], signed: [], removed: [],
    chat: [],
  };
}
function resetAll() {
  state.session = null;
  state.authCb = null;
  state.calls = freshCalls();
  state.recordsRows = [];
  state.healthCardRow = null;
  state.chatResponse = jsonRes(200, {
    intent: 'single', summary: null, items: [],
    extracted: {date: '2026-12-18', date_note: null, category: '검사·치료', title: '혈액검사 결과', hospital: '온유내과', body: 'TSH 4.2 (참고치 0.4~4.0)', cost: '12000', planned: false},
    missing: [], question: null, new_medications: [],
  });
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
    updateUser: async (attrs) => {state.calls.updateUser.push(attrs); return {data: {user: state.session?.user || null}, error: null};},
    resetPasswordForEmail: async (email, opts) => {state.calls.resetPassword.push({email, opts}); return {error: null};},
    signInWithOAuth: async (args) => {state.calls.signOAuth.push(args); return {data: null, error: null};},
  },
  rpc: async (name, args) => {state.calls.rpc.push({name, args}); return {data: null, error: null};},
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
        upsert: async (payload, opts) => {state.calls.hcUpserts.push({payload: JSON.parse(JSON.stringify(payload)), opts}); return {error: null};},
      };
    }
    if (table === 'records') {
      return {
        select() {return {order: async () => ({data: state.recordsRows, error: null})};},
        upsert: async (row, opts) => {state.calls.recUpserts.push({row: JSON.parse(JSON.stringify(row)), opts}); return {error: null};},
        delete: () => ({eq: async (col, val) => {state.calls.recDeletes.push({col, val}); return {error: null};}}),
      };
    }
    throw new Error('unexpected table ' + table);
  },
  storage: {
    from(bucket) {
      assert.equal(bucket, 'record-photos');
      return {
        upload: async (p, file, opts) => {state.calls.uploads.push({path: p, opts, size: file.size, type: file.type}); return {error: null};},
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
  if (u === '/api/chat') {
    state.calls.chat.push({headers: init.headers || {}, body: JSON.parse(init.body)});
    return state.chatResponse;
  }
  if (u === '/api/transcribe') return jsonRes(200, {text: '받아쓰기'});
  if (u === '/api/health-card') return jsonRes(200, {done: true, question: null, medications: [], allergies: [], conditions: [], familyHistory: []});
  if (String(u).startsWith('https://signed.example/')) throw new Error('서명 URL fetch 없이 원본 File을 써야 한다');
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
async function settle(ms = 30) {await act(async () => {await new Promise(r => setTimeout(r, ms));});}
async function tap(el) {
  assert.ok(el, '요소를 찾을 수 없음');
  await act(async () => {el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));});
  await settle();
}

let reactRoot;
async function mount(wait = 1700) {
  document.body.innerHTML = '<div id="root"></div>';
  reactRoot = createRoot(document.getElementById('root'));
  await act(async () => {reactRoot.render(React.createElement(App));});
  await settle(wait);
}
async function unmount() {await act(async () => {reactRoot.unmount();});}

function deviceMode() {
  // AI 채팅·첨부 전송은 로그인 후에만 쓸 수 있다 — 기본 건강카드가 있는 로그인 사용자로 연다.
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
function loginSession(metaOver = {}) {state.session = {access_token: 'access-token', user: loggedInUser(metaOver)};}

const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const PNG_B64 = Buffer.from(PNG_BYTES).toString('base64');
const PDF_BYTES = Uint8Array.from(Buffer.from('%PDF-1.4 receipt'));
const PDF_B64 = Buffer.from(PDF_BYTES).toString('base64');

async function openChat() {
  await tap(byLabel('기록하기'));
  assert.ok(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), '채팅 입력창');
}
async function attachFiles(files) {
  const input = document.querySelector('input[type="file"][accept*=".pdf"]');
  assert.ok(input, '파일 첨부 input');
  Object.defineProperty(input, 'files', {value: files, configurable: true});
  await act(async () => {input.dispatchEvent(new window.Event('change', {bubbles: true}));});
  await settle(120);
}
function photoCount() {return document.querySelectorAll('[data-chat-photo]').length;}

(async () => {
  // ════════════════════════════════════════════════════════════
  // 1) 로그인 사용자: 텍스트 없이 사진만 첨부 → 전송 버튼 활성화 + 기본 문구 + attachments 전달
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  await mount();
  await openChat();
  assert.equal(byLabel('음성 대화'), undefined, '중복 음성 대화 버튼 없음(음성 입력 + 보내기 구조)');
  assert.ok(byLabel('음성 입력'), '음성 입력(mic) 버튼 유지');
  const sendBefore = byLabel('전송');
  assert.ok(sendBefore, '보내기 버튼(arrow_upward)은 항상 표시');
  assert.equal(sendBefore.getAttribute('data-can-send'), 'false', '첨부 전에는 보내기 비활성');
  assert.equal(sendBefore.disabled, true, '첨부 전에는 보내기 비활성');
  assert.equal((sendBefore.textContent || '').trim(), 'arrow_upward', '보내기 아이콘은 arrow_upward');
  await attachFiles([new window.File([PNG_BYTES], 'receipt.png', {type: 'image/png'})]);
  assert.equal(photoCount(), 1, '첨부 사진 미리보기');
  assert.match(text(), /첨부한 사진·PDF는 전송하면 AI가 읽어 건강 기록으로 정리해요/, '채팅 첨부 안내 문구');
  const sendBtn = byLabel('전송');
  assert.ok(sendBtn, '텍스트가 비어도 사진이 있으면 전송 버튼(arrow_upward)');
  assert.equal(sendBtn.getAttribute('data-can-send'), 'true');
  assert.equal(sendBtn.disabled, false, '첨부 시 보내기 활성');
  await tap(sendBtn);
  await settle(120);
  assert.equal(state.calls.chat.length, 1, '/api/chat 1회 호출');
  const req1 = state.calls.chat[0];
  assert.equal(req1.headers.Authorization, 'Bearer access-token', '로그인 세션 토큰을 Authorization 헤더로 첨부');
  assert.equal(req1.body.messages[req1.body.messages.length - 1].content, DEFAULT_PROMPT, '텍스트 없으면 기본 안내 문구로 전송');
  assert.equal(req1.body.attachments.length, 1, 'attachments 1개');
  assert.deepEqual(req1.body.attachments[0], {mimeType: 'image/png', data: PNG_B64}, 'MIME + base64 data');
  assert.match(text(), /혈액검사 결과/, '추출된 기록 미리보기 표시');
  assert.match(text(), /온유내과/);
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 2) 텍스트와 사진을 함께 보내면 입력한 텍스트가 그대로 메시지가 된다
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  await mount();
  await openChat();
  await attachFiles([new window.File([PNG_BYTES], 'receipt.png', {type: 'image/png'})]);
  const ta = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  await act(async () => {setter.call(ta, '12월 18일 검사 결과지야'); ta.dispatchEvent(new window.Event('input', {bubbles: true}));});
  await tap(byLabel('전송'));
  await settle(120);
  assert.equal(state.calls.chat.length, 1);
  const msgs2 = state.calls.chat[0].body.messages;
  assert.equal(msgs2[msgs2.length - 1].content, '12월 18일 검사 결과지야');
  assert.equal(state.calls.chat[0].body.attachments.length, 1, '텍스트와 함께여도 첨부 전달');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 3) PDF 첨부 → application/pdf로 전달
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  await mount();
  await openChat();
  await attachFiles([new window.File([PDF_BYTES], 'result.pdf', {type: 'application/pdf'})]);
  assert.equal(document.querySelectorAll('[data-chat-photo="pdf"]').length, 1, 'PDF 미리보기');
  await tap(byLabel('전송'));
  await settle(120);
  assert.equal(state.calls.chat.length, 1);
  assert.deepEqual(state.calls.chat[0].body.attachments, [{mimeType: 'application/pdf', data: PDF_B64}], 'PDF base64 첨부');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 4) 3MB(base64) 초과 PDF → 첨부만 하고 AI 자동 읽기 건너뜀 안내 + attachments 없이 전송
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  await mount();
  await openChat();
  const bigPdf = new window.File([new Uint8Array(2_400_000)], 'big-scan.pdf', {type: 'application/pdf'});
  await attachFiles([bigPdf]);
  assert.equal(document.querySelectorAll('[data-chat-photo="pdf"]').length, 1, '큰 PDF도 기록 첨부로는 올라감');
  assert.ok(text().includes(SKIP_TOO_LARGE), '3MB 초과 안내 문구 표시');
  await tap(byLabel('전송'));
  await settle(150);
  assert.equal(state.calls.chat.length, 1, 'AI 채팅 호출은 됨');
  assert.equal(state.calls.chat[0].body.attachments, undefined, '큰 PDF는 attachments에서 제외');
  assert.equal(state.calls.chat[0].body.messages[state.calls.chat[0].body.messages.length - 1].content, DEFAULT_PROMPT);
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 5) 한 번에 최대 3개까지만 AI 첨부
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  await mount();
  await openChat();
  await attachFiles([0, 1, 2, 3].map(i => new window.File([PNG_BYTES], `p${i}.png`, {type: 'image/png'})));
  assert.equal(photoCount(), 4, '첨부 미리보기 4개');
  await tap(byLabel('전송'));
  await settle(120);
  assert.equal(state.calls.chat.length, 1);
  assert.equal(state.calls.chat[0].body.attachments.length, 3, 'AI 첨부는 최대 3개');
  assert.match(text(), /사진·PDF는 한 번에 최대 3개까지 AI가 읽을 수 있어요/, '최대 3개 안내');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 6) P0-1: AI 국외이전 동의 false → 사진 첨부 전송도 차단
  // ════════════════════════════════════════════════════════════
  resetAll(); loginScreen(); loginSession({ai_transfer_agreed: false});
  state.healthCardRow = {medications: ['약A'], allergies: [], conditions: [], family_history: []};
  await mount();
  await openChat();
  await attachFiles([new window.File([PNG_BYTES], 'receipt.png', {type: 'image/png'})]);
  assert.ok(byLabel('전송'), '첨부 시 전송 버튼');
  await tap(byLabel('전송'));
  await settle(100);
  assert.equal(state.calls.chat.length, 0, '동의 false → 첨부 전송도 /api/chat 호출 없음');
  assert.ok(document.querySelector('[data-inline-consent-card]'), '채팅 화면 안 인라인 AI 동의 카드 표시');
  assert.match(text(), /지금 동의하고 바로 정리하기/);
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 7) P0-7: 로그인 세션 → 클라우드 업로드 + Authorization Bearer + 원본 파일로 attachments 구성
  // ════════════════════════════════════════════════════════════
  resetAll(); loginScreen(); loginSession({ai_transfer_agreed: true});
  state.healthCardRow = {medications: ['약A'], allergies: [], conditions: [], family_history: []};
  await mount();
  await openChat();
  await attachFiles([new window.File([PNG_BYTES], 'receipt.png', {type: 'image/png'})]);
  assert.equal(state.calls.uploads.length, 1, '클라우드 사진 업로드');
  assert.equal(state.calls.signed.length, 1, '서명 URL 발급');
  assert.equal(photoCount(), 1);
  await tap(byLabel('전송'));
  await settle(150);
  assert.equal(state.calls.chat.length, 1, '동의 true → /api/chat 호출');
  assert.equal(state.calls.chat[0].headers.Authorization, 'Bearer access-token', '세션 토큰 자동 첨부(P0-7)');
  assert.equal(state.calls.chat[0].body.attachments.length, 1);
  assert.deepEqual(state.calls.chat[0].body.attachments[0], {mimeType: 'image/png', data: PNG_B64}, '서명 URL 재다운로드 없이 업로드한 원본 사용');
  await unmount();

  console.log('PASS: 채팅 첨부 UI — 사진만 전송(기본 문구·attachments), 텍스트+사진, PDF, 3MB 초과 PDF 건너뜀 안내, 최대 3개, 동의 false 차단, 로그인 Bearer + 클라우드 원본 첨부');
})().catch(e => {console.error(e); process.exit(1);});
