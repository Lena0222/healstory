// 마이크 버튼 MediaRecorder → /api/transcribe UI 통합 테스트
// (jsdom + React + supabase/fetch/MediaRecorder 모킹)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');
const {JSDOM} = require('jsdom');
const uiCloud = require('./uiCloudMock.cjs');

const root = process.cwd();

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

// ── /api/* fetch mock ──
const chatCalls = [];
const transcribeCalls = [];
let transcribeResponder = null;
global.fetch = async (url, init) => {
  const urlStr = String(url);
  if (urlStr.includes('/api/transcribe')) {
    const body = init && init.body ? JSON.parse(init.body) : null;
    transcribeCalls.push({url: urlStr, body});
    if (!transcribeResponder) throw new Error('transcribeResponder 미설정');
    let payload;
    try {payload = await transcribeResponder(body, transcribeCalls.length - 1);}
    catch (e) {payload = e instanceof Error ? e : new Error(String(e));}
    return {ok: !(payload instanceof Error), status: payload instanceof Error ? 500 : 200, json: async () => (payload instanceof Error ? {error: payload.message} : payload)};
  }
  if (urlStr.includes('/api/chat')) {
    chatCalls.push({url: urlStr, body: init && init.body ? JSON.parse(init.body) : null});
    return {ok: true, status: 200, json: async () => ({intent: 'single', summary: null, items: [], extracted: null, missing: [], question: '조금 더 알려주세요.', new_medications: []})};
  }
  throw new Error('unexpected fetch ' + url);
};

// ── MediaRecorder mock ──
class FakeTrack {
  constructor() {this.kind = 'audio'; this.stopped = false;}
  stop() {this.stopped = true;}
}
class FakeStream {
  constructor() {this.tracks = [new FakeTrack(), new FakeTrack()];}
  getTracks() {return this.tracks;}
}
class FakeRecorder {
  constructor(stream, opts) {
    assert.ok(stream instanceof FakeStream, '생성자에 스트림 전달');
    this.stream = stream;
    this.opts = opts || {};
    this.mimeType = (opts && opts.mimeType) || '';
    this.audioBitsPerSecond = (opts && opts.audioBitsPerSecond) || 0;
    this.timeslice = null;
    this.state = 'inactive';
    this.ondataavailable = null;
    this.onstop = null;
    this.onerror = null;
    FakeRecorder.instances.push(this);
  }
  start(timeslice) {this.state = 'recording'; this.timeslice = timeslice === undefined ? null : timeslice;}
  stop() {
    if (this.state === 'inactive') return;
    this.state = 'inactive';
    // 마지막 청크를 내보내고 onstop 발화
    if (this.ondataavailable && this.pendingChunk) {
      this.ondataavailable({data: this.pendingChunk});
    }
    if (this.onstop) this.onstop();
  }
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
const REC_KEY = 'onrecord.entries.v1';
function text() {return document.body.textContent || '';}
function allButtons() {return [...document.querySelectorAll('button')];}
function byLabel(label) {return allButtons().find(b => b.getAttribute('aria-label') === label);}
function click(el) {assert.ok(el, '요소를 찾을 수 없음'); el.dispatchEvent(new window.MouseEvent('click', {bubbles: true}));}
async function settle(ms = 30) {await act(async () => {await new Promise(r => setTimeout(r, ms));});}
async function tap(el) {await act(async () => {click(el);}); await settle();}
function makeChunkBytes(textBytes, padTo = 2048) {
  // 실제 녹음처럼 최소 크기 이상의 바이트를 담는다(무음 크기 방어 기준 1024바이트 이상).
  const len = Math.max(textBytes.length, padTo);
  const bytes = new Uint8Array(len);
  for (let i = 0; i < textBytes.length; i++) bytes[i] = textBytes.charCodeAt(i);
  for (let i = textBytes.length; i < len; i++) bytes[i] = (i * 31 + 7) % 251;
  return bytes;
}
function makeChunk(textBytes, padTo = 2048) {
  // Blob을 FileReader로 읽어 base64로 만들 수 있어야 하므로 실제 바이트를 담는다.
  return new window.Blob([makeChunkBytes(textBytes, padTo)], {type: 'audio/webm'});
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
  transcribeCalls.length = 0;
  transcribeResponder = null;
  FakeRecorder.instances.length = 0;
  try {delete window.AudioContext;} catch {window.AudioContext = undefined;}
  try {delete window.webkitAudioContext;} catch {window.webkitAudioContext = undefined;}
}
// AnalyserNode를 흉내 낸 가짜 AudioContext — amplitude 0이면 무음, >0.015면 음성 피크.
function setAudioContextEnv(amplitude) {
  class FakeAnalyser {
    constructor() {this.fftSize = 2048;}
    getFloatTimeDomainData(buf) {
      for (let i = 0; i < buf.length; i++) buf[i] = amplitude ? (i % 2 ? amplitude : -amplitude) : 0;
    }
  }
  class FakeAudioContext {
    constructor() {this.closed = false;}
    createMediaStreamSource() {return {connect() {}};}
    createAnalyser() {return new FakeAnalyser();}
    resume() {}
    close() {this.closed = true;}
  }
  window.AudioContext = FakeAudioContext;
  return FakeAudioContext;
}
// 무음/짧은 녹음 방어 기준(0.6초)을 넘기기 위해 실제로 조금 기다린다.
async function recordFor(ms = 660) {await settle(ms);}
function deviceMode() {
  // 음성 입력(AI)은 로그인 후에만 쓴다 — 로그인 세션 + 기본 건강카드가 있는 상태로 연다.
  uiCloud.loginSession(state);
  state.healthCardRow = {medications: ['루틴약'], allergies: [], conditions: [], family_history: [], past_medications: [], supplements: [], vaccinations: [], specialty_cards: {}};
  window.localStorage.setItem('healstory.first_run.done', '1');
}
async function openChat() {
  await tap(byLabel('기록하기'));
  assert.ok(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), '채팅 입력창 열림');
}
// 첫 녹음이면 1회 마이크 사용 안내가 뜬다 → '확인하고 말하기'로 이어서 녹음을 시작한다.
async function startMic() {
  await tap(byLabel('음성 입력'));
  const confirm = byLabel('확인하고 말하기');
  if (confirm) await tap(confirm);
}
function setRecorderEnv() {
  window.MediaRecorder = FakeRecorder;
  window.navigator.mediaDevices = {getUserMedia: async () => new FakeStream()};
  FakeRecorder.isTypeSupported = (t) => ['audio/webm;codecs=opus', 'audio/webm'].includes(t);
  global.MediaRecorder = FakeRecorder;
}
function removeRecorderEnv() {
  try {delete window.MediaRecorder;} catch {window.MediaRecorder = undefined;}
  try {delete window.navigator.mediaDevices;} catch {window.navigator.mediaDevices = undefined;}
}

