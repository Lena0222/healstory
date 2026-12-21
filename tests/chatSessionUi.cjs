// 채팅 세션 유지 + 컨텍스트 경량화 + 방법 A(pending_chat_drafts) UI 통합 테스트 (jsdom + React)
// - 대화·미리보기 초안이 채팅창을 닫거나 앱을 다시 열어도 localStorage(사용자별 키)에서 복원된다.
// - /api/chat에는 저장 완료 표시 이후의 새 주제·최근 6개 메시지만 보낸다(컨텍스트 경량화).
// - 기록 저장 후 저장 완료 표시(saved)가 채팅에 남고 다음 메시지는 새 주제로만 전송된다.
// - past 모드 여러 줄 전송 시 진행 문구를 보여주고, past 요청엔 기록 목록 context를 싣지 않는다.
// - 로그인 사용자의 ready 백그라운드 초안은 홈 배너로 안내되고 눌러서 미리보기를 열거나 닫기(dismissed)할 수 있다.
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
window.HTMLCanvasElement.prototype.getContext = function () {return null;};
global.IS_REACT_ACT_ENVIRONMENT = true;

function jsonRes(status, payload) {
  return {ok: status >= 200 && status < 300, status, json: async () => payload};
}

const state = {};
function resetAll() {
  state.session = null;
  state.authCb = null;
  state.calls = {chat: [], pendingUpdates: [], pendingSelects: []};
  state.chatResponder = null;
  state.recordsRows = [];
  state.healthCardRow = null;
  state.pendingRows = [];
  state.pendingSequence = null;
  state.pendingError = null;
  state.pendingTableMissing = false;
  window.localStorage.clear();
  window.history.replaceState({}, '', '/');
  window.confirm = () => true;
}

const supabaseMock = {
  auth: {
    getSession: async () => ({data: {session: state.session}}),
    getUser: async () => ({data: {user: state.session?.user || null}}),
    onAuthStateChange: (cb) => {state.authCb = cb; return {data: {subscription: {unsubscribe() {}}}};},
    signOut: async () => {state.session = null; if (state.authCb) state.authCb('SIGNED_OUT', null); return {error: null};},
    updateUser: async () => ({data: {user: state.session?.user || null}, error: null}),
    resetPasswordForEmail: async () => ({error: null}),
    signInWithOAuth: async () => ({data: null, error: null}),
  },
  rpc: async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function'}}),
  from(table) {
    if (table === 'profiles') {
      return {
        select() {
          const chain = {
            eq() {
              return {maybeSingle: async () => ({data: null, error: null})};
            },
          };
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
        select() {return {order: async () => ({data: state.recordsRows, error: null})};},
        upsert: async () => ({error: null}),
        delete: () => ({eq: async () => ({error: null})}),
      };
    }
    if (table === 'pending_chat_drafts') {
      if (state.pendingTableMissing) throw new Error("relation \"public.pending_chat_drafts\" does not exist");
      return {
        select() {
          const chain = {
            _in: null,
            in(col, vals) {chain._in = {col, vals}; return chain;},
            order() {return chain;},
            limit() {return chain;},
            then(onFulfilled, onRejected) {
              state.calls.pendingSelects.push(chain._in ? {...chain._in} : null);
              const rows = state.pendingSequence && state.pendingSequence.length > 1
                ? state.pendingSequence.shift()
                : state.pendingRows;
              return Promise.resolve({data: rows, error: state.pendingError}).then(onFulfilled, onRejected);
            },
          };
          return chain;
        },
        update(payload) {
          const rec = {payload};
          return {
            eq: async (col, val) => {
              rec.col = col; rec.val = val;
              state.calls.pendingUpdates.push(rec);
              return {error: null};
            },
          };
        },
      };
    }
    throw new Error('unexpected table ' + table);
  },
  storage: {
    from() {
      return {
        upload: async () => ({error: null}),
        createSignedUrl: async () => ({data: {signedUrl: 'https://signed.example/x'}, error: null}),
        getPublicUrl: (p) => ({data: {publicUrl: `https://xyz.supabase.co/storage/v1/object/public/record-photos/${p}`}}),
        remove: async () => ({error: null}),
      };
    },
  },
};

global.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u === '/api/chat') {
    const body = JSON.parse(init.body);
    state.calls.chat.push({headers: init.headers || {}, body});
    const idx = state.calls.chat.length;
    if (state.chatResponder) return state.chatResponder(body, idx);
    return jsonRes(200, {intent: 'single', summary: null, items: [], extracted: null, missing: [], question: '조금 더 알려주세요.', new_medications: []});
  }
  if (u === '/api/transcribe') return jsonRes(200, {text: '받아쓰기'});
  if (u === '/api/health-card') return jsonRes(200, {done: true, question: null, medications: [], allergies: [], conditions: [], familyHistory: []});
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
const chatSession = loadFile(path.join(root, 'src/lib/chatSession.ts'));
const App = loadFile(path.join(root, 'src/App.tsx')).default;

