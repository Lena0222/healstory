// MY > 약관 동의 설정 UI 통합 테스트 (jsdom + React + supabase/fetch 모킹)
// - 로그인 사용자 MY 탭에 '약관 동의 설정' 행 표시(기기 저장 모드는 미표시)
// - 필수 동의 4항목 '동의함' 배지 + 약관 문서 '보기'(PolicyOverlay)
// - 선택 동의 2항목 토글(role=switch, aria-checked, 터치 타깃 48px 이상)
// - AI 국외 이전 동의 ON → profiles upsert + auth.updateUser 동기화 + 스낵바,
//   새로고침 없이 aiConsentBlocked 해제되어 AI 채팅 호출 가능 / OFF 시 다시 차단
// - 저장 실패 시 이전 상태로 롤백 + 오류 스낵바
// - 레거시/부분 프로필(아이디·약관 시각 없음)은 동의 컬럼만 upsert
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
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (key in window) {
    try {Object.defineProperty(global, key, {value: window[key], configurable: true, writable: true});} catch {}
  }
}
window.HTMLElement.prototype.scrollIntoView = function () {};
global.IS_REACT_ACT_ENVIRONMENT = true;

const AI_CONSENT_MSG = 'AI 기록 정리를 쓰려면 동의가 필요해요';

function jsonRes(status, payload) {
  return {ok: status >= 200 && status < 300, status, json: async () => payload};
}

const state = {};
function freshCalls() {
  return {profileUpserts: [], updateUser: [], chat: [], transcribe: [], healthcard: []};
}
function resetAll() {
  state.session = null;
  state.authCb = null;
  state.calls = freshCalls();
  state.profiles = {};
  state.profileTableMissing = false;
  state.profileUpsertError = null;
  state.updateUserError = null;
  state.recordsRows = [];
  state.healthCardRow = null;
  window.localStorage.clear();
  window.history.replaceState({}, '', '/');
}

const supabaseMock = {
  auth: {
    getSession: async () => ({data: {session: state.session}}),
    getUser: async () => ({data: {user: state.session?.user || null}}),
    onAuthStateChange: (cb) => {state.authCb = cb; return {data: {subscription: {unsubscribe() {}}}};},
    signOut: async () => {state.session = null; if (state.authCb) state.authCb('SIGNED_OUT', null); return {error: null};},
    updateUser: async (attrs) => {
      state.calls.updateUser.push(JSON.parse(JSON.stringify(attrs)));
      if (state.updateUserError) return {data: {user: null}, error: {message: state.updateUserError}};
      const cur = state.session?.user;
      if (cur) {
        const updated = {...cur, user_metadata: {...(cur.user_metadata || {}), ...(attrs.data || {})}};
        state.session = {...state.session, user: updated};
        if (state.authCb) state.authCb('USER_UPDATED', state.session);
      }
      return {data: {user: state.session?.user || null}, error: null};
    },
  },
  rpc: async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function'}}),
  from(table) {
    if (table === 'profiles') {
      return {
        select() {
          const chain = {
            eq(col, val) {
              const maybeSingle = async () => {
                if (state.profileTableMissing) return {data: null, error: {code: '42P01', message: 'relation "public.profiles" does not exist'}};
                const row = Object.values(state.profiles).find(p => p[col] === val) || null;
                return {data: row, error: null};
              };
              return {maybeSingle};
            },
          };
          return chain;
        },
        upsert(payload, opts) {
          state.calls.profileUpserts.push({payload: JSON.parse(JSON.stringify(payload)), opts});
          if (state.profileUpsertError) return Promise.resolve({error: state.profileUpsertError});
          if (state.profileTableMissing) return Promise.resolve({error: {code: '42P01', message: 'relation "public.profiles" does not exist'}});
          state.profiles[payload.id] = {...(state.profiles[payload.id] || {}), ...payload};
          return Promise.resolve({error: null});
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
        upsert: async () => ({error: null}),
        delete: () => ({eq: async () => ({error: null})}),
      };
    }
    throw new Error('unexpected table ' + table);
  },
};

global.fetch = async (url, init = {}) => {
  const u = String(url);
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
function byContains(label) {return buttons().find(b => (b.textContent || '').includes(label));}
function topBack() {return buttons().filter(b => b.getAttribute('aria-label') === '뒤로가기').pop();} // 겹쳐 열린 맨 위 오버레이의 뒤로가기
function click(el) {assert.ok(el, '요소를 찾을 수 없음'); el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));}
function setInput(el, value) {
  assert.ok(el, '입력칸을 찾을 수 없음');
  const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new window.Event('input', {bubbles: true}));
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

