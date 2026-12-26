// AI 말풍선 마크다운 렌더링(### 소제목, **볼드**, -/* 불릿) + /api/chat 프롬프트 지침 테스트
// - AI 요약 말풍선이 ###, **, 줄 시작 -/* 기호를 생으로 노출하지 않고 소제목·<strong>·• 불릿으로 렌더링한다.
// - dangerouslySetInnerHTML 없이 React 엘리먼트로만 렌더링해 HTML/스크립트가 주입되지 않는다.
// - /api/chat 의 SYSTEM·PAST_SYSTEM summary 지침에 마크다운 헤딩 남발 자제 안내가 들어가고 JSON 스키마는 유지된다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');
const {JSDOM} = require('jsdom');
const usageMock = require('./aiUsageRpcMock.cjs');
const uiCloud = require('./uiCloudMock.cjs');

// ── 1) /api/chat 프롬프트 지침 + JSON 스키마 ──────────────────────
async function testChatPrompt() {
  const file = 'api/chat.js';
  const out = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    filename: file, babelrc: false, configFile: false,
    plugins: ['@babel/plugin-transform-modules-commonjs'],
  });
  const mod = new Module(file);
  mod.filename = path.resolve(file);
  mod.paths = Module._nodeModulePaths(path.dirname(mod.filename));
  mod._compile(out.code, mod.filename);
  const handler = mod.exports.default;

  async function call(body, geminiReply) {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.SUPABASE_URL = 'https://proj.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-key';
    require(path.resolve(process.cwd(), 'src/lib/apiGuard.cjs')).resetRateLimit();
    const captured = [];
    const originalFetch = global.fetch;
    global.fetch = async (url, init = {}) => {
      const u = String(url);
      const rpc = usageMock.usageRpcResponse(u, init);
      if (rpc) return rpc;
      if (u.includes('/auth/v1/user')) return usageMock.jsonRes(200, {id: 'user-1', email: 'u@example.com'});
      if (u.includes('/rest/v1/profiles')) return usageMock.jsonRes(200, []);
      captured.push({url, request: JSON.parse(init.body)});
      return {ok: true, status: 200, json: async () => ({candidates: [{content: {parts: [{text: JSON.stringify(geminiReply)}]}}]})};
    };
    const res = {statusCode: 200, payload: null};
    const resObj = {
      status(code) {res.statusCode = code; return resObj;},
      json(payload) {res.payload = payload; return resObj;},
    };
    try {
      await handler({method: 'POST', headers: {authorization: 'Bearer token-ok'}, body}, resObj);
    } finally {
      global.fetch = originalFetch;
    }
    return {...res, captured};
  }

  const summaryReply = {
    intent: 'summary', summary: '현재까지 저장된 기록을 요약해 드려요.', items: [],
    extracted: null, missing: [], question: null, new_medications: [],
  };

  // record 모드(SYSTEM) — summary 지침에 마크다운 헤딩 자제 안내 + 기존 형식 유지
  const r1 = await call(
    {messages: [{role: 'user', content: '저장된 내 기록 요약해줘'}], mode: 'record', context: {records: [{date: '2026-12-18', category: '검사·치료', title: '혈액검사', hospital: '온유내과', body: null, cost: null, planned: false}], healthCard: null}},
    summaryReply,
  );
  assert.equal(r1.statusCode, 200);
  const systemPrompt = r1.captured[0].request.system_instruction.parts[0].text;
  assert.match(systemPrompt, /summary에는 마크다운 헤딩 기호\(###, ## 등\)를 남발하지 말고/, 'SYSTEM summary 지침');
  assert.match(systemPrompt, /깔끔한 문단과 "- " 불릿, 핵심 단어 \*\*강조\*\*만 사용한다/, 'SYSTEM summary 서식 지침');
  assert.match(systemPrompt, /"intent": "single" \| "batch" \| "summary"/, 'JSON 스키마 유지');
  assert.match(systemPrompt, /"summary": null/, 'summary 필드 스키마 유지');
  assert.equal(r1.payload.summary, '현재까지 저장된 기록을 요약해 드려요.', 'summary 응답 그대로 반환');
  assert.equal(r1.payload.intent, 'summary');

  // past 모드(PAST_SYSTEM) — 같은 서식 지침 포함 + 기존 규칙 유지
  const r2 = await call(
    {messages: [{role: 'user', content: '예전 진료 기억이 나는데 추가하고 싶어요'}], mode: 'past'},
    {intent: 'single', summary: null, items: [], extracted: {date: null, date_note: null, category: '일상·증상', title: '진료', hospital: null, body: null, cost: null, planned: false}, missing: [], question: '언제쯤 다녀오셨나요?', new_medications: []},
  );
  assert.equal(r2.statusCode, 200);
  const pastPrompt = r2.captured[0].request.system_instruction.parts[0].text;
  assert.match(pastPrompt, /과거 기억을 떠올릴 수 있도록/);
  assert.match(pastPrompt, /질문·안내 문구에는 마크다운 헤딩 기호\(###, ## 등\)를 남발하지 말고 깔끔한 문단과 핵심 단어 \*\*강조\*\*만 쓴다/, 'PAST_SYSTEM 서식 지침');
  assert.match(pastPrompt, /"extracted":\{date,date_note,end_date,category,title,hospital,body,cost,planned\}/, 'past JSON 스키마 유지');
}

(async () => {
  await testChatPrompt();

  // ── 2) AI 말풍선 UI 렌더링 ─────────────────────────────────────
  // XSS 안전: App.tsx 에 dangerouslySetInnerHTML 사용 금지
  const appSource = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.equal(/dangerouslySetInnerHTML\s*=/.test(appSource), false, 'dangerouslySetInnerHTML 사용 금지');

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
    state.calls = {chat: []};
    state.chatResponse = jsonRes(200, {intent: 'single', summary: null, items: [], extracted: null, missing: [], question: '알려주세요.', new_medications: []});
    state.recordsRows = [];
    window.localStorage.clear();
    window.history.replaceState({}, '', '/');
    window.confirm = () => true;
  }

  const supabaseMock = {
    auth: {
      getSession: async () => ({data: {session: uiCloud.loginSession(state)}}),
      getUser: async () => ({data: {user: state.session?.user || null}}),
      onAuthStateChange: () => ({data: {subscription: {unsubscribe() {}}}}),
      signOut: async () => ({error: null}),
      updateUser: async () => ({data: {user: null}, error: null}),
      resetPasswordForEmail: async () => ({error: null}),
      signInWithOAuth: async () => ({data: null, error: null}),
    },
    rpc: async () => ({data: null, error: null}),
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
            const chain = {eq() {return chain;}, maybeSingle: async () => ({data: null, error: null})};
            return chain;
          },
          upsert: async () => ({error: null}),
        };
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
          getPublicUrl: (p) => ({data: {publicUrl: `https://xyz.supabase.co/storage/v1/object/public/record-photos/${p}`}}),
          remove: async () => ({error: null}),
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
    throw new Error('unexpected fetch ' + u);
  };

  const modCache = new Map();
  function loadFile(filename) {
    filename = fs.realpathSync(filename);
    if (modCache.has(filename)) return modCache.get(filename).exports;
    const mod = new Module(filename, module);
    mod.filename = filename;
    mod.paths = Module._nodeModulePaths(path.dirname(filename));
    modCache.set(filename, mod);
    let source = fs.readFileSync(filename, 'utf8');
    if (filename.startsWith(path.join(process.cwd(), 'src'))) {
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
  const App = loadFile(path.join(process.cwd(), 'src/App.tsx')).default;

  function text() {return document.body.textContent || '';}
  function buttons() {return [...document.querySelectorAll('button')];}
  function byLabel(label) {return buttons().find(b => b.getAttribute('aria-label') === label);}
  function byText(t) {return buttons().find(b => (b.textContent || '').trim() === t);}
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
    // AI 채팅은 로그인 후에만 쓴다 — 예전 기기 모드 대신 로그인 세션으로 연다.
    uiCloud.loginSession(state);
    window.localStorage.setItem('healstory.first_run.done', '1');
  }

  // ════════════════════════════════════════════════════════════
  // A) AI 요약 말풍선 — ### 소제목, **볼드**, -/* 불릿, XSS 문자 그대로 표시
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  const SUMMARY = [
    '현재까지 저장된 12건의 진료 기록과 건강카드 정보를 요약해 드릴게요.',
    '',
    '### 🩺 건강 요약 및 관리 이력',
    '- **주요 질환**: 갑상선기능저하증, 편두통, 자궁근종(1.8cm 유지 중)',
    '- **알레르기**: 페니실린(두드러기), 새우·갑각류(부종)',
    '* **치과 상태**: 투명교정 8개월차, 임플란트 1개(오른쪽 아래 어금니)',
    '',
    '## 💊 복용 중인 약',
    '**루틴** 신지로이드 50mcg: 매일 아침 공복 복용',
    '일반 문단 <img src=x onerror=alert(1)> <script>alert("x")</script>',
    '### 🗓️ 최근 주요 기록 및 예정 일정',
    '- 2026-12-23 (예정) **갑상선 혈액검사(TSH)** 예약',
  ].join('\n');
  state.chatResponse = jsonRes(200, {
    intent: 'summary', summary: SUMMARY, items: [],
    extracted: null, missing: [], question: null, new_medications: [],
  });
  await mount();
  await tap(byLabel('기록하기'));
  assert.ok(byText('저장된 내 기록 요약해줘'), '요약 스타터 칩');
  await tap(byText('저장된 내 기록 요약해줘'));
  await settle(150);
  assert.equal(state.calls.chat.length, 1, '/api/chat 1회 호출');
  assert.equal(state.calls.chat[0].body.messages[state.calls.chat[0].body.messages.length - 1].content, '저장된 내 기록 요약해줘');

  const userBubble = document.querySelector('[data-chat-message="user"]');
  const aiBubble = document.querySelector('[data-chat-message="assistant"]');
  assert.ok(userBubble, '사용자 말풍선');
  assert.equal((userBubble.textContent || '').trim(), '저장된 내 기록 요약해줘', '사용자 메시지는 원문 그대로');
  assert.ok(aiBubble, 'AI 말풍선');

  // 원시 마크다운 기호가 화면에 그대로 노출되지 않는다
  const bubbleText = aiBubble.textContent || '';
  assert.doesNotMatch(bubbleText, /###|\*\*/, 'AI 말풍선에 ### 또는 ** 기호가 생으로 노출되지 않음');
  assert.doesNotMatch(text(), /###|\*\*/, '화면 전체에 ### · ** 기호 없음');
  assert.match(bubbleText, /🩺 건강 요약 및 관리 이력/, '소제목 텍스트 표시');
  assert.match(bubbleText, /💊 복용 중인 약/, '## 소제목 텍스트 표시');
  assert.match(bubbleText, /주요 질환: 갑상선기능저하증/, '볼드 안쪽 텍스트 표시');

  // ### / ## 소제목 → 굵은 소제목(fontWeight 700, marginTop 8px)
  const headings = [...aiBubble.querySelectorAll('[data-ai-heading]')];
  assert.equal(headings.length, 3, '### / ## 소제목 3개');
  for (const h of headings) {
    assert.equal(h.style.fontWeight, '700', '소제목 fontWeight 700');
    assert.equal(h.style.marginTop, '8px', '소제목 marginTop 8px');
    assert.match(h.textContent, /🩺|💊|🗓️/);
  }

  // **강조** → 실제 <strong> 볼드체
  const strongs = [...aiBubble.querySelectorAll('strong')];
  assert.ok(strongs.length >= 5, '**강조**는 <strong>으로 렌더링');
  const strongTexts = strongs.map(s => (s.textContent || '').trim());
  for (const expected of ['주요 질환', '알레르기', '치과 상태', '루틴', '갑상선 혈액검사(TSH)']) {
    assert.ok(strongTexts.includes(expected), `<strong> 텍스트: ${expected}`);
  }
  for (const s of strongs) assert.equal(s.style.fontWeight, '700', '<strong> fontWeight 700');

  // 줄 시작 - / * → • 불릿
  const bullets = [...aiBubble.querySelectorAll('[data-ai-bullet]')];
  assert.equal(bullets.length, 4, '- / * 줄 4개가 불릿으로 표시');
  for (const b of bullets) {
    const t = b.textContent || '';
    assert.ok(t.startsWith('•'), '불릿 기호 •로 시작');
    assert.equal(/^(-|\*)\s/.test(t.replace(/^•\s*/, '')), false, '줄 시작 -/* 기호 제거');
  }
  assert.ok(bullets[0].textContent.includes('주요 질환: 갑상선기능저하증'), '불릿 안 내용 유지');
  assert.ok(bullets[1].textContent.includes('알레르기: 페니실린'), '불릿 안 내용 유지');
  assert.ok(bullets[2].textContent.includes('치과 상태: 투명교정'), '* 불릿도 •로 표시');

  // XSS 안전: 모델이 HTML/스크립트 문자열을 내려도 텍스트로만 표시된다
  assert.equal(aiBubble.querySelectorAll('img,script').length, 0, 'HTML·스크립트 엘리먼트가 주입되지 않음');
  assert.ok(bubbleText.includes('<img src=x onerror=alert(1)>'), 'HTML 문자열은 일반 텍스트로 표시');
  assert.ok(bubbleText.includes('<script>alert("x")</script>'), '스크립트 문자열은 일반 텍스트로 표시');
  await unmount();

  // ════════════════════════════════════════════════════════════
  // B) 마크다운이 없는 일반 AI 질문은 기존처럼 평문 그대로 표시
  // ════════════════════════════════════════════════════════════
  resetAll(); deviceMode();
  state.chatResponse = jsonRes(200, {
    intent: 'single', summary: null, items: [],
    extracted: {date: null, date_note: null, category: '일상·증상', title: '', hospital: null, body: null, cost: null, planned: false},
    missing: [], question: '어느 병원에 다녀오셨나요?', new_medications: [],
  });
  await mount();
  await tap(byLabel('기록하기'));
  await tap(byText('진료를 다녀왔어요'));
  await settle(150);
  const plainBubble = document.querySelector('[data-chat-message="assistant"]');
  assert.ok(plainBubble, 'AI 질문 말풍선');
  assert.equal((plainBubble.textContent || '').trim(), '어느 병원에 다녀오셨나요?', '평문 AI 질문 그대로 표시');
  assert.equal(plainBubble.querySelectorAll('[data-ai-heading],[data-ai-bullet],strong').length, 0, '일반 질문에는 소제목·불릿·볼드 없음');
  await unmount();

  console.log('PASS: AI 말풍선 마크다운 렌더링 — ###/## 소제목(fontWeight 700·marginTop 8px), **볼드** → <strong>, -/* → • 불릿, 원시 기호 비노출, XSS 텍스트 처리, 일반 질문 평문 유지, SYSTEM·PAST_SYSTEM summary 지침 + JSON 스키마 유지');
})().catch(e => {console.error(e); process.exit(1);});