(async () => {
  // ════════════════════════════════════════════════════════════
  // 1) 녹음 시작 → 상태 표시 → 다시 눌러 정지 → 변환 중 표시 → 입력창 채움
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  setRecorderEnv();
  transcribeResponder = () => ({text: '어제 내과 다녀왔어요. 감기약 처방 받았어요.'});
  await mount();
  await openChat();

  const mic = byLabel('음성 입력');
  assert.ok(mic, '마이크 버튼(음성 입력)');
  assert.equal(mic.getAttribute('data-mic-button'), 'true');

  // 녹음 시작 — 첫 녹음이면 1회 마이크 사용 안내를 먼저 보여 준다
  await tap(mic);
  assert.ok(document.querySelector('[data-mic-notice]'), '첫 녹음 마이크 사용 안내 표시');
  assert.match(text(), /음성을 텍스트로 바꾸기 위해 마이크 권한을 사용해요\. 변환된 텍스트 외의 음성은 따로 저장하지 않아요\./, '마이크 사용 안내 문구');
  assert.equal(FakeRecorder.instances.length, 0, '안내 확인 전에는 녹음 시작 안 함');
  assert.equal(window.localStorage.getItem('healstory.mic_notice_seen'), null, '안내 확인 전에는 저장하지 않음');
  await tap(byLabel('확인하고 말하기'));
  assert.equal(window.localStorage.getItem('healstory.mic_notice_seen'), '1', '안내 확인 후 1회 저장');
  assert.ok(!document.querySelector('[data-mic-notice]'), '확인 후 안내 닫힘');
  assert.equal(FakeRecorder.instances.length, 1, 'MediaRecorder 생성');
  const rec1 = FakeRecorder.instances[0];
  assert.equal(rec1.mimeType, 'audio/webm;codecs=opus', 'isTypeSupported 첫 후보 선택');
  assert.equal(rec1.audioBitsPerSecond, 32000, '전사용 낮은 비트레이트(32kbps) 설정');
  assert.equal(rec1.timeslice, 250, '250ms 청크 단위로 녹음 데이터 수집');
  assert.equal(rec1.state, 'recording');
  assert.equal(byLabel('녹음 중지'), mic, '녹음 중 aria-label 전환');
  // 음성 녹음 중 마이크(녹음 컨트롤)와 보내기 버튼 사이 간격은 8px 이상
  const actions1 = document.querySelector('[data-composer-actions]');
  assert.ok(actions1, '마이크·보내기 버튼 감싸는 영역');
  assert.equal(actions1.style.gap, '8px', '녹음 컨트롤 ↔ 보내기 버튼 간격 8px');
  assert.equal(mic.getAttribute('data-recording'), 'true');
  assert.match(mic.getAttribute('style') || '', /box-shadow:\s*0 0 0 2px/, '녹음 중 강조 링');
  assert.ok(document.querySelector('[data-mic-status="recording"]'), '녹음 중 상태 배지');
  assert.match(text(), /녹음 중/, '녹음 중 안내 문구');
  assert.ok(document.querySelector('[data-mic-dot]'), '녹음 중 점 표시');
  // 스트림 트랙은 아직 살아 있어야 한다
  const stream1 = rec1.stream;
  assert.ok(stream1.tracks.every(t => !t.stopped), '녹음 중에는 트랙 유지');

  // 0.6초 이상 녹음 후 중지 → 변환 중(응답을 잡아 두어 '변환 중' 상태를 확정적으로 본다)
  let releaseTranscribe;
  const pendingTranscribe = new Promise(resolve => {releaseTranscribe = resolve;});
  transcribeResponder = () => pendingTranscribe;
  rec1.pendingChunk = makeChunk('fakeaudio');
  await recordFor();
  await tap(mic);
  await settle(150);
  assert.equal(rec1.state, 'inactive');
  assert.ok(stream1.tracks.every(t => t.stopped), '녹음 종료 시 모든 트랙 stop()');
  assert.equal(transcribeCalls.length, 1, '/api/transcribe 호출');
  assert.equal(transcribeCalls[0].body.audioBase64, Buffer.from(makeChunkBytes('fakeaudio')).toString('base64'), 'Blob base64 변환');
  assert.equal(transcribeCalls[0].body.mimeType, 'audio/webm;codecs=opus', '원본 mimeType 전달');
  assert.equal(byLabel('음성 인식 중') ? true : false, true, '변환 중 aria-label');
  assert.equal(mic.getAttribute('data-transcribing'), 'true', '변환 중 data 표시');
  assert.ok(document.querySelector('[data-mic-status="transcribing"]'), '변환 중 상태 배지');
  assert.match(text(), /음성을 글로 바꾸는 중/, '변환 중 안내 문구');
  // 변환 중에는 버튼이 막혀 있다
  const disabled = mic.getAttribute('disabled');
  assert.ok(disabled !== null && disabled !== undefined, '변환 중 마이크 비활성화');

  // 변환 완료 → 입력창에 텍스트
  releaseTranscribe({text: '어제 내과 다녀왔어요. 감기약 처방 받았어요.'});
  await settle(120);
  const ta = document.querySelector('textarea[placeholder="건강 기록 남기기"]');
  assert.ok(ta);
  assert.equal(ta.value, '어제 내과 다녀왔어요. 감기약 처방 받았어요.', '인식 텍스트가 입력창에 채워짐');
  assert.equal(byLabel('녹음 중지') ? true : false, false, '녹음 종료 후 aria-label 복귀');
  assert.equal(byLabel('음성 입력') ? true : false, true);
  assert.equal(mic.getAttribute('data-transcribing'), 'false');
  assert.ok(!document.querySelector('[data-mic-status]'), '상태 배지 제거');
  assert.equal(byLabel('전송') ? true : false, true, '텍스트가 생겨 전송 버튼 노출');

  // ════════════════════════════════════════════════════════════
  // 2) 기존 텍스트가 있으면 공백 두고 이어 붙인다
  // ════════════════════════════════════════════════════════════
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  await act(async () => {setter.call(ta, '병원비는'); ta.dispatchEvent(new window.Event('input', {bubbles: true}));});
  await settle(20);
  transcribeResponder = () => ({text: '12000원'});
  await startMic();
  assert.ok(!document.querySelector('[data-mic-notice]'), '한 번 확인한 뒤에는 안내를 다시 띄우지 않는다');
  const rec2 = FakeRecorder.instances[1];
  rec2.pendingChunk = makeChunk('fakeaudio2');
  await recordFor();
  await tap(byLabel('녹음 중지'));
  await settle(120);
  assert.equal(transcribeCalls.length, 2);
  assert.equal(document.querySelector('textarea[placeholder="건강 기록 남기기"]').value, '병원비는 12000원', '기존 텍스트 + 공백 + 새 텍스트');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 3) 빈 음성 → 스낵바 안내, 입력창 변화 없음
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  setRecorderEnv();
  transcribeResponder = () => ({text: ''});
  await mount();
  await openChat();
  await startMic();
  FakeRecorder.instances[0].pendingChunk = makeChunk('emptyvoice');
  await recordFor();
  await tap(byLabel('녹음 중지'));
  await settle(120);
  assert.match(text(), /음성이 들리지 않았어요\. 다시 말씀해 주세요\./, '빈 음성 스낵바');
  assert.equal(document.querySelector('textarea[placeholder="건강 기록 남기기"]').value, '', '입력창 변화 없음');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 4) API 실패 → 스낵바 안내
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  setRecorderEnv();
  transcribeResponder = () => new Error('Gemini error');
  await mount();
  await openChat();
  await startMic();
  FakeRecorder.instances[0].pendingChunk = makeChunk('api-fail');
  await recordFor();
  await tap(byLabel('녹음 중지'));
  await settle(120);
  assert.match(text(), /음성 인식에 실패했어요/, 'API 실패 스낵바');
  assert.equal(document.querySelector('textarea[placeholder="건강 기록 남기기"]').value, '', '실패 시 입력창 변화 없음');
  assert.equal(byLabel('음성 입력') ? true : false, true, '실패 후 버튼 정상 복귀');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 5) 마이크 권한 거부(NotAllowedError) → 스낵바 안내
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  window.MediaRecorder = FakeRecorder;
  window.navigator.mediaDevices = {
    getUserMedia: async () => {const e = new Error('denied'); e.name = 'NotAllowedError'; throw e;},
  };
  await mount();
  await openChat();
  await startMic();
  await settle(80);
  assert.match(text(), /마이크 권한이 필요해요/, '권한 거부 스낵바');
  assert.equal(FakeRecorder.instances.length, 0, '권한 거부 시 녹음기 없음');
  assert.ok(!document.querySelector('[data-mic-status]'), '녹음 상태 배지 없음');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 6) MediaRecorder 미지원 → 스낵바 안내
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  removeRecorderEnv();
  await mount();
  await openChat();
  await startMic();
  await settle(60);
  assert.match(text(), /이 브라우저는 음성 입력을 지원하지 않아요/, '미지원 스낵바');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 7) 채팅 닫기(closeChat) 시 녹음 취소·스트림 정리
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  setRecorderEnv();
  transcribeResponder = () => ({text: '늦게 도착한 텍스트'});
  await mount();
  await openChat();
  await startMic();
  const rec7 = FakeRecorder.instances[0];
  rec7.pendingChunk = makeChunk('late');
  await tap(byLabel('뒤로가기'));
  await settle(30);
  assert.equal(rec7.state, 'inactive', '닫기 시 녹음 중지');
  assert.ok(rec7.stream.tracks.every(t => t.stopped), '닫기 시 트랙 정리');
  assert.equal(transcribeCalls.length, 0, '취소된 녹음은 API로 보내지 않는다');
  // 닫힌 뒤 입력창도 없다
  assert.equal(document.querySelector('textarea[placeholder="건강 기록 남기기"]'), null, '채팅 닫힘');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 8) Safari 계열(audio/mp4) MIME 선택
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  setRecorderEnv();
  FakeRecorder.isTypeSupported = (t) => t === 'audio/mp4';
  transcribeResponder = () => ({text: '아침에 약 먹었어요'});
  await mount();
  await openChat();
  await startMic();
  const rec8 = FakeRecorder.instances[0];
  assert.equal(rec8.mimeType, 'audio/mp4', 'Safari 계열 mp4 선택');
  rec8.pendingChunk = makeChunk('mp4audio');
  await recordFor();
  await tap(byLabel('녹음 중지'));
  await settle(120);
  assert.equal(transcribeCalls[0].body.mimeType, 'audio/mp4');
  assert.equal(document.querySelector('textarea[placeholder="건강 기록 남기기"]').value, '아침에 약 먹었어요');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 9) isTypeSupported 미제공 환경에서도 녹음 동작(기본 MIME)
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  delete FakeRecorder.isTypeSupported;
  window.MediaRecorder = FakeRecorder;
  window.navigator.mediaDevices = {getUserMedia: async () => new FakeStream()};
  transcribeResponder = () => ({text: '호환 환자'});
  await mount();
  await openChat();
  await startMic();
  const rec9 = FakeRecorder.instances[0];
  assert.equal(rec9.mimeType, '', '옵션 없이 생성');
  rec9.pendingChunk = makeChunk('plain');
  await recordFor();
  await tap(byLabel('녹음 중지'));
  await settle(120);
  assert.equal(document.querySelector('textarea[placeholder="건강 기록 남기기"]').value, '호환 환자');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 10) 0.6초 미만 짧은 녹음 → 서버로 보내지 않고 안내(무음 환각 방지)
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  setRecorderEnv();
  transcribeResponder = () => ({text: '지어낸 문장'});
  await mount();
  await openChat();
  await startMic();
  FakeRecorder.instances[0].pendingChunk = makeChunk('tooshort');
  await tap(byLabel('녹음 중지'));
  await settle(40);
  assert.equal(transcribeCalls.length, 0, '짧은 녹음은 /api/transcribe 호출 안 함');
  assert.match(text(), /음성이 들리지 않았어요\. 다시 말씀해 주세요\./, '짧은 녹음 안내 스낵바');
  assert.equal(document.querySelector('textarea[placeholder="건강 기록 남기기"]').value, '', '입력창 변화 없음');
  assert.equal(byLabel('음성 입력') ? true : false, true, '버튼 정상 복귀');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 11) 오디오 데이터가 무음 수준으로 작음 → 서버로 보내지 않고 안내
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  setRecorderEnv();
  transcribeResponder = () => ({text: '지어낸 문장'});
  await mount();
  await openChat();
  await startMic();
  FakeRecorder.instances[0].pendingChunk = makeChunk('tiny', 128);
  await recordFor();
  await tap(byLabel('녹음 중지'));
  await settle(40);
  assert.equal(transcribeCalls.length, 0, '무음 수준 크기는 API 호출 안 함');
  assert.match(text(), /음성이 들리지 않았어요\. 다시 말씀해 주세요\./, '무음 크기 안내 스낵바');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // 12) AnalyserNode PCM 피크 — 무음이면 전송 안 함, 음성이 감지되면 전송
  // ════════════════════════════════════════════════════════════
  reset();
  deviceMode();
  setRecorderEnv();
  setAudioContextEnv(0);
  transcribeResponder = () => ({text: '지어낸 문장'});
  await mount();
  await openChat();
  await startMic();
  FakeRecorder.instances[0].pendingChunk = makeChunk('silentpeak');
  await recordFor();
  await tap(byLabel('녹음 중지'));
  await settle(40);
  assert.equal(transcribeCalls.length, 0, 'AnalyserNode 피크 0(무음) → API 호출 안 함');
  assert.match(text(), /음성이 들리지 않았어요\. 다시 말씀해 주세요\./, '무음 피크 안내 스낵바');
  assert.equal(document.querySelector('textarea[placeholder="건강 기록 남기기"]').value, '', '입력창 변화 없음');
  await unmount();

  reset();
  deviceMode();
  setRecorderEnv();
  setAudioContextEnv(0.2);
  transcribeResponder = () => ({text: '어제 피검사 다녀왔어요'});
  await mount();
  await openChat();
  await startMic();
  FakeRecorder.instances[0].pendingChunk = makeChunk('voicepeak');
  await recordFor();
  await tap(byLabel('녹음 중지'));
  await settle(120);
  assert.equal(transcribeCalls.length, 1, '음성 피크 감지 → API 호출');
  assert.equal(document.querySelector('textarea[placeholder="건강 기록 남기기"]').value, '어제 피검사 다녀왔어요');
  await unmount();

  console.log('PASS: micUi — MediaRecorder 녹음 시작/중지·변환 중 표시·입력창 채움·이어 붙이기, 비트레이트 32kbps·250ms 청크·마이크↔전송 8px 간격, 빈 음성/API 실패/권한 거부/미지원 스낵바, 닫기 시 트랙 정리·취소, Safari mp4 MIME, isTypeSupported 미제공 동작, 짧은 녹음·무음 크기·AnalyserNode 무음 피크 전송 차단과 음성 피크 전송');
})().catch(e => {console.error(e); process.exit(1);});