function deviceMode() {
  window.localStorage.setItem('healstory.first_run.done', '1');
  window.localStorage.setItem('storage_mode', 'device');
}
function loggedInUser(over = {}, metaOver = {}) {
  return {
    id: 'user-1', email: 'me@example.com', created_at: '2026-01-01T00:00:00.000Z',
    app_metadata: {provider: 'email'}, identities: [{provider: 'email'}],
    user_metadata: {
      nickname: '지현', username: 'jihyun_01', terms_agreed_at: '2026-12-16T00:00:00.000Z',
      sensitive_agreed_at: '2026-12-16T00:00:00.000Z', ai_transfer_agreed: false, marketing_agreed: false,
      ...metaOver,
    },
    ...over,
  };
}
function loginSession(userOver = {}, metaOver = {}) {
  window.localStorage.setItem('healstory.first_run.done', '1');
  state.session = {access_token: 'access-token', user: loggedInUser(userOver, metaOver)};
}
const consentScreen = () => document.querySelector('[data-consent-screen]');
const switchEl = (id) => document.querySelector(`[data-consent-switch="${id}"]`);
const optRow = (id) => document.querySelector(`[data-consent-optional="${id}"]`);

async function openConsentFromMy() {
  await tap(byLabel('프로필'));
  const row = byContains('약관 동의 설정');
  assert.ok(row, 'MY 탭 약관 동의 설정 행');
  await tap(row);
  assert.ok(consentScreen(), '약관 동의 설정 화면 열림');
}
async function tryChatSend() {
  if (!document.querySelector('textarea[placeholder="건강 기록 남기기"]')) {
    if (!byLabel('기록하기')) await tap(byLabel('홈')); // MY 탭에서는 FAB이 없어 홈으로 이동
    await tap(byLabel('기록하기'));
  }
  setInput(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), '어제 두통 있었어요');
  await tap(byLabel('전송'));
  await settle(80);
}

