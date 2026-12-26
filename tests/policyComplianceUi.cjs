// Google Play Health-app 정책 대응 UI 회귀 테스트
// - 건강카드 의료 면책 고지, 채팅 AI 참고용 고지, 사진·PDF 첨부 주의 고지
// - '진단·부작용' → '기록한 증상·부작용' 라벨/플레이스홀더 교체
// - 첫 녹음 전 1회 마이크 사용 안내(확인 후 녹음 시작, healstory.mic_notice_seen 저장)
// - 공개 개인정보처리방침 /privacy.html (원문 일치·빌드 복사·서버 라우트)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');
const {JSDOM} = require('jsdom');
const uiCloud = require('./uiCloudMock.cjs');

const root = process.cwd();

// ── 0) 정적 파일: privacy.html 원문·빌드·라우트 ──────────────────────────
function loadTs(file) {
  const out = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    filename: file, babelrc: false, configFile: false,
    plugins: ['@babel/plugin-transform-typescript', '@babel/plugin-transform-modules-commonjs'],
  });
  const mod = new Module(file);
  mod.filename = path.resolve(file);
  mod.paths = Module._nodeModulePaths(path.dirname(mod.filename));
  mod._compile(out.code, mod.filename);
  return mod.exports;
}
const policies = loadTs(path.join(root, 'src/lib/policies.ts'));
const privacyDoc = policies.POLICY_DOCS.privacy;
const privacySrc = fs.readFileSync(path.join(root, 'privacy.html'), 'utf8');
const distPrivacyPath = path.join(root, 'dist/privacy.html');
assert.ok(fs.existsSync(distPrivacyPath), 'dist/privacy.html 가 있어야 한다 (node build.cjs 먼저 실행)');
assert.equal(fs.readFileSync(distPrivacyPath, 'utf8'), privacySrc, 'dist/privacy.html 는 privacy.html 과 동일해야 한다');
assert.match(fs.readFileSync(path.join(root, 'build.cjs'), 'utf8'), /privacy\.html/, 'build.cjs 가 privacy.html 을 dist 로 복사');
assert.match(fs.readFileSync(path.join(root, 'server.cjs'), 'utf8'), /'\/privacy\.html':'privacy\.html'/, 'server.cjs 가 /privacy.html 서빙');
const vercelConfig = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
assert.ok((vercelConfig.headers || []).some(h => h.source === '/privacy.html'), 'vercel.json /privacy.html 헤더');
assert.match(privacySrc, /<html lang="ko">/, '한국어 문서');
assert.match(privacySrc, /<meta name="viewport"[^>]*width=device-width/, '모바일 반응형 viewport');
assert.match(privacySrc, /@media\s*\(max-width:420px\)/, '좁은 화면 반응형 스타일');
assert.match(privacySrc, /Pretendard/, 'Pretendard 폰트');
assert.match(privacySrc, /#845EB0/i, 'muted indigo primary');
assert.match(privacySrc, /#F7F5FB/i, 'muted indigo background');
assert.doesNotMatch(privacySrc, /type="password"/i, '로그인 없는 공개 페이지');
assert.doesNotMatch(privacySrc, /<script/i, '스크립트 없는 정적 페이지');

function decodeHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();
}
const privacyText = decodeHtml(privacySrc);
const norm = s => String(s).replace(/\s+/g, ' ').trim();
// policies.ts 의 개인정보처리방침 모든 섹션 제목·문단 줄이 그대로 담겨 있어야 한다.
for (const sec of privacyDoc.sections) {
  assert.ok(privacyText.includes(norm(sec.heading)), `privacy.html 섹션 제목 누락: ${sec.heading}`);
  for (const line of sec.body.split('\n')) {
    if (!line.trim()) continue;
    assert.ok(privacyText.includes(norm(line)), `privacy.html 문구 불일치: ${line.slice(0, 40)}`);
  }
}
for (const kw of [
  '김지현', 'jgim53722@gmail.com', 'Supabase ap-northeast-2', '서울 리전',
  'Google LLC (미국)', 'Gemini API', '유료 Gemini API', '모델 학습 및 품질 개선에 활용되지 않습니다',
  '음성 입력', '사진·PDF', '회원탈퇴', '내 데이터 관리', '기록한 증상·부작용',
  '이 화면은 본인이 기록한 개인 메모이며, 의학적 진단·치료를 대체하지 않아요. 의료 상담은 전문 의료진과 상의하세요.',
  'AI 정리 결과는 참고용이며 오류가 있을 수 있어요. 진단·처방 판단은 의사와 상의하세요.',
]) {
  assert.ok(privacyText.includes(kw), `privacy.html 필수 내용 누락: ${kw}`);
}

// ── jsdom globals ──
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'https://localhost/', pretendToBeVisual: true,
});
const {window} = dom;
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'FileReader', 'Blob']) {
  if (key in window) {
    try {Object.defineProperty(global, key, {value: window[key], configurable: true, writable: true});} catch {}
  }
}
window.HTMLElement.prototype.scrollIntoView = function () {};
global.IS_REACT_ACT_ENVIRONMENT = true;

