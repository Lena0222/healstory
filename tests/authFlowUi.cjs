// 회원가입·약관 동의·구글 추가 가입·아이디 찾기 UI 통합 테스트 (jsdom + React + supabase 모킹)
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
const state = {
  session: null,
  authCb: null,
  calls: {signUp: [], verifyOtp: [], updateUser: [], resetPassword: [], profileUpserts: [], rpc: [], signOAuth: [], recordsFetches: 0, healthCardFetches: 0},
  profiles: {},
  profileTableMissing: true,
  profileUpsertError: null,
  signupUser: null,
  pendingSignupData: null,
  recordsRows: [],
  healthCardRow: null,
  rpcImpl: async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function'}}),
};

function resetState() {
  state.session = null;
  state.authCb = null;
  state.calls = {signUp: [], verifyOtp: [], updateUser: [], resetPassword: [], profileUpserts: [], rpc: [], signOAuth: [], recordsFetches: 0, healthCardFetches: 0};
  state.profiles = {};
  state.profileTableMissing = true;
  state.profileUpsertError = null;
  state.signupUser = null;
  state.pendingSignupData = null;
  state.recordsRows = [];
  state.healthCardRow = null;
  state.rpcImpl = async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function'}});
  window.localStorage.clear();
  window.history.replaceState({}, '', '/');
}

function chainMaybeSingle(handler) {
  return {select() {const chain = {eq() {return chain;}, maybeSingle: async () => handler()}; return chain;}};
}

const supabaseMock = {
  auth: {
    getSession: async () => ({data: {session: state.session}}),
    getUser: async () => ({data: {user: state.session?.user || null}}),
    onAuthStateChange: (cb) => {state.authCb = cb; return {data: {subscription: {unsubscribe() {}}}};},
    signOut: async () => {state.session = null; if (state.authCb) state.authCb('SIGNED_OUT', null); return {error: null};},
    signInWithOAuth: async (args) => {state.calls.signOAuth.push(args); return {data: null, error: null};},
    resend: async () => ({error: null}),
    resetPasswordForEmail: async (email, opts) => {state.calls.resetPassword.push({email, opts}); return {error: null};},
    signUp: async (args) => {
      state.calls.signUp.push(JSON.parse(JSON.stringify(args)));
      state.pendingSignupData = (args.options && args.options.data) || {};
      const u = {...state.signupUser, user_metadata: {...(state.signupUser.user_metadata || {}), ...state.pendingSignupData}};
      state.signupUser = u;
      return {data: {user: u, session: null}, error: null};
    },
    verifyOtp: async (args) => {
      state.calls.verifyOtp.push(args);
      const session = {access_token: 't', user: state.signupUser};
      state.session = session;
      if (state.authCb) state.authCb('SIGNED_IN', session);
      return {data: {user: state.signupUser, session}, error: null};
    },
    updateUser: async (attrs) => {
      state.calls.updateUser.push(JSON.parse(JSON.stringify(attrs)));
      const cur = state.session?.user;
      if (!cur) return {data: {user: null}, error: {message: 'no session'}};
      const updatedUser = {...cur, user_metadata: {...(cur.user_metadata || {}), ...(attrs.data || {})}};
      state.session = {...state.session, user: updatedUser};
      if (state.authCb) state.authCb('USER_UPDATED', state.session);
      return {data: {user: updatedUser}, error: null};
    },
  },
  rpc: async (name, args) => {
    state.calls.rpc.push({name, args});
    return state.rpcImpl(name, args);
  },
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
              const limit = async () => {
                if (state.profileTableMissing) return {data: null, error: {code: '42P01', message: 'relation "public.profiles" does not exist'}};
                const rows = Object.values(state.profiles).filter(p => p[col] === val);
                return {data: rows, error: null};
              };
              return {maybeSingle, limit};
            },
          };
          return chain;
        },
        upsert(payload, opts) {
          state.calls.profileUpserts.push({payload: JSON.parse(JSON.stringify(payload)), opts});
          if (state.profileUpsertError) return Promise.resolve({error: state.profileUpsertError});
          if (state.profileTableMissing) return Promise.resolve({error: {code: '42P01', message: 'relation "public.profiles" does not exist'}});
          state.profiles[payload.id] = payload;
          return Promise.resolve({error: null});
        },
      };
    }
    if (table === 'health_cards') {
      return {
        ...chainMaybeSingle(() => {state.calls.healthCardFetches++; return {data: state.healthCardRow, error: null};}),
        upsert: async () => ({error: null}),
      };
    }
    if (table === 'records') {
      return {
        select() {state.calls.recordsFetches++; return {order: async () => ({data: state.recordsRows, error: null})};},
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

// ── helpers ──
function text() {return document.body.textContent || '';}
function buttons() {return [...document.querySelectorAll('button')];}
function byLabel(label) {return buttons().find(b => b.getAttribute('aria-label') === label);}
function byText(label) {return buttons().find(b => (b.textContent || '').trim() === label);}
function allByText(label) {return buttons().filter(b => (b.textContent || '').trim() === label);}
function click(el) {assert.ok(el, '버튼을 찾을 수 없음'); el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));}
function setInput(el, value) {
  assert.ok(el, '입력칸을 찾을 수 없음');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new window.Event('input', {bubbles: true}));
}
async function settle(ms = 30) {await act(async () => {await new Promise(r => setTimeout(r, ms));});}
async function tap(el) {await act(async () => {click(el);}); await settle();}
function pwToggles() {return [...document.querySelectorAll('button[data-password-toggle]')];}

let rootEl, reactRoot;
async function mount() {
  document.body.innerHTML = '<div id="root"></div>';
  rootEl = document.getElementById('root');
  reactRoot = createRoot(rootEl);
  await act(async () => {reactRoot.render(React.createElement(App));});
  await settle(1700); // 스플래시(1.5초) 이후
}
async function unmount() {
  await act(async () => {reactRoot.unmount();});
}

const nowIso = () => new Date().toISOString();