(async () => {
  // ════════════════════════════════════════════════════════════
  // 1) 기기 저장(비로그인) MY 화면에는 '약관 동의 설정' 행이 없다
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  await mount();
  await tap(byLabel('프로필'));
  assert.match(text(), /고객지원 및 정책/);
  assert.equal(byContains('약관 동의 설정'), undefined, '로그인 전에는 약관 동의 설정 행 미표시');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 2) 로그인 사용자(ai_transfer_agreed=false) → MY > 약관 동의 설정
  // ════════════════════════════════════════════════════════════
  resetAll(); loginSession();
  state.healthCardRow = {medications: ['약A'], allergies: [], conditions: [], family_history: []};
  await mount();
  await openConsentFromMy();

  // 상단 앱 바 타이틀·뒤로가기
  assert.equal(consentScreen().querySelector('span')?.textContent !== undefined, true);
  assert.ok(byLabel('뒤로가기'), '뒤로가기 버튼');
  const screenText = consentScreen().textContent || '';
  assert.match(screenText, /약관 동의 설정/);
  assert.match(screenText, /필수 동의/);
  assert.match(screenText, /선택 동의/);

  // 필수 동의 4항목: 동의함 배지 + 문서가 있는 3항목(이용약관·개인정보·민감정보)만 보기 버튼
  const requiredLabels = {
    age14: '만 14세 이상',
    service: '서비스 이용약관',
    privacy: '개인정보 수집·이용',
    sensitive: '민감정보(건강정보) 수집·이용',
  };
  for (const [key, label] of Object.entries(requiredLabels)) {
    const row = document.querySelector(`[data-consent-required="${key}"]`);
    assert.ok(row, '필수 동의 행: ' + label);
    assert.ok((row.textContent || '').includes(label), '필수 항목 라벨: ' + label);
    assert.ok((row.textContent || '').includes('동의함'), '동의함 배지: ' + label);
    const view = row.querySelector(`button[aria-label="${label} 보기"]`);
    if (key === 'age14') assert.equal(view, null, '만 14세 이상은 문서 보기 없음');
    else assert.ok(view && (view.textContent || '').trim() === '보기', '보기 버튼: ' + label);
  }

  // 보기 → PolicyOverlay 열림 → 뒤로가기 → 약관 동의 설정으로 복귀
  await tap(document.querySelector('[data-consent-required="service"] button'));
  assert.match(text(), /제1조|이용약관/, '이용약관 문서 표시');
  assert.ok(document.body.textContent.includes('제1조'), '이용약관 본문');
  await tap(topBack());
  assert.ok(consentScreen(), '문서를 닫으면 약관 동의 설정으로 복귀');
  await tap(document.querySelector('[data-consent-required="privacy"] button'));
  assert.match(text(), /시행일 및 운영자 정보/, '개인정보처리방침 문서 표시');
  await tap(topBack());
  await tap(document.querySelector('[data-consent-required="sensitive"] button'));
  assert.match(text(), /수집·이용하는 민감정보 항목/, '민감정보 문서 표시');
  await tap(topBack());
  assert.ok(consentScreen(), '약관 동의 설정 유지');

  // 선택 동의 2항목: 토글 role=switch·aria-checked·터치 타깃 48px 이상
  const aiSwitch = switchEl('ai_transfer_agreed');
  const mkSwitch = switchEl('marketing_agreed');
  assert.ok(aiSwitch && mkSwitch, '선택 동의 토글 2개');
  for (const el of [aiSwitch, mkSwitch]) {
    assert.equal(el.getAttribute('role'), 'switch', 'role=switch');
    assert.equal(el.getAttribute('aria-checked'), 'false', '초기 OFF aria-checked=false');
    assert.ok(parseFloat(el.style.width) >= 48 && parseFloat(el.style.height) >= 48, '터치 타깃 48px 이상');
  }
  assert.equal(aiSwitch.getAttribute('aria-label'), 'AI 기록 정리·음성 입력 국외 이전 동의');
  assert.equal(mkSwitch.getAttribute('aria-label'), '서비스 소식·업데이트 알림(마케팅) 수신 동의');
  assert.match(optRow('ai_transfer_agreed').textContent || '', /동의하면 AI 채팅 정리, 음성 입력, 사진·PDF 자동 읽기를 쓸 수 있어요\./);
  assert.match(optRow('marketing_agreed').textContent || '', /서비스 소식·업데이트 알림\(마케팅\) 수신 동의/);

  // AI 국외 이전 '보기' → 국외 이전 문서
  const aiView = optRow('ai_transfer_agreed').querySelector('button[aria-label="AI 기록 정리·음성 입력 국외 이전 동의 보기"]');
  assert.ok(aiView, 'AI 국외 이전 보기 버튼');
  await tap(aiView);
  assert.match(text(), /이전받는 자 및 이전 국가/, 'AI 국외 이전 문서 표시');
  await tap(topBack());
  assert.ok(consentScreen(), '문서 닫고 약관 동의 설정 유지');
  await tap(byLabel('뒤로가기'));
  assert.equal(consentScreen(), null, '뒤로가기로 약관 동의 설정 닫힘');

  // 3) 동의 OFF 상태: AI 채팅 차단 + 채팅 안 인라인 동의 카드
  await tryChatSend();
  assert.equal(state.calls.chat.length, 0, '동의 false → /api/chat 호출 없음');
  assert.ok(document.querySelector('[data-inline-consent-card]'), '인라인 동의 카드 표시');
  assert.ok(text().includes(AI_CONSENT_MSG), '인라인 동의 카드 안내 문구 표시');
  assert.ok(text().includes('지금 동의하고 바로 정리하기'), '인라인 동의 버튼 표시');
  await tap(byLabel('뒤로가기')); // 채팅 닫기

  // 4) AI 국외 이전 토글 ON → 저장 + 즉시 aiConsentBlocked 해제
  await openConsentFromMy();
  await tap(switchEl('ai_transfer_agreed'));
  await settle(40);
  assert.equal(switchEl('ai_transfer_agreed').getAttribute('aria-checked'), 'true', '토글 ON');
  assert.match(text(), /설정을 저장했어요/, '저장 스낵바');
  assert.equal(state.calls.profileUpserts.length, 1, 'profiles upsert 1회');
  const saved = state.calls.profileUpserts[0].payload;
  assert.equal(saved.id, 'user-1');
  assert.equal(saved.ai_transfer_agreed, true);
  assert.equal(saved.marketing_agreed, false);
  assert.equal(saved.username, 'jihyun_01', '기존 프로필 값 유지');
  assert.equal(saved.nickname, '지현');
  assert.equal(saved.terms_agreed_at, '2026-12-16T00:00:00.000Z');
  assert.equal(state.calls.profileUpserts[0].opts.onConflict, 'id');
  assert.equal(state.calls.updateUser.length, 1, 'auth.updateUser 동기화');
  assert.deepEqual(state.calls.updateUser[0].data, {ai_transfer_agreed: true, marketing_agreed: false});
  // localStorage 캐시도 갱신
  const cached = JSON.parse(window.localStorage.getItem('healstory.profile_cache') || '{}');
  assert.equal(cached['user-1'].ai_transfer_agreed, true, '프로필 캐시 갱신');

  await tap(byLabel('뒤로가기')); // 설정 닫기
  // 새로고침 없이 바로 AI 기능 호출 가능
  await tryChatSend();
  assert.equal(state.calls.chat.length, 1, '동의 ON → /api/chat 호출 가능');
  await tap(byLabel('뒤로가기')); // 채팅 닫기

  // 5) 토글 OFF → 즉시 다시 차단
  await openConsentFromMy();
  await tap(switchEl('ai_transfer_agreed'));
  await settle(40);
  assert.equal(switchEl('ai_transfer_agreed').getAttribute('aria-checked'), 'false', '토글 OFF');
  assert.equal(state.calls.profileUpserts[1].payload.ai_transfer_agreed, false);
  assert.deepEqual(state.calls.updateUser[1].data, {ai_transfer_agreed: false, marketing_agreed: false});
  await tap(byLabel('뒤로가기'));
  await tryChatSend();
  assert.equal(state.calls.chat.length, 1, '동의 OFF → 다시 /api/chat 호출 없음');
  assert.ok(document.querySelector('[data-inline-consent-card]'), '다시 인라인 동의 카드 표시');
  assert.ok(text().includes(AI_CONSENT_MSG), '차단 안내 표시');
  await tap(byLabel('뒤로가기'));

  // 6) 마케팅 토글 ON → profiles·updateUser 동기화
  await openConsentFromMy();
  await tap(switchEl('marketing_agreed'));
  await settle(40);
  assert.equal(switchEl('marketing_agreed').getAttribute('aria-checked'), 'true', '마케팅 토글 ON');
  assert.equal(state.calls.profileUpserts[2].payload.marketing_agreed, true);
  assert.equal(state.calls.profileUpserts[2].payload.ai_transfer_agreed, false, 'AI 동의 값 유지');
  assert.deepEqual(state.calls.updateUser[2].data, {ai_transfer_agreed: false, marketing_agreed: true});
  assert.match(text(), /설정을 저장했어요/);

  // 7) 저장 실패(updateUser 오류) → 이전 상태 롤백 + 오류 스낵바
  state.updateUserError = 'network error';
  const before = state.calls.profileUpserts.length;
  await tap(switchEl('ai_transfer_agreed')); // false → true 시도
  await settle(50);
  assert.equal(switchEl('ai_transfer_agreed').getAttribute('aria-checked'), 'false', '실패 시 이전 상태로 롤백');
  assert.match(text(), /설정을 저장하지 못했어요/, '오류 스낵바');
  assert.ok(state.calls.profileUpserts.length >= before + 2, '롤백 upsert 포함');
  assert.equal(state.calls.profileUpserts[state.calls.profileUpserts.length - 1].payload.ai_transfer_agreed, false, '롤백 시 이전 값 복원');
  state.updateUserError = null;
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 8) 레거시/부분 프로필(기존 구글 회원: 아이디·약관 시각 없음)
  //    → 동의 컬럼만 upsert(기존 프로필을 덮어쓰지 않음)
  // ════════════════════════════════════════════════════════════
  resetAll();
  window.localStorage.setItem('healstory.first_run.done', '1');
  state.session = {access_token: 'access-token', user: {
    id: 'google-old', email: 'old@example.com', created_at: '2026-12-11T05:00:00.000Z',
    app_metadata: {provider: 'google', providers: ['google']}, identities: [{provider: 'google'}],
    user_metadata: {full_name: '옛회원'},
  }};
  state.recordsRows = [];
  await mount();
  await openConsentFromMy();
  await tap(switchEl('ai_transfer_agreed'));
  await settle(40);
  assert.equal(switchEl('ai_transfer_agreed').getAttribute('aria-checked'), 'true', '레거시 프로필도 토글 ON');
  assert.equal(state.calls.profileUpserts.length, 1);
  const partial = state.calls.profileUpserts[0].payload;
  assert.deepEqual(Object.keys(partial).sort(), ['ai_transfer_agreed', 'email', 'id', 'marketing_agreed'], '부분 프로필은 동의 컬럼만 upsert');
  assert.equal(partial.ai_transfer_agreed, true);
  assert.equal(partial.username, undefined, '기존 아이디 컬럼 미덮어쓰기');
  assert.deepEqual(state.calls.updateUser[0].data, {ai_transfer_agreed: true, marketing_agreed: false});
  assert.match(text(), /설정을 저장했어요/);
  await unmount();

  console.log('PASS: consentSettingsUi — MY>약관 동의 설정(로그인 시 행 표시·필수 4항목 동의함 배지·문서 보기 PolicyOverlay·선택 2항목 switch 토글 48px+·AI 국외 이전 ON 시 profiles upsert+updateUser 동기화·스낵바·새로고침 없이 AI 차단 해제/재적용·실패 롤백·레거시 부분 프로필 안전 처리)');
})().catch(err => {console.error(err); process.exit(1);});