// ── helpers ──
function text() {return document.body.textContent || '';}
function buttons() {return [...document.querySelectorAll('button')];}
function byLabel(label) {return buttons().find(b => b.getAttribute('aria-label') === label);}
function byText(t) {return buttons().find(b => (b.textContent || '').trim() === t);}
function reviewConfirmButton() {return buttons().find(b => (b.textContent || '').trim() === '기록하기' && b.getAttribute('aria-label') !== '기록하기');}
function click(el) {assert.ok(el, '요소를 찾을 수 없음'); el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));}
async function settle(ms = 30) {await act(async () => {await new Promise(r => setTimeout(r, ms));});}
async function tap(el) {await act(async () => {click(el);}); await settle();}
function setInput(el, value) {
  assert.ok(el, '입력칸을 찾을 수 없음');
  const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new window.Event('input', {bubbles: true}));
}
async function typeAndSend(message) {
  const ta = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
  assert.ok(ta, '채팅 입력창');
  await act(async () => {setInput(ta, message);});
  const send = byLabel('전송');
  assert.ok(send, '전송 버튼');
  await act(async () => {click(send);});
  await settle(80);
}

let reactRoot;
async function mount(wait = 1750) {
  document.body.innerHTML = '<div id="root"></div>';
  reactRoot = createRoot(document.getElementById('root'));
  await act(async () => {reactRoot.render(React.createElement(App));});
  await settle(wait);
}
async function unmount() {await act(async () => {reactRoot.unmount();});}

function deviceMode() {
  window.localStorage.setItem('healstory.first_run.done', '1');
  window.localStorage.setItem('storage_mode', 'device');
}
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function loggedInUser() {
  return {
    id: 'user-1', email: 'me@example.com', created_at: '2026-01-01T00:00:00.000Z',
    app_metadata: {provider: 'email'}, identities: [{provider: 'email'}],
    user_metadata: {
      nickname: '지현', username: 'jihyun_01', terms_agreed_at: '2026-12-16T00:00:00.000Z',
      sensitive_agreed_at: '2026-12-16T00:00:00.000Z', ai_transfer_agreed: true, marketing_agreed: false,
    },
  };
}
function loginSession() {
  window.localStorage.setItem('healstory.first_run.done', '1');
  state.session = {access_token: 'access-token', user: loggedInUser()};
}

const questionReply = (q) => ({intent: 'single', summary: null, items: [], extracted: null, missing: [], question: q, new_medications: []});
const singleReply = (title) => ({
  intent: 'single', summary: null, items: [],
  extracted: {date: todayStr(), date_note: null, category: '일상·증상', title, hospital: '온유내과', body: '두통', cost: null, planned: false},
  missing: [], question: null, new_medications: [],
});