// ── supabase mock (기기 저장 모드만 사용) ──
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
        select() {const chain = {eq() {return chain;}, maybeSingle: async () => ({data: null, error: {code: '42P01', message: 'no table'}})}; return chain;},
        upsert: async () => ({error: null}),
      };
    }
    if (table === 'health_cards') {
      return uiCloud.makeCloudHealthCardsTable(state);
    }
    if (table === 'records') {
      return uiCloud.makeCloudRecordsTable(state);
    }
    throw new Error('unexpected table ' + table);
  },
  storage: {
    from() {
      return {
        upload: async () => ({error: null}),
        createSignedUrl: async () => ({data: {signedUrl: 'https://signed.example/x'}, error: null}),
        getPublicUrl: (p) => ({data: {publicUrl: `https://x/${p}`}}),
        remove: async () => ({error: null}),
      };
    },
  },
};

// ── fetch mock ──
const chatCalls = [];
global.fetch = async (url, init) => {
  const urlStr = String(url);
  if (urlStr.includes('/api/transcribe')) return {ok: true, status: 200, json: async () => ({text: '받아쓰기'})};
  if (urlStr.includes('/api/chat')) {
    chatCalls.push({url: urlStr, body: init && init.body ? JSON.parse(init.body) : null});
    return {ok: true, status: 200, json: async () => ({intent: 'single', summary: null, items: [], extracted: null, missing: [], question: '조금 더 알려주세요.', new_medications: []})};
  }
  throw new Error('unexpected fetch ' + urlStr);
};

// ── MediaRecorder mock (첫 녹음 안내 확인 → 녹음 시작 확인용) ──
class FakeTrack {constructor() {this.kind = 'audio'; this.stopped = false;} stop() {this.stopped = true;}}
class FakeStream {constructor() {this.tracks = [new FakeTrack()];} getTracks() {return this.tracks;}}
class FakeRecorder {
  constructor(stream, opts) {
    this.stream = stream; this.opts = opts || {};
    this.mimeType = (opts && opts.mimeType) || '';
    this.state = 'inactive'; this.ondataavailable = null; this.onstop = null; this.onerror = null;
    FakeRecorder.instances.push(this);
  }
  static isTypeSupported(t) {return ['audio/webm;codecs=opus', 'audio/webm'].includes(t);}
  start() {this.state = 'recording';}
  stop() {if (this.state === 'inactive') return; this.state = 'inactive'; if (this.onstop) this.onstop();}
}
FakeRecorder.instances = [];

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
function allButtons() {return [...document.querySelectorAll('button')];}
function byLabel(label) {return allButtons().find(b => b.getAttribute('aria-label') === label);}
function byText(label) {
  return allButtons().find(b => (b.textContent || '').trim() === label || b.getAttribute('aria-label') === label)
    || [...document.querySelectorAll('a')].find(a => (a.textContent || '').trim() === label);
}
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
function reset() {
  window.localStorage.clear();
  state.session = null; state.recordsRows = []; state.healthCardRow = null;
  chatCalls.length = 0;
  FakeRecorder.instances.length = 0;
  try {delete window.AudioContext;} catch {window.AudioContext = undefined;}
  try {delete window.webkitAudioContext;} catch {window.webkitAudioContext = undefined;}
}
function deviceMode() {
  window.localStorage.setItem('storage_mode', 'device');
  window.localStorage.setItem('healstory.first_run.done', '1');
}
// AI 채팅·음성은 로그인 후에만 쓸 수 있다 — 기본 건강카드가 있는 로그인 사용자로 연다.
function loginSession() {
  uiCloud.loginSession(state);
  state.healthCardRow = {medications: ['루틴약'], allergies: [], conditions: [], family_history: [], past_medications: [], supplements: [], vaccinations: [], specialty_cards: {}};
  window.localStorage.setItem('healstory.first_run.done', '1');
}
function setRecorderEnv() {
  window.MediaRecorder = FakeRecorder;
  window.navigator.mediaDevices = {getUserMedia: async () => new FakeStream()};
  global.MediaRecorder = FakeRecorder;
}
async function openChat() {
  await tap(byLabel('기록하기'));
  assert.ok(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), '채팅 입력창 열림');
}
async function attachFiles(files) {
  const input = document.querySelector('input[type="file"][accept*=".pdf"]');
  assert.ok(input, '파일 첨부 input');
  Object.defineProperty(input, 'files', {value: files, configurable: true});
  await act(async () => {input.dispatchEvent(new window.Event('change', {bubbles: true}));});
  await settle(120);
}