(async () => {
  // ════════════════════════════════════════════════════════════
  // 1) 이메일 회원가입: 로그인 → 약관 동의(필수 4·선택 2) → 계정 정보 → OTP → 완료
  // ════════════════════════════════════════════════════════════
  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  state.profileTableMissing = false;
  state.rpcImpl = async (name) => name === 'check_username_available' ? {data: true, error: null} : {data: null, error: null};
  state.signupUser = {id: 'email-user-1', email: 'jihyun@example.com', created_at: nowIso(), app_metadata: {provider: 'email'}, user_metadata: {}, identities: [{provider: 'email'}]};
  await mount();
  assert.match(text(), /이메일 로그인/, '로그인 화면');

  // 로그인 비밀번호 칸: 기본 가림(type=password) + 우측 눈 버튼으로 보기/숨기기 토글
  const loginPw = () => document.querySelector('input[autocomplete="current-password"]');
  const loginPwWrap = loginPw().parentElement;
  assert.equal(loginPw().type, 'password', '로그인 비밀번호 기본 가림');
  assert.equal(loginPw().style.paddingRight, '48px', '비밀번호 칸 우측 눈 버튼 자리 paddingRight 48px');
  assert.equal(loginPw().style.paddingLeft, '16px', '비밀번호 칸 좌측 패딩 유지 16px');
  assert.equal(loginPwWrap.style.minHeight, '56px', '로그인 FloatInput minHeight 56 유지');
  assert.equal(loginPwWrap.style.height, '56px', '로그인 FloatInput 높이 56 유지');
  assert.equal(loginPwWrap.style.flexShrink, '0', '로그인 FloatInput flexShrink 0 유지');
  assert.equal(pwToggles().length, 1, '로그인 화면 눈 버튼 1개');
  let loginToggle = byLabel('비밀번호 보기');
  assert.ok(loginToggle, '눈 토글 버튼(aria-label=비밀번호 보기)');
  assert.equal(loginToggle.getAttribute('type'), 'button', '폼 submit 방지 type=button');
  assert.equal(loginToggle.getAttribute('aria-pressed'), 'false', '기본 가림 상태 aria-pressed=false');
  assert.equal(loginToggle.style.width, '48px', '눈 버튼 터치 폭 48px');
  assert.equal(loginToggle.style.height, '54px', '눈 버튼 터치 높이 54px');
  assert.equal((loginToggle.textContent || '').trim(), 'visibility', '가림 상태 visibility 아이콘');
  await tap(loginToggle);
  assert.equal(loginPw().type, 'text', '눈 버튼 클릭 시 type=text 전환');
  loginToggle = byLabel('비밀번호 숨기기');
  assert.ok(loginToggle, '보기 상태 aria-label=비밀번호 숨기기');
  assert.equal(loginToggle.getAttribute('aria-pressed'), 'true', '보기 상태 aria-pressed=true');
  assert.equal((loginToggle.textContent || '').trim(), 'visibility_off', '보기 상태 visibility_off 아이콘');
  await act(async () => {setInput(loginPw(), 'secret12');}); await settle();
  assert.equal(loginPw().value, 'secret12', '보기 상태에서 입력값 유지');
  await tap(loginToggle);
  assert.equal(loginPw().type, 'password', '다시 누르면 type=password 복귀');
  assert.equal(byLabel('비밀번호 보기').getAttribute('aria-pressed'), 'false', '재클릭 시 aria-pressed=false');
  assert.equal((byLabel('비밀번호 보기').textContent || '').trim(), 'visibility', '재클릭 시 visibility 아이콘');
  assert.equal(loginPw().value, 'secret12', '숨김 전환에도 입력값 유지');
  assert.equal(loginPw().style.paddingRight, '48px', '값이 있어도 우측 패딩 48px 유지');
  assert.equal(loginPwWrap.style.minHeight, '56px', '토글 후에도 minHeight 56 유지');
  // 이메일 칸 등 비밀번호가 아닌 칸에는 눈 버튼이 없다
  assert.equal(document.querySelector('input[autocomplete="email"]').parentElement.querySelectorAll('button').length, 0, '이메일 칸에는 눈 버튼 없음');

  await tap(byText('회원가입'));
  assert.match(text(), /이용 약관 동의/, '약관 화면');
  for (const label of [
    '만 14세 이상입니다', '서비스 이용약관 동의', '개인정보 수집·이용 동의',
    '민감정보(건강정보) 수집·이용 동의', 'AI 기록 정리·음성 입력 국외 이전 동의', '서비스 소식·업데이트 알림(마케팅) 수신 동의',
  ]) {
    assert.ok(byLabel(label), '약관 항목 체크박스: ' + label);
  }
  assert.match(text(), /\[필수\]\s*만 14세 이상입니다/);
  assert.match(text(), /\[필수\]\s*서비스 이용약관 동의/);
  assert.match(text(), /\[필수\]\s*개인정보 수집·이용 동의/);
  assert.match(text(), /\[필수\]\s*민감정보\(건강정보\) 수집·이용 동의/);
  assert.match(text(), /\[선택\]\s*AI 기록 정리·음성 입력 국외 이전 동의/);
  assert.match(text(), /\[선택\]\s*서비스 소식·업데이트 알림\(마케팅\) 수신 동의/);
  assert.match(text(), /미동의 시 AI 정리 없이 직접 입력만 사용할 수 있어요/);
  assert.equal(allByText('전문 보기').length, 4, '전문 보기 4개(이용약관·개인정보·민감정보·국외이전)');
  assert.equal(byText('다음').disabled, true, '필수 미동의 시 다음 비활성화');

  // 전문 보기 → 민감정보 문서
  const docBtns = allByText('전문 보기');
  const sensitiveDocBtn = docBtns.find(b => (b.parentElement.textContent || '').includes('민감정보(건강정보) 수집·이용 동의'));
  assert.ok(sensitiveDocBtn, '민감정보 행의 전문 보기 버튼');
  await tap(sensitiveDocBtn);
  assert.match(text(), /수집·이용하는 민감정보 항목/, '민감정보 전문 표시');
  await tap(byLabel('뒤로가기'));
  assert.match(text(), /이용 약관 동의/, '전문 닫고 약관으로 복귀');

  // 전체 동의 → 6개 모두 체크, 다시 누르면 모두 해제
  await tap(byLabel('전체 동의'));
  let pressed = [...document.querySelectorAll('button[aria-pressed="true"]')];
  assert.equal(pressed.length, 7, '전체 동의 시 전체 동의 체크박스 + 필수·선택 6개 체크');
  for (const label of ['만 14세 이상입니다', '서비스 이용약관 동의', '개인정보 수집·이용 동의', '민감정보(건강정보) 수집·이용 동의', 'AI 기록 정리·음성 입력 국외 이전 동의', '서비스 소식·업데이트 알림(마케팅) 수신 동의']) {
    assert.equal(byLabel(label).getAttribute('aria-pressed'), 'true', '전체 동의로 체크됨: ' + label);
  }
  assert.equal(byText('다음').disabled, false);
  await tap(byLabel('전체 동의'));
  assert.equal(document.querySelectorAll('button[aria-pressed="true"]').length, 0, '전체 동의 해제');
  assert.equal(byText('다음').disabled, true);

  // 필수 4개만 체크 → 다음 활성화 (선택 2개 미동의)
  for (const label of ['만 14세 이상입니다', '서비스 이용약관 동의', '개인정보 수집·이용 동의', '민감정보(건강정보) 수집·이용 동의']) {
    await tap(byLabel(label));
  }
  assert.equal(document.querySelectorAll('button[aria-pressed="true"]').length, 4);
  assert.equal(byLabel('AI 기록 정리·음성 입력 국외 이전 동의').getAttribute('aria-pressed'), 'false');
  assert.equal(byText('다음').disabled, false, '필수 4개 충족 시 다음 활성화');

  await tap(byText('다음'));
  assert.match(text(), /회원가입/, '회원가입 정보 화면');
  assert.match(text(), /약관 동의를 마쳤어요/);
  const nickInput = () => document.querySelector('input[autocomplete="nickname"]');
  const userInput = () => document.querySelector('input[autocomplete="username"]');
  const emailInput = () => document.querySelector('input[autocomplete="email"]');
  const pwInputs = () => [...document.querySelectorAll('input[autocomplete="new-password"]')];
  assert.ok(nickInput() && userInput() && emailInput() && pwInputs().length === 2, '닉네임·아이디·이메일·비밀번호·비밀번호 재입력 칸 존재');
  assert.ok(byText('중복 확인'), '아이디 중복 확인 버튼');

  // 회원가입 비밀번호·재입력: 둘 다 기본 가림 + 각자 독립적인 눈 토글
  assert.deepEqual(pwInputs().map(i => i.type), ['password', 'password'], '회원가입 비밀번호 두 칸 기본 가림');
  assert.ok(pwInputs().every(i => i.style.paddingRight === '48px'), '두 비밀번호 칸 모두 paddingRight 48px');
  assert.ok(pwInputs().every(i => i.parentElement.style.minHeight === '56px' && i.parentElement.style.flexShrink === '0'), '두 비밀번호 칸 래퍼 minHeight 56·flexShrink 0');
  assert.equal(pwToggles().length, 2, '회원가입 눈 버튼 2개');
  assert.deepEqual(pwToggles().map(b => b.getAttribute('aria-label')), ['비밀번호 보기', '비밀번호 보기']);
  assert.deepEqual(pwToggles().map(b => b.getAttribute('aria-pressed')), ['false', 'false']);
  assert.ok(pwToggles().every(b => b.getAttribute('type') === 'button'), '회원가입 눈 버튼 모두 type=button');
  await tap(pwToggles()[0]);
  assert.equal(pwInputs()[0].type, 'text', '비밀번호 칸 눈 클릭 시 보임');
  assert.equal(pwInputs()[1].type, 'password', '재입력 칸은 가림 유지(독립 토글)');
  assert.equal(pwToggles()[0].getAttribute('aria-label'), '비밀번호 숨기기');
  assert.equal(pwToggles()[1].getAttribute('aria-label'), '비밀번호 보기');
  await tap(pwToggles()[0]);
  assert.equal(pwInputs()[0].type, 'password', '비밀번호 칸 재클릭 시 가림 복귀');
  await tap(pwToggles()[1]);
  assert.equal(pwInputs()[1].type, 'text', '재입력 칸 눈 클릭 시 보임');
  assert.equal(pwInputs()[0].type, 'password', '비밀번호 칸은 가림 유지');
  await tap(pwToggles()[1]);
  assert.equal(pwInputs()[1].type, 'password', '재입력 칸 재클릭 시 가림 복귀');
  assert.equal(pwToggles().length, 2, '토글 후 눈 버튼 수 유지');

  // 빈 제출 → 닉네임 오류
  await tap(byText('다음'));
  assert.match(text(), /닉네임을 입력해주세요/);

  // 값 입력 + 비밀번호 불일치 → 오류
  await act(async () => {setInput(nickInput(), '지현');}); await settle();
  await act(async () => {setInput(userInput(), 'jihyun_01');}); await settle();
  await act(async () => {setInput(emailInput(), 'jihyun@example.com');}); await settle();
  await act(async () => {setInput(pwInputs()[0], 'password123');}); await settle();
  await act(async () => {setInput(pwInputs()[1], 'password12');}); await settle();
  await tap(byText('다음'));
  assert.match(text(), /비밀번호가 일치하지 않아요/);

  // 중복 확인 → 사용 가능 안내
  await tap(byText('중복 확인'));
  assert.match(text(), /사용할 수 있는 아이디예요/);
  assert.deepEqual(state.calls.rpc.pop(), {name: 'check_username_available', args: {target_username: 'jihyun_01'}});

  // 재입력 일치 → 가입 요청
  await act(async () => {setInput(pwInputs()[1], 'password123');}); await settle();
  await tap(byText('다음'));
  assert.equal(state.calls.signUp.length, 1, 'signUp 1회');
  const signUpArgs = state.calls.signUp[0];
  assert.equal(signUpArgs.email, 'jihyun@example.com');
  assert.equal(signUpArgs.password, 'password123');
  assert.equal(signUpArgs.options.data.nickname, '지현');
  assert.equal(signUpArgs.options.data.username, 'jihyun_01');
  assert.ok(signUpArgs.options.data.terms_agreed_at, 'terms_agreed_at 메타데이터');
  assert.ok(signUpArgs.options.data.sensitive_agreed_at, 'sensitive_agreed_at 메타데이터');
  assert.equal(signUpArgs.options.data.ai_transfer_agreed, false, '선택 미동의 값 저장');
  assert.equal(signUpArgs.options.data.marketing_agreed, false);
  assert.equal(signUpArgs.options.data.age14_agreed, true);
  assert.equal(signUpArgs.options.data.service_terms_agreed, true);
  assert.equal(signUpArgs.options.data.privacy_agreed, true);

  // OTP 화면
  assert.match(text(), /인증 코드를 입력해주세요/);
  const otpInput = document.querySelector('input[placeholder="000000"]');
  assert.ok(otpInput);
  await act(async () => {setInput(otpInput, '123456');}); await settle();
  await tap(byText('인증 완료'));
  assert.equal(state.calls.verifyOtp.length, 1);
  assert.equal(state.calls.profileUpserts.length, 1, '인증 후 profiles upsert');
  const savedProfile = state.calls.profileUpserts[0].payload;
  assert.equal(savedProfile.id, 'email-user-1');
  assert.equal(savedProfile.email, 'jihyun@example.com');
  assert.equal(savedProfile.username, 'jihyun_01');
  assert.equal(savedProfile.nickname, '지현');
  assert.ok(savedProfile.terms_agreed_at);
  assert.ok(savedProfile.sensitive_agreed_at);
  assert.equal(savedProfile.ai_transfer_agreed, false);
  assert.equal(savedProfile.marketing_agreed, false);
  assert.equal(state.calls.profileUpserts[0].opts.onConflict, 'id');

  // 신규 이메일 회원 → 온보딩 → 건너뛰고 홈
  await settle(100);
  assert.match(text(), /내 건강 기록, 한 곳에 모아요/, '신규 가입 후 온보딩');
  await tap(byText('건너뛰기'));
  await settle(1700);
  assert.match(text(), /기록하기|오늘의 기록|Healstory/, '온보딩 후 홈');

  // MY 탭에 닉네임·아이디·이메일 표시
  await tap(byLabel('프로필'));
  assert.match(text(), /지현 님/);
  assert.match(text(), /아이디\s*jihyun_01/);
  assert.match(text(), /이메일\s*jihyun@example\.com/);
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 2) 구글 첫 가입: 세션 생성 → 약관 동의 → 추가 정보(닉네임·아이디·비밀번호·재입력) → 메인
  // ════════════════════════════════════════════════════════════
  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  state.profileTableMissing = false;
  state.rpcImpl = async (name) => name === 'check_username_available' ? {data: true, error: null} : {data: null, error: null};
  const googleNewUser = {
    id: 'google-user-new', email: 'jihyun.kim@example.com', created_at: nowIso(),
    app_metadata: {provider: 'google', providers: ['google']},
    identities: [{provider: 'google'}],
    user_metadata: {full_name: '김지현', name: '김지현'},
  };
  state.session = {access_token: 'g', user: googleNewUser};
  await mount();
  assert.match(text(), /이용 약관 동의/, '구글 첫 가입은 약관 동의부터');
  assert.doesNotMatch(text(), /이메일 로그인/, '로그인 화면 아님');
  assert.equal(byLabel('뒤로'), undefined, '구글 추가 가입 약관에는 뒤로 버튼 없음');
  await tap(byLabel('전체 동의'));
  await tap(byText('다음'));
  assert.match(text(), /가입 정보 입력/, '구글 추가 정보 화면');
  assert.match(text(), /jihyun\.kim@example\.com/);
  // 구글 추가 가입 화면도 비밀번호·재입력 두 칸 기본 가림 + 눈 토글
  assert.equal(pwToggles().length, 2, 'GoogleSignupView 눈 버튼 2개');
  assert.deepEqual(pwInputs().map(i => i.type), ['password', 'password'], '구글 가입 비밀번호 두 칸 기본 가림');
  assert.ok(pwInputs().every(i => i.style.paddingRight === '48px'), '구글 가입 비밀번호 칸 paddingRight 48px');
  await tap(pwToggles()[0]);
  assert.equal(pwInputs()[0].type, 'text', '구글 가입 비밀번호 칸 보임');
  assert.equal(pwInputs()[1].type, 'password', '구글 가입 재입력 칸 가림 유지');
  await tap(pwToggles()[0]);
  assert.equal(pwInputs()[0].type, 'password', '구글 가입 비밀번호 칸 재클릭 시 가림 복귀');
  await tap(pwToggles()[1]);
  assert.equal(pwInputs()[1].type, 'text', '구글 가입 재입력 칸 보임');
  await tap(pwToggles()[1]);
  assert.equal(pwInputs()[1].type, 'password', '구글 가입 재입력 칸 재클릭 시 가림 복귀');
  assert.equal(document.querySelector('input[autocomplete="nickname"]').value, '김지현', '구글 이름으로 닉네임 미리 채움');
  assert.equal(document.querySelector('input[autocomplete="username"]').value, 'jihyunkim', '이메일 앞부분으로 아이디 후보 제안');
  // 구글 추가 가입 화면도 FloatInput 래퍼가 찌그러지지 않게 flexShrink:0·minHeight:56 (이메일 가입과 동일 구조)
  const googleWraps = [...document.querySelectorAll('input[autocomplete]')].map(i => i.parentElement);
  assert.ok(googleWraps.length >= 4, '구글 가입 화면 입력칸 4개 이상');
  for (const wrap of googleWraps) {
    assert.equal(wrap.style.flexShrink, '0', 'GoogleSignupView FloatInput 래퍼 flexShrink:0');
    assert.equal(wrap.style.height, '56px', 'GoogleSignupView FloatInput 높이 56px');
    assert.equal(wrap.style.minHeight, '56px', 'GoogleSignupView FloatInput minHeight 56px');
  }
  assert.ok(googleWraps[0].closest('div[style*="overflow-y"]'), 'GoogleSignupView 입력 영역 스크롤 가능(overflowY:auto)');
  // 비밀번호 불일치 검증
  await act(async () => {setInput(pwInputs()[0], 'googlepass1');}); await settle();
  await act(async () => {setInput(pwInputs()[1], 'googlepass2');}); await settle();
  await tap(byText('가입 완료'));
  assert.match(text(), /비밀번호가 일치하지 않아요/);
  await act(async () => {setInput(pwInputs()[1], 'googlepass1');}); await settle();
  await tap(byText('가입 완료'));
  assert.equal(state.calls.updateUser.length, 1, 'updateUser로 비밀번호·메타데이터 등록');
  const upd = state.calls.updateUser[0];
  assert.equal(upd.password, 'googlepass1');
  assert.equal(upd.data.nickname, '김지현');
  assert.equal(upd.data.username, 'jihyunkim');
  assert.ok(upd.data.terms_agreed_at, '구글 가입 약관 동의 시각');
  assert.equal(upd.data.ai_transfer_agreed, true);
  assert.equal(upd.data.marketing_agreed, true);
  assert.equal(state.calls.profileUpserts.length, 1, '구글 가입 후 profiles upsert');
  assert.equal(state.calls.profileUpserts[0].payload.username, 'jihyunkim');
  assert.equal(state.calls.profileUpserts[0].payload.nickname, '김지현');
  await settle(1700);
  assert.match(text(), /기록하기|오늘의 기록|Healstory/, '추가 정보 완료 후 메인');
  assert.doesNotMatch(text(), /가입 정보 입력/);
  await tap(byLabel('프로필'));
  assert.match(text(), /김지현 님/);
  assert.match(text(), /아이디\s*jihyunkim/);
  assert.match(text(), /이메일\s*jihyun\.kim@example\.com/);
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 3) 기존 구글 회원(배포 전 가입) → 추가 정보 없이 바로 메인
  // ════════════════════════════════════════════════════════════
  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  state.profileTableMissing = true; // profiles SQL 실행 전
  state.session = {access_token: 'g-old', user: {
    id: 'google-user-old', email: 'old@example.com', created_at: '2026-12-11T05:00:00.000Z',
    app_metadata: {provider: 'google', providers: ['google']}, identities: [{provider: 'google'}],
    user_metadata: {full_name: '옛회원'},
  }};
  await mount();
  await settle(1700);
  assert.doesNotMatch(text(), /이용 약관 동의|가입 정보 입력/, '기존 구글 회원은 추가 가입 플로우 없음');
  assert.match(text(), /기록하기|오늘의 기록|Healstory/, '기존 구글 회원 바로 메인');
  await tap(byLabel('프로필'));
  assert.match(text(), /옛회원 님/);
  assert.match(text(), /이메일\s*old@example\.com/);
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 4) 가입 완료된 구글 회원(metadata에 username·nickname·terms_agreed_at) → 바로 메인
  // ════════════════════════════════════════════════════════════
  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  state.session = {access_token: 'g-done', user: {
    id: 'google-user-done', email: 'done@example.com', created_at: nowIso(),
    app_metadata: {provider: 'google', providers: ['google']}, identities: [{provider: 'google'}],
    user_metadata: {full_name: '구글지현', nickname: '구글지현', username: 'google_done', terms_agreed_at: '2026-12-16T14:00:00.000Z', sensitive_agreed_at: '2026-12-16T14:00:00.000Z', ai_transfer_agreed: true, marketing_agreed: false},
  }};
  await mount();
  await settle(1700);
  assert.doesNotMatch(text(), /이용 약관 동의|가입 정보 입력/, '가입 완료 구글 회원은 바로 메인');
  await tap(byLabel('프로필'));
  assert.match(text(), /구글지현 님/);
  assert.match(text(), /아이디\s*google_done/);
  assert.match(text(), /이메일\s*done@example\.com/);
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 5) 아이디 찾기 · 비밀번호 찾기 (ForgotView 탭)
  // ════════════════════════════════════════════════════════════
  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  state.rpcImpl = async (name, args) => {
    if (name === 'find_username_by_email') return {data: 'jihyun_01', error: null};
    return {data: null, error: {code: 'PGRST202', message: 'Could not find the function'}};
  };
  await mount();
  assert.match(text(), /이메일 로그인/);
  await tap(byText('아이디 찾기 · 비밀번호 찾기'));
  assert.match(text(), /아이디·비밀번호를 잊으셨나요/, 'ForgotView');
  // ForgotView는 이메일만 입력받고(재설정 링크 전송) 비밀번호 입력칸·눈 버튼이 없다
  assert.equal(document.querySelectorAll('input[type="password"], input[autocomplete="new-password"], input[autocomplete="current-password"]').length, 0, 'ForgotView에 비밀번호 입력칸 없음');
  assert.equal(pwToggles().length, 0, 'ForgotView에 눈 버튼 없음');
  await tap(byText('비밀번호 찾기'));
  assert.equal(document.querySelectorAll('input[type="password"]').length, 0, '비밀번호 찾기 탭도 이메일 입력만');
  assert.equal(pwToggles().length, 0, '비밀번호 찾기 탭에도 눈 버튼 없음');
  await tap(allByText('아이디 찾기')[0]);
  assert.equal(allByText('아이디 찾기').length, 2, '탭 + 제출 버튼');
  // 탭(첫 번째 버튼)과 제출 버튼(마지막 버튼) 구분
  assert.equal(allByText('비밀번호 찾기').length, 1, '비밀번호 찾기 탭 버튼 1개');
  await tap(byText('비밀번호 찾기'));
  assert.match(text(), /비밀번호 재설정 링크를 보내드려요/);
  await tap(allByText('아이디 찾기')[0]);
  assert.match(text(), /가입한 이메일을 입력하면 가입한 아이디를 알려드려요/);
  await act(async () => {setInput(document.querySelector('input[placeholder="이메일"]'), 'jihyun@example.com');}); await settle();
  await tap(allByText('아이디 찾기').pop());
  assert.deepEqual(state.calls.rpc.pop(), {name: 'find_username_by_email', args: {target_email: 'jihyun@example.com'}});
  assert.match(text(), /가입한 아이디는 ji\*{5}01 입니다/, '마스킹된 아이디 안내');

  // 비밀번호 찾기 탭 → 재설정 링크 전송
  await tap(byText('비밀번호 찾기'));
  await act(async () => {setInput(document.querySelector('input[placeholder="이메일"]'), 'jihyun@example.com');}); await settle();
  await tap(byText('재설정 링크 보내기'));
  assert.equal(state.calls.resetPassword.length, 1);
  assert.equal(state.calls.resetPassword[0].email, 'jihyun@example.com');
  assert.match(text(), /비밀번호 재설정 링크를 보냈어요/);

  // RPC 없음(준비 중) fallback 안내
  await tap(allByText('아이디 찾기')[0]);
  state.rpcImpl = async () => ({data: null, error: {code: 'PGRST202', message: 'Could not find the function'}});
  window.localStorage.removeItem('healstory.profile_cache');
  await act(async () => {setInput(document.querySelector('input[placeholder="이메일"]'), 'unknown@example.com');}); await settle();
  await tap(allByText('아이디 찾기').pop());
  assert.match(text(), /아이디 찾기 기능을 준비 중이에요/, 'RPC 미존재 시 안내 메시지');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 6) 기기 저장 모드에서 구글 OAuth 콜백(해시 토큰)으로 복귀
  //    → 기기 모드 해제, 세션 유지, 서버 기록·건강카드 로드
  // ════════════════════════════════════════════════════════════
  const todayStr = () => {const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
  const legacyGoogleUser = (over = {}) => ({
    id: 'google-user-old', email: 'old@example.com', created_at: '2026-12-11T05:00:00.000Z',
    app_metadata: {provider: 'google', providers: ['google']}, identities: [{provider: 'google'}],
    user_metadata: {full_name: '옛회원'}, ...over,
  });
  const serverRow = (id, title) => ({id, user_id: 'google-user-old', date: todayStr(), category: '일상·증상', title, note: '요약 내용', original: '', hospital: '서울병원', cost: '15000', planned: false, date_note: '', photos: []});
  const localRecord = (id, title) => ({id, date: todayStr(), dateNote: '', category: '일상·증상', title, body: '', original: '', hospital: '', cost: '', planned: false, photos: []});

  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  window.localStorage.setItem('storage_mode', 'device');
  window.localStorage.setItem('onrecord.entries.v1', JSON.stringify([localRecord('local-1', '기기 기록')]));
  window.history.replaceState({}, '', '/#access_token=oauth-token&refresh_token=oauth-refresh&expires_in=3600&token_type=bearer');
  state.session = {access_token: 'oauth-token', user: legacyGoogleUser()};
  state.recordsRows = [serverRow('server-1', '서버 진료 기록')];
  await mount();
  await settle(100);
  assert.ok(state.authCb, '기기 저장 모드에서도 onAuthStateChange 구독 등록');
  assert.equal(window.localStorage.getItem('storage_mode'), null, 'OAuth 복귀 시 storage_mode 제거');
  assert.match(text(), /서버 진료 기록/, '로그인 후 서버 기록 표시');
  // P0-4: 남아 있는 게스트 기록에 대해 이관 확인 모달이 먼저 뜬다 → 취소하면 서버 기록 화면
  assert.match(text(), /기기 기록을 계정으로 옮길까요\?/, '게스트→계정 이관 확인 모달');
  const cancelMig1 = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim() === '취소');
  assert.ok(cancelMig1, '이관 모달 취소 버튼');
  await tap(cancelMig1);
  assert.doesNotMatch(text(), /기기 기록/, '기기 기록이 아니라 서버 기록을 불러옴');
  assert.ok(state.calls.recordsFetches >= 1, '서버 records 조회');
  assert.ok(state.calls.healthCardFetches >= 1, '서버 health_cards 조회');
  await tap(byLabel('프로필'));
  assert.match(text(), /이메일\s*old@example\.com/);
  assert.doesNotMatch(text(), /로그인 \/ 회원가입/, '로그인된 MY 화면');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 7) 기기 저장 모드 + OAuth 콜백 파라미터(PKCE code)인데 세션이 아직 없음
  //    → 기기 홈이 아니라 로그인 화면
  // ════════════════════════════════════════════════════════════
  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  window.localStorage.setItem('storage_mode', 'device');
  window.localStorage.setItem('onrecord.entries.v1', JSON.stringify([localRecord('local-1', '기기 기록')]));
  window.history.replaceState({}, '', '/?code=pkce-code');
  state.session = null;
  await mount();
  assert.equal(window.localStorage.getItem('storage_mode'), null, 'OAuth 콜백이면 기기 모드 표시 제거');
  assert.match(text(), /이메일 로그인/, '세션 복구 실패 시 로그인 화면');
  assert.doesNotMatch(text(), /기기 기록/, '기기 홈으로 가지 않음');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 8) 기기 저장 모드 새로고침(세션 없음) → 기기 모드 유지, 서버 조회 없음
  // ════════════════════════════════════════════════════════════
  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  window.localStorage.setItem('storage_mode', 'device');
  window.localStorage.setItem('onrecord.entries.v1', JSON.stringify([localRecord('local-1', '기기 기록')]));
  state.session = null;
  await mount();
  assert.equal(window.localStorage.getItem('storage_mode'), 'device', '기기 모드 유지');
  assert.match(text(), /기기 기록/, '기기 기록 표시');
  assert.ok(state.authCb, '기기 모드에서도 구독 등록');
  assert.equal(state.calls.recordsFetches, 0, '서버 records 조회 없음');
  assert.equal(state.calls.healthCardFetches, 0, '서버 health_cards 조회 없음');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 9) 로그인 상태 새로고침 — storage_mode 표시가 남아 있어도 유효한 세션을 유지
  // ════════════════════════════════════════════════════════════
  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  window.localStorage.setItem('storage_mode', 'device'); // 이전 게스트 모드 흔적
  state.session = {access_token: 'g-old', user: legacyGoogleUser()};
  state.recordsRows = [serverRow('server-2', '새로고침 서버 기록')];
  await mount();
  await settle(100);
  assert.equal(window.localStorage.getItem('storage_mode'), null, '남아 있던 storage_mode 정리');
  assert.match(text(), /새로고침 서버 기록/, '서버 기록 표시');
  assert.ok(state.calls.recordsFetches >= 1, '서버 records 조회');
  await unmount();
  // 한 번 더 새로고침해도 로그인 유지
  state.calls.recordsFetches = 0;
  state.calls.healthCardFetches = 0;
  await mount();
  await settle(100);
  assert.match(text(), /새로고침 서버 기록/, '두 번째 새로고침에도 로그인 유지');
  assert.ok(state.calls.recordsFetches >= 1, '두 번째 새로고침에도 서버 records 조회');
  await tap(byLabel('프로필'));
  assert.match(text(), /이메일\s*old@example\.com/, '로그인 유지');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 10) 로그인 화면 '로그인 없이 기기 저장으로 계속하기'
  //     — 세션이 없을 때만 기기 모드로 전환
  // ════════════════════════════════════════════════════════════
  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  state.session = null;
  await mount();
  assert.match(text(), /이메일 로그인/);
  await tap(byText('로그인 없이 기기 저장으로 계속하기'));
  assert.equal(window.localStorage.getItem('storage_mode'), 'device', '세션이 없으면 기기 모드로 전환');
  assert.match(text(), /기록하기/, '기기 모드 홈');
  assert.doesNotMatch(text(), /이메일 로그인/);
  await unmount();

  // 10b) 로그인 화면에서 아직 직접 로그아웃하지 않은 세션이 있으면 기기 모드로 덮어쓰지 않는다
  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  window.localStorage.setItem('storage_mode', 'device');
  state.session = null;
  await mount();
  await tap(byLabel('프로필'));
  await tap(byText('로그인 / 회원가입'));
  assert.match(text(), /이메일 로그인/, '로그인 화면');
  state.session = {access_token: 'g-old', user: legacyGoogleUser()};
  await tap(byText('로그인 없이 기기 저장으로 계속하기'));
  await settle(100);
  assert.notEqual(window.localStorage.getItem('storage_mode'), 'device', '세션이 있으면 기기 모드로 덮어쓰지 않음');
  assert.doesNotMatch(text(), /이메일 로그인/, '로그인 상태 유지');
  await tap(byLabel('프로필'));
  assert.match(text(), /이메일\s*old@example\.com/, '세션 유지');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 11) 기기 저장 모드에서 이메일 로그인(SIGNED_IN) → storage_mode 정리·서버 기록/건강카드 재로드
  // ════════════════════════════════════════════════════════════
  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  window.localStorage.setItem('storage_mode', 'device');
  window.localStorage.setItem('onrecord.entries.v1', JSON.stringify([localRecord('local-1', '기기 기록')]));
  state.session = null;
  state.recordsRows = [serverRow('server-3', '로그인 후 서버 기록')];
  await mount();
  assert.match(text(), /기기 기록/, '기기 모드 홈');
  await tap(byLabel('프로필'));
  await tap(byText('로그인 / 회원가입'));
  assert.match(text(), /이메일 로그인/, '로그인 화면');
  state.session = {access_token: 'signed-in', user: legacyGoogleUser()};
  await act(async () => {state.authCb('SIGNED_IN', state.session);});
  await settle(150);
  assert.equal(window.localStorage.getItem('storage_mode'), null, 'SIGNED_IN 시 storage_mode 정리');
  assert.ok(state.calls.recordsFetches >= 1, 'SIGNED_IN 후 서버 records 조회');
  assert.ok(state.calls.healthCardFetches >= 1, 'SIGNED_IN 후 서버 health_cards 조회');
  // P0-4: 게스트 기록이 남아 있으면 로그인 직후 1회 이관 확인 모달이 뜬다.
  assert.match(text(), /기기 기록을 계정으로 옮길까요\?/, '게스트→계정 이관 확인 모달');
  assert.match(text(), /기기에 저장된 기록 1건을 계정으로 옮길까요\?/, '이관할 기록 건수 안내');
  const cancelMigration = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim() === '취소');
  assert.ok(cancelMigration, '이관 모달 취소 버튼');
  await tap(cancelMigration);
  await tap(byLabel('홈'));
  assert.match(text(), /로그인 후 서버 기록/, '로그인 후 서버 records 재로드');
  assert.doesNotMatch(text(), /기기 기록/, '기기 기록이 아니라 서버 기록');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 12) 가입 화면 레이아웃: 키보드 높이에서 입력칸이 찌그러지지 않게 flexShrink:0·minHeight:56,
  //     하단 안내 문구 + 로그인/회원가입 텍스트 버튼 줄 수직 중앙 정렬
  // ════════════════════════════════════════════════════════════
  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  state.session = null;
  await mount();
  assert.match(text(), /이메일 로그인/);
  const joinBtn = byText('회원가입');
  const loginRow = joinBtn.parentElement;
  assert.equal(loginRow.style.alignItems, 'center', '로그인 하단 안내 줄 alignItems:center');
  assert.equal(joinBtn.style.minHeight, 'auto', '하단 텍스트 버튼은 전역 button min-height 해제');
  assert.equal(joinBtn.style.lineHeight, '22px', '하단 텍스트 버튼 줄 높이를 안내 문구와 동일하게');
  const loginScroll = [...document.querySelectorAll('div')].find(d => /overflow-y:\s*auto/.test(d.style.cssText) && /이메일 로그인/.test(d.textContent || '') && d.querySelector('input[type="email"]'));
  assert.ok(loginScroll, '로그인 화면이 키보드 높이(작은 뷰포트)에서도 스크롤 가능(overflowY:auto)');

  await tap(joinBtn);
  await tap(byLabel('전체 동의'));
  await tap(byText('다음'));
  assert.match(text(), /약관 동의를 마쳤어요/);
  const floatWraps = [...document.querySelectorAll('input[autocomplete]')].map(i => i.parentElement);
  assert.ok(floatWraps.length >= 5, '가입 화면 입력칸 5개 이상');
  for (const wrap of floatWraps) {
    assert.equal(wrap.style.flexShrink, '0', 'FloatInput 래퍼 flexShrink:0');
    assert.equal(wrap.style.height, '56px', 'FloatInput 래퍼 높이 56px');
    assert.equal(wrap.style.minHeight, '56px', 'FloatInput 래퍼 minHeight 56px');
  }
  const goLoginBtn = allByText('로그인').find(b => b.parentElement && /이미 계정이 있나요/.test(b.parentElement.textContent || ''));
  assert.equal(goLoginBtn.parentElement.style.alignItems, 'center', '회원가입 하단 안내 줄 alignItems:center');
  assert.equal(goLoginBtn.style.minHeight, 'auto', '회원가입 하단 로그인 버튼 전역 min-height 해제');
  assert.equal(goLoginBtn.style.lineHeight, '22px', '회원가입 하단 로그인 버튼 줄 높이 일치');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 13) 이미 가입된 이메일 — check_email_available=false → signUp(인증 메일) 미호출 + 로그인 화면 이동
  // ════════════════════════════════════════════════════════════
  const fillEmailSignupForm = async (email) => {
    await tap(byText('회원가입'));
    await tap(byLabel('전체 동의'));
    await tap(byText('다음'));
    assert.match(text(), /약관 동의를 마쳤어요/);
    const nick = () => document.querySelector('input[autocomplete="nickname"]');
    const user = () => document.querySelector('input[autocomplete="username"]');
    const mail = () => document.querySelector('input[autocomplete="email"]');
    const pws = () => [...document.querySelectorAll('input[autocomplete="new-password"]')];
    await act(async () => {setInput(nick(), '지현');}); await settle();
    await act(async () => {setInput(user(), 'jihyun_01');}); await settle();
    await act(async () => {setInput(mail(), email);}); await settle();
    await act(async () => {setInput(pws()[0], 'password123');}); await settle();
    await act(async () => {setInput(pws()[1], 'password123');}); await settle();
  };

  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  state.profileTableMissing = false;
  state.rpcImpl = async (name) => {
    if (name === 'check_email_available') return {data: false, error: null};
    if (name === 'check_username_available') return {data: true, error: null};
    return {data: null, error: null};
  };
  await mount();
  assert.match(text(), /이메일 로그인/);
  await fillEmailSignupForm(' Taken@Example.com ');
  await tap(byText('다음'));
  assert.equal(state.calls.signUp.length, 0, '이미 가입된 이메일이면 signUp(인증 메일)을 호출하지 않음');
  assert.deepEqual(state.calls.rpc[state.calls.rpc.length - 1], {name: 'check_email_available', args: {p_email: 'taken@example.com'}}, 'trim·소문자 이메일로 사전 확인');
  assert.ok(!state.calls.rpc.some(c => c.name === 'check_username_available'), '이메일 중복이면 아이디 확인 전에 바로 안내');
  assert.match(text(), /이메일 로그인/, '로그인 화면으로 이동');
  assert.match(text(), /이미 가입한 적이 있어요\. 로그인으로 이동할게요\./, '중복 이메일 스낵바 안내');
  assert.equal(document.querySelector('input[autocomplete="email"]').value, 'Taken@Example.com', '이메일은 유지한 채 로그인 화면으로 이동');
  assert.equal(document.querySelector('input[autocomplete="current-password"]').value, '', '비밀번호는 비워서 이동');
  assert.doesNotMatch(text(), /약관 동의를 마쳤어요/, '회원가입 화면 이탈');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 14) SQL 미적용 fallback — check_email_available RPC 없음 + signUp 응답 identities=[] → 로그인 이동
  // ════════════════════════════════════════════════════════════
  resetState();
  window.localStorage.setItem('healstory.first_run.done', '1');
  state.rpcImpl = async (name) => {
    if (name === 'check_email_available') return {data: null, error: {code: 'PGRST202', message: 'Could not find the function'}};
    if (name === 'check_username_available') return {data: true, error: null};
    return {data: null, error: null};
  };
  state.signupUser = {id: 'dup-fallback-user', email: 'dup@example.com', created_at: nowIso(), app_metadata: {provider: 'email'}, user_metadata: {}, identities: []};
  await mount();
  assert.match(text(), /이메일 로그인/);
  await fillEmailSignupForm('dup@example.com');
  await tap(byText('다음'));
  assert.equal(state.calls.signUp.length, 1, 'RPC 미존재 시 signUp은 1회 호출');
  assert.match(text(), /이메일 로그인/, 'identities=[] 응답이면 로그인 화면으로 이동');
  assert.match(text(), /이미 가입한 적이 있어요\. 로그인으로 이동할게요\./, 'fallback에서도 동일한 스낵바 안내');
  assert.equal(document.querySelector('input[autocomplete="email"]').value, 'dup@example.com', '이메일 유지');
  assert.equal(document.querySelector('input[autocomplete="current-password"]').value, '', '비밀번호 비움');
  assert.doesNotMatch(text(), /인증 코드를 입력해주세요/, 'OTP 화면으로 가지 않음');
  await unmount();

  console.log('PASS: authFlowUi — 약관 필수4/선택2·전체동의·전문보기, 비밀번호 칸 기본 가림(type=password)·눈 버튼(visibility/visibility_off·aria-label·aria-pressed·48×54px·paddingRight 48px) 보기/숨기기 토글(로그인·회원가입·구글 가입), 이메일 가입(닉네임·아이디·이메일·비밀번호·재입력→OTP→profiles), 이미 가입된 이메일 사전 차단(signUp 미호출·로그인 이동·이메일 유지·비밀번호 비움), identities=[] fallback, 구글 추가 가입, 기존 구글 회원, MY 표시, 아이디·비밀번호 찾기, OAuth 복귀·기기 모드 전환·새로고침 세션 유지·SIGNED_IN 서버 기록 재로드, 가입 레이아웃(입력칸 flexShrink:0·하단 링크 수직 정렬)');
  process.exit(0);
})().catch(e => {console.error(e); process.exit(1);});