(async () => {
  // ════════════════════════════════════════════════════════════
  // 0) chatSession 유틸 — 사용자별 키·복원 검증·/api/chat 메시지 자르기
  // ════════════════════════════════════════════════════════════
  assert.equal(chatSession.chatSessionKey('user-1'), 'healstory.chat_session.user-1');
  assert.equal(chatSession.chatSessionKey(null), 'healstory.chat_session.guest');
  assert.equal(chatSession.CHAT_API_MAX_MESSAGES, 6, '최근 6개 메시지');

  const longMsgs = [
    {role: 'user', content: 'm1'}, {role: 'assistant', content: 'a1'},
    {role: 'user', content: 'm2'}, {role: 'assistant', content: 'a2'},
    {role: 'user', content: 'm3'}, {role: 'assistant', content: 'a3'},
    {role: 'user', content: 'm4'}, {role: 'assistant', content: 'a4'},
    {role: 'user', content: 'm5'},
  ];
  const sliced = chatSession.sliceMessagesForChatApi(longMsgs);
  assert.ok(sliced.length <= 6, `최근 6개 이하로 자른다 (${sliced.length})`);
  assert.equal(sliced[0].role, 'user', '맨 앞 assistant 말풍선은 떼어 user로 시작');
  assert.equal(sliced.length, 5, '최근 6개에서 앞 assistant를 떼면 5개');
  assert.equal(sliced[0].content, 'm3');
  assert.equal(sliced[sliced.length - 1].content, 'm5');
  assert.equal(sliced.some(m => m.content === 'a1' || m.content === 'm1' || m.content === 'm2'), false, '오래된 메시지 제외');

  const withSaved = [
    {role: 'user', content: 'old user'}, {role: 'assistant', content: 'old ai'},
    {role: 'assistant', content: '✅ 기록을 저장했어요!', saved: true},
    {role: 'user', content: 'new topic'},
  ];
  const sliced2 = chatSession.sliceMessagesForChatApi(withSaved);
  assert.deepEqual(sliced2, [{role: 'user', content: 'new topic'}], '저장 완료 표시 이후 새 주제만 보낸다');
  assert.equal('saved' in sliced2[0], false, 'saved 표시는 서버로 보내지 않는다');

  // 손상된 저장값은 null, 빈 세션은 저장하지 않음
  window.localStorage.setItem('healstory.chat_session.guest', '{broken');
  assert.equal(chatSession.loadChatSession('healstory.chat_session.guest'), null);
  window.localStorage.clear();
  chatSession.saveChatSession('healstory.chat_session.guest', chatSession.emptyChatSession());
  assert.equal(window.localStorage.getItem('healstory.chat_session.guest'), null);

  // ════════════════════════════════════════════════════════════
  // 1) 대화 유지 — 채팅창을 닫거나 앱을 다시 열어도 대화가 남는다 (guest 키)
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  state.chatResponder = () => jsonRes(200, questionReply('어느 병원에 다녀오셨나요?'));
  await mount();
  await tap(byLabel('기록하기'));
  await tap(byText('진료를 다녀왔어요'));
  await settle(100);
  assert.match(text(), /어느 병원에 다녀오셨나요\?/);
  const saved1 = JSON.parse(window.localStorage.getItem('healstory.chat_session.guest') || 'null');
  assert.ok(saved1, 'guest 세션 키에 저장');
  assert.equal(saved1.chatMessages.length, 2, '사용자 메시지 + AI 질문 저장');
  assert.equal(saved1.chatMessages[0].content, '진료를 다녀왔어요');

  // 채팅창 닫고 다시 열기 → 대화 유지
  await tap(byLabel('뒤로가기'));
  await tap(byLabel('기록하기'));
  assert.match(text(), /어느 병원에 다녀오셨나요\?/, '채팅창을 닫았다 열어도 대화가 그대로');
  assert.equal(document.querySelector('[data-chat-message="user"]').textContent, '진료를 다녀왔어요');
  await unmount();

  // 앱 재시작(새 마운트) → 대화 복원
  await mount();
  await tap(byLabel('기록하기'));
  assert.match(text(), /어느 병원에 다녀오셨나요\?/, '앱을 다시 열어도 대화 복원');
  assert.equal(document.querySelector('[data-chat-message="user"]').textContent, '진료를 다녀왔어요');
  await unmount();

  // 계정별 키 분리 — guest 세션은 로그인 사용자 키로 넘어가지 않는다
  window.localStorage.setItem('healstory.chat_session.user-1', JSON.stringify({
    chatMessages: [{role: 'user', content: '내 계정 대화'}], draft: null, batchDrafts: [], newMedSuggestion: [], chatStep: 'greeting', chatMode: 'record', chatQuestion: null, chatExtracted: null,
  }));
  window.localStorage.setItem('healstory.chat_session.guest', JSON.stringify({
    chatMessages: [{role: 'user', content: '게스트 대화'}], draft: null, batchDrafts: [], newMedSuggestion: [], chatStep: 'greeting', chatMode: 'record', chatQuestion: null, chatExtracted: null,
  }));
  resetAll(); loginSession();
  window.localStorage.setItem('healstory.chat_session.user-1', JSON.stringify({
    chatMessages: [{role: 'user', content: '내 계정 대화'}], draft: null, batchDrafts: [], newMedSuggestion: [], chatStep: 'greeting', chatMode: 'record', chatQuestion: null, chatExtracted: null,
  }));
  window.localStorage.setItem('healstory.chat_session.guest', JSON.stringify({
    chatMessages: [{role: 'user', content: '게스트 대화'}], draft: null, batchDrafts: [], newMedSuggestion: [], chatStep: 'greeting', chatMode: 'record', chatQuestion: null, chatExtracted: null,
  }));
  await mount();
  await tap(byLabel('기록하기'));
  assert.match(text(), /내 계정 대화/, '로그인 사용자 키의 대화만 복원');
  assert.doesNotMatch(text(), /게스트 대화/, '다른(게스트) 대화가 섞이지 않는다');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 2) 미리보기 초안 유지 → 앱 재시작 후 저장 → 저장 완료 표시 + 다음 주제 분리
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  state.chatResponder = () => jsonRes(200, singleReply('두통 진료'));
  await mount();
  await tap(byLabel('기록하기'));
  await typeAndSend('어제 두통으로 온유내과 다녀왔어요');
  assert.match(text(), /이렇게 기록할까요\?/, '미리보기 카드');
  assert.match(text(), /두통 진료/);
  await unmount();

  // 앱 재시작 → 미리보기 초안 복원
  await mount();
  await tap(byLabel('기록하기'));
  assert.match(text(), /이렇게 기록할까요\?/, '앱을 다시 열어도 미리보기 초안이 남아 있다');
  assert.match(text(), /두통 진료/);

  // 저장 → 로컬 기록 저장 + 저장 완료 표시가 세션에 남는다
  await tap(reviewConfirmButton());
  await settle(80);
  const recs = JSON.parse(window.localStorage.getItem('onrecord.entries.v1') || '[]');
  assert.equal(recs.length, 1, '기록 1건 저장');
  assert.equal(recs[0].title, '두통 진료');
  assert.doesNotMatch(text(), /이렇게 기록할까요\?/, '저장 후 미리보기 닫힘');
  const savedSession = JSON.parse(window.localStorage.getItem('healstory.chat_session.guest') || 'null');
  assert.ok(savedSession, '세션 유지');
  assert.ok(savedSession.chatMessages.some(m => m.saved === true && /기록을 저장했어요/.test(m.content)), '저장 완료 표시가 채팅 내역에 남는다');

  // 채팅 다시 열기 → 저장 완료 말풍선 표시
  await tap(byLabel('기록하기'));
  const savedBubble = document.querySelector('[data-chat-saved="1"]');
  assert.ok(savedBubble, '저장 완료 표시 말풍선');
  assert.match(savedBubble.textContent, /기록을 저장했어요/);
  assert.doesNotMatch(text(), /이렇게 기록할까요\?/);

  // 다음 기록은 새 주제만 전송(이전 대화·저장 표시 제외)
  state.chatResponder = () => jsonRes(200, {intent: 'summary', summary: '새 주제 요약이에요', items: [], extracted: null, missing: [], question: null, new_medications: []});
  await typeAndSend('오늘 새 증상이 생겼어요');
  const nextCall = state.calls.chat[state.calls.chat.length - 1];
  assert.equal(nextCall.body.messages.length, 1, '저장 완료 표시 이후 새 주제만 /api/chat에 전송');
  assert.equal(nextCall.body.messages[0].content, '오늘 새 증상이 생겼어요');
  assert.equal(nextCall.body.messages.some(m => m.content === '어제 두통으로 온유내과 다녀왔어요'), false, '이전 주제 메시지 제외');
  assert.equal(JSON.stringify(nextCall.body).includes('"saved"'), false, 'saved 표시는 전송하지 않는다');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 3) past 모드 여러 줄 — 진행 문구 + 기록 목록 context 미전송
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  window.localStorage.setItem('onrecord.entries.v1', JSON.stringify([
    {id: 'r1', date: todayStr(), dateNote: '', category: '검사·치료', title: '기존 혈액검사', hospital: '온유내과', body: 'TSH', original: '혈액검사', cost: '12000', planned: false, photos: []},
  ]));
  let releaseSecond = null;
  state.chatResponder = (body, idx) => {
    if (body.mode === 'past' && idx === 1) return jsonRes(200, questionReply('언제쯤 다녀오셨나요?'));
    return new Promise((resolve) => {releaseSecond = () => resolve(jsonRes(200, questionReply('어느 병원이었나요?')));});
  };
  await mount();
  await tap(byLabel('기록하기'));
  await tap(byText('예전에 다녀온 진료 추가하기'));
  await settle(100);
  assert.match(text(), /언제쯤 다녀오셨나요\?/);
  assert.equal(state.calls.chat[0].body.mode, 'past');
  assert.equal('records' in state.calls.chat[0].body.context, false, 'past 요청 context에는 기록 목록을 싣지 않는다');
  assert.ok(state.calls.chat[0].body.context.healthCard, 'past 요청에도 건강카드는 전달');

  // 여러 줄 입력을 past 모드에서 전송 → 응답 대기 중 진행 문구
  const ta = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
  await act(async () => {setInput(ta, '2021년 겨울 치과 스케일링 5만원\n2019년 봄 내과 위내시경 12만원');});
  await act(async () => {click(byLabel('전송'));});
  await settle(20);
  const progress = document.querySelector('[data-chat-progress="1"]');
  assert.ok(progress, '진행 문구 표시');
  assert.match(progress.textContent, /이전 기록을 하나씩 정리하고 있어요 \(10~20초 정도 걸려요\)/);
  assert.ok(releaseSecond, '응답 대기 중');
  assert.equal(state.calls.chat.length, 2);
  assert.equal(state.calls.chat[1].body.mode, 'past', '후속 답변도 past 모드');
  await act(async () => {releaseSecond();});
  await settle(60);
  assert.match(text(), /어느 병원이었나요\?/);
  assert.equal(document.querySelector('[data-chat-progress="1"]'), null, '응답 후 진행 문구 사라짐');
  await unmount();
  // 사진 2장 이상 안내 문구가 코드에 있다
  const appSource = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  assert.match(appSource, /사진을 하나씩 읽고 정리하고 있어요 \(10~20초 정도 걸려요\)/, '사진 2장 이상 진행 문구');

  // ════════════════════════════════════════════════════════════
  // 4) 방법 A — 백그라운드 초안(ready) 홈 배너 → 눌러서 미리보기 복원 / 닫기(dismissed)
  // ════════════════════════════════════════════════════════════
  const pendingReady = {
    id: 'p-ready-1', mode: 'record', status: 'ready',
    user_messages: [{role: 'user', content: '어제 두통으로 온유내과 다녀왔어요'}],
    result_json: singleReply('두통 진료'), error_message: null,
    created_at: '2026-12-21T05:00:00.000Z', updated_at: '2026-12-21T05:00:10.000Z',
  };
  resetAll(); loginSession();
  state.pendingRows = [pendingReady];
  await mount();
  const banner = document.querySelector('[data-pending-draft-banner="ready"]');
  assert.ok(banner, '로그인 사용자 홈 상단 ready 배너');
  assert.match(banner.textContent, /아까 보내신 기록 정리가 끝났어요! 등록할까요\?/);
  assert.deepEqual(state.calls.pendingSelects[0], {col: 'status', vals: ['processing', 'ready']}, 'processing/ready만 조회');
  await tap(document.querySelector('[data-pending-draft-open]'));
  await settle(80);
  assert.match(text(), /이렇게 기록할까요\?/, '배너를 누르면 미리보기 카드가 바로 열린다');
  assert.match(text(), /두통 진료/);
  assert.equal(state.calls.pendingUpdates.some(u => u.payload.status === 'dismissed' && u.val === 'p-ready-1'), true, '복원 후 dismissed 처리');
  await unmount();

  // 닫기 버튼 → 배너 제거 + status='dismissed'
  resetAll(); loginSession();
  state.pendingRows = [pendingReady];
  await mount();
  assert.ok(document.querySelector('[data-pending-draft-banner="ready"]'));
  await tap(document.querySelector('[data-pending-draft-dismiss]'));
  assert.equal(document.querySelector('[data-pending-draft-banner]'), null, '닫으면 배너 제거');
  assert.equal(state.calls.pendingUpdates.some(u => u.payload.status === 'dismissed' && u.val === 'p-ready-1'), true, '닫기 → status dismissed');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 5) 방법 A — processing 건은 3초 간격으로 완료 확인 → ready로 바뀌면 배너 갱신
  // ════════════════════════════════════════════════════════════
  resetAll(); loginSession();
  const pendingProcessing = {...pendingReady, status: 'processing', result_json: null};
  state.pendingRows = [pendingReady];
  state.pendingSequence = [[pendingProcessing], [pendingReady]];
  await mount();
  const procBanner = document.querySelector('[data-pending-draft-banner="processing"]');
  assert.ok(procBanner, 'processing 배너');
  assert.match(procBanner.textContent, /아까 보내신 기록을 정리하고 있어요/);
  assert.equal(document.querySelector('[data-pending-draft-open]'), null, 'processing 중에는 등록 버튼 없음');
  await settle(3300); // 3초 폴링 후 ready
  const readyBanner = document.querySelector('[data-pending-draft-banner="ready"]');
  assert.ok(readyBanner, '폴링 후 ready 배너로 갱신');
  assert.match(readyBanner.textContent, /등록할까요\?/);
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 6) 방법 A — 테이블 미존재(42P01)여도 앱은 조용히 정상 동작
  // ════════════════════════════════════════════════════════════
  resetAll(); loginSession();
  state.pendingTableMissing = true;
  await mount();
  assert.equal(document.querySelector('[data-pending-draft-banner]'), null, '테이블 없으면 배너 없음');
  assert.match(text(), /오늘의 기록/, '홈 화면 정상 렌더');
  await unmount();

  console.log('PASS: 채팅 세션·컨텍스트 경량화·방법 A UI — 사용자별 localStorage 복원(닫기/재시작/계정 분리), 저장 완료 표시 + 다음 주제만 전송(최근 6개), past 진행 문구·기록 목록 context 제외, pending_chat_drafts ready 배너→미리보기/dismissed·processing 3초 폴링·테이블 미존재 graceful');
})().catch(e => {console.error(e); process.exit(1);});