const DISCLAIMER_HC = '이 화면은 본인이 기록한 개인 메모이며, 의학적 진단·치료를 대체하지 않아요. 의료 상담은 전문 의료진과 상의하세요.';
const DISCLAIMER_CHAT = 'AI 정리 결과는 참고용이며 오류가 있을 수 있어요.\n진단·처방 판단은 의사와 상의하세요.';
const DISCLAIMER_ATTACH = '선택한 사진·PDF만 글자 정리에 사용해요. 주민등록번호 등 민감한 정보는 가리고 올려 주세요.';

(async () => {
  // ════════════════════════════════════════════════════════════
  // 1) 건강카드 화면 — 의료 면책 고지 + '기록한 증상·부작용' 라벨
  // ════════════════════════════════════════════════════════════
  reset(); deviceMode();
  window.localStorage.setItem('healstory.health_card', JSON.stringify({
    medications: ['아모디핀 5mg'], allergies: ['새우'], conditions: ['편두통 메모'], familyHistory: ['부 - 고혈압'],
  }));
  await mount();
  await tap(byLabel('건강카드'));
  const hcNote = document.querySelector('[data-disclaimer="healthcard"]');
  assert.ok(hcNote, '건강카드 화면 의료 면책 고지');
  assert.equal((hcNote.textContent || '').trim(), DISCLAIMER_HC, '건강카드 의료 면책 문구');
  assert.match(text(), /기록한 증상·부작용/, '건강카드 라벨 기록한 증상·부작용');
  assert.doesNotMatch(text(), /진단·부작용/, '예전 진단·부작용 라벨 제거');
  assert.match(text(), /편두통 메모/, '기존 데이터(conditions) 그대로 표시');

  // 기본 건강 정보 수정 오버레이 — 라벨·플레이스홀더·면책
  await tap(byText('기본 건강 정보 수정하기'));
  assert.ok(document.querySelector('input[placeholder="증상, 메모 또는 부작용 입력"]'), '수정 입력창 플레이스홀더 교체');
  assert.ok(document.querySelector('[data-disclaimer="healthcard"]'), '기본 건강 정보 오버레이 면책 고지');
  assert.match(text(), /기록한 증상·부작용/, '수정 오버레이 라벨');
  await tap(byLabel('뒤로가기'));

  // 과별 건강카드 시트 — 면책 고지
  await tap(byText('+ 과별 카드 추가하기'));
  assert.ok(document.querySelector('[data-specialty-sheet] [data-disclaimer="healthcard"]'), '과별 건강카드 시트 면책 고지');
  await tap(byLabel('과별 건강카드 닫기'));
  await unmount();

  // 기록도 기본 건강카드도 없는 첫 화면 — 면책 고지
  reset(); deviceMode();
  await mount();
  await tap(byLabel('건강카드'));
  assert.ok(document.querySelector('[data-disclaimer="healthcard"]'), '첫 건강카드 화면 면책 고지');
  assert.match(text(), /처음부터 전부 기억하지 않아도 돼요/);
  await unmount();

  // 기록은 있지만 기본 건강카드가 비어 있는 화면 — 면책 고지 + 라벨 문구
  reset(); deviceMode();
  window.localStorage.setItem('onrecord.entries.v1', JSON.stringify([{
    id: 'local-1', date: '2026-12-20', dateNote: '', category: '일상·증상', title: '기기 기록',
    body: '', original: '', hospital: '', cost: '', planned: false, photos: [],
  }]));
  await mount();
  await tap(byLabel('건강카드'));
  assert.ok(document.querySelector('[data-disclaimer="healthcard"]'), '빈 기본 건강카드 화면 면책 고지');
  assert.match(text(), /아직 등록된 기본 건강카드가 없어요\. 복용 중인 약, 알레르기, 기록한 증상·부작용, 가족력을 추가해 보세요\./);
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 2) 채팅 — AI 참고용 고지 + 사진·PDF 첨부 주의 + 첫 녹음 마이크 안내
  // ════════════════════════════════════════════════════════════
  reset(); loginSession(); setRecorderEnv();
  await mount();
  await openChat();
  const chatNote = document.querySelector('[data-disclaimer="chat"]');
  assert.ok(chatNote, '채팅 AI 참고용 고지');
  assert.equal((chatNote.textContent || '').trim(), DISCLAIMER_CHAT, '채팅 고지 문구');
  assert.equal(chatNote.style.whiteSpace, 'pre-line', '채팅 고지는 2줄 줄바꿈(pre-line)');
  assert.equal(chatNote.style.textAlign, 'left', '채팅 하단 고지 좌측 정렬');
  assert.equal((chatNote.textContent || '').split('\n').length, 2, '채팅 고지 2줄');
  assert.equal(document.querySelector('[data-disclaimer="attachment"]'), null, '첨부 전에는 첨부 고지 없음');

  const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  await attachFiles([new window.File([PNG_BYTES], 'receipt.png', {type: 'image/png'})]);
  const attNote = document.querySelector('[data-disclaimer="attachment"]');
  assert.ok(attNote, '사진 첨부 시 주의 고지');
  assert.equal((attNote.textContent || '').trim(), DISCLAIMER_ATTACH, '사진·PDF 첨부 고지 문구');
  assert.match(text(), /첨부한 사진·PDF는 전송하면 AI가 읽어 건강 기록으로 정리해요/, '기존 첨부 안내 유지');

  // 첫 녹음 → 마이크 사용 안내 → 확인해야 녹음 시작
  assert.equal(window.localStorage.getItem('healstory.mic_notice_seen'), null);
  await tap(byLabel('음성 입력'));
  assert.ok(document.querySelector('[data-mic-notice]'), '첫 녹음 마이크 사용 안내');
  assert.match(text(), /음성을 텍스트로 바꾸기 위해 마이크 권한을 사용해요\. 변환된 텍스트 외의 음성은 따로 저장하지 않아요\./, '마이크 사용 안내 문구');
  assert.equal(FakeRecorder.instances.length, 0, '확인 전 녹음 시작 안 함');
  await tap(byLabel('확인하고 말하기'));
  assert.equal(FakeRecorder.instances.length, 1, '확인 후 녹음 시작');
  assert.equal(window.localStorage.getItem('healstory.mic_notice_seen'), '1', '마이크 안내 확인 저장');
  assert.ok(!document.querySelector('[data-mic-notice]'), '확인 후 안내 닫힘');
  await tap(byLabel('녹음 중지'));
  await settle(40);
  // 두 번째 녹음은 안내 없이 바로 시작
  await tap(byLabel('음성 입력'));
  assert.ok(!document.querySelector('[data-mic-notice]'), '두 번째 녹음은 안내 없음');
  assert.equal(FakeRecorder.instances.length, 2);
  await unmount();

  console.log('PASS: policyComplianceUi — 건강카드·채팅·과별시트 의료 면책 고지(채팅 2줄·좌측 정렬), 기록한 증상·부작용 라벨(수정 플레이스홀더 포함), 사진·PDF 첨부 주의 고지, 첫 녹음 1회 마이크 사용 안내(확인 후 녹음·localStorage 저장·재표시 없음), 공개 /privacy.html 원문(policies.ts 전체 일치·운영자·서울 리전·Gemini 국외 이전·유료 Gemini API 고지·삭제 권리·의료 면책)과 dist 빌드 복사·서버 라우트·반응형 메타');
})().catch(e => {console.error(e); process.exit(1);});
