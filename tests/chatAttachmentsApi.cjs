// /api/chat — 사진·PDF 첨부(attachments) inline_data 조립, 검증(400/413), 텍스트 없는 첨부 전송, 판독 프롬프트 테스트
const assert = require('node:assert/strict');
const fs = require('node:fs');
const babel = require('@babel/core');
const Module = require('node:module');
const path = require('node:path');

const guard = require(path.resolve(process.cwd(), 'src/lib/apiGuard.cjs'));

function loadApi() {
  const file = 'api/chat.js';
  const out = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    filename: file,
    babelrc: false,
    configFile: false,
    plugins: ['@babel/plugin-transform-modules-commonjs'],
  });
  const mod = new Module(file);
  mod.filename = path.resolve(file);
  mod.paths = Module._nodeModulePaths(path.dirname(mod.filename));
  mod._compile(out.code, mod.filename);
  return mod.exports;
}

const api = loadApi();
const handler = api.default;
const usageMock = require('./aiUsageRpcMock.cjs');

async function call(body, geminiReply) {
  guard.resetRateLimit();
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.SUPABASE_URL = 'https://proj.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'anon-key';
  const captured = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
    const u = String(url);
    const rpc = usageMock.usageRpcResponse(u, init);
    if (rpc) return rpc;
    if (u.includes('/auth/v1/user')) return usageMock.jsonRes(200, {id: 'user-1', email: 'u@example.com'});
    if (u.includes('/rest/v1/profiles')) return usageMock.jsonRes(200, []);
    captured.push({url, request: JSON.parse(init.body)});
    return {
      ok: true,
      status: 200,
      json: async () => ({candidates: [{content: {parts: [{text: JSON.stringify(geminiReply)}]}}]}),
    };
  };
  const out = {status: 200, body: null};
  const res = {
    status(code) {out.status = code; return res;},
    json(payload) {out.body = payload; return res;},
  };
  try {
    await handler({method: 'POST', headers: {authorization: 'Bearer token-ok'}, body}, res);
  } finally {
    global.fetch = originalFetch;
  }
  return {...out, captured};
}

const PNG_B64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
const PDF_B64 = Buffer.from('%PDF-1.4 test').toString('base64');

function reply(extracted, extra = {}) {
  return {
    intent: 'single', summary: null, items: [], extracted,
    missing: [], question: null, new_medications: [], ...extra,
  };
}
const examResult = {
  date: '2026-12-18', date_note: null, category: '검사·치료', title: '혈액검사 결과',
  hospital: '온유내과', body: 'TSH 4.2 (참고치 0.4~4.0)', cost: '12000', planned: false,
};

(async () => {
  // ── 0) 상수 ──
  assert.equal(api.MAX_CHAT_ATTACHMENTS, 3);
  assert.equal(api.MAX_CHAT_ATTACHMENTS_TOTAL_BASE64, Math.floor(4.5 * 1024 * 1024));
  assert.deepEqual([...api.ALLOWED_ATTACHMENT_MIME_TYPES].sort(), [
    'application/pdf', 'image/heic', 'image/heif', 'image/jpeg', 'image/png', 'image/webp',
  ]);
  assert.equal(api.ATTACHMENT_DEFAULT_PROMPT, '첨부한 사진·문서 내용을 읽고 건강 기록으로 정리해 주세요.');

  // ── 1) 이미지 첨부 → 마지막 user 메시지 parts에 inline_data 추가 ──
  const r1 = await call(
    {
      messages: [{role: 'user', content: '검사 결과지야'}],
      mode: 'record',
      attachments: [{mimeType: 'image/png', data: PNG_B64}],
    },
    reply(examResult, {new_medications: [{name: '레보티록신', frequency: 'routine'}]}),
  );
  assert.equal(r1.status, 200);
  const parts1 = r1.captured[0].request.contents[0].parts;
  assert.equal(parts1.length, 2, '텍스트 1 + inline_data 1');
  assert.equal(parts1[0].text, '검사 결과지야');
  assert.deepEqual(parts1[1], {inline_data: {mime_type: 'image/png', data: PNG_B64}});
  assert.equal(r1.body.extracted.cost, '12000');

  // ── 2) PDF 첨부 + 텍스트 여러 개 → 마지막 user 메시지에만 inline_data ──
  const r2 = await call(
    {
      messages: [
        {role: 'user', content: '먼저 질문'},
        {role: 'assistant', content: '어떤 날짜인가요?'},
        {role: 'user', content: '2025년 11월 3일이야'},
      ],
      mode: 'record',
      attachments: [
        {mimeType: 'application/pdf', data: PDF_B64},
        {mimeType: 'image/jpeg', data: PNG_B64},
      ],
    },
    reply({...examResult, date: '2025-11-03', date_note: null}),
  );
  assert.equal(r2.status, 200);
  const c2 = r2.captured[0].request.contents;
  assert.equal(c2[0].role, 'user');
  assert.equal(c2[0].parts.length, 1, '이전 user 메시지에는 첨부 없음');
  assert.equal(c2[2].role, 'user');
  assert.equal(c2[2].parts.length, 3, '마지막 user: 텍스트 + PDF + JPEG');
  assert.deepEqual(c2[2].parts[1], {inline_data: {mime_type: 'application/pdf', data: PDF_B64}});
  assert.deepEqual(c2[2].parts[2], {inline_data: {mime_type: 'image/jpeg', data: PNG_B64}});
  assert.equal(r2.body.extracted.date, '2025-11-03', '문서에 인쇄된 과거 날짜는 그대로 유지');

  // ── 3) 텍스트 없이 사진만 보낸 경우 → 기본 안내 문구로 채움 ──
  const r3 = await call(
    {
      messages: [{role: 'user', content: ''}],
      mode: 'record',
      attachments: [{mimeType: 'image/jpeg', data: PNG_B64}],
    },
    reply(examResult),
  );
  assert.equal(r3.status, 200);
  assert.equal(r3.captured[0].request.contents[0].parts[0].text, api.ATTACHMENT_DEFAULT_PROMPT);
  assert.equal(r3.captured[0].request.contents[0].parts[1].inline_data.mime_type, 'image/jpeg');
  assert.equal(r3.captured[0].request.contents[0].parts[1].inline_data.data, PNG_B64);

  // content 필드가 아예 없어도(undefined) 첨부가 있으면 기본 안내 문구로 허용
  const r3b = await call(
    {
      messages: [{role: 'user'}],
      mode: 'record',
      attachments: [{mimeType: 'image/png', data: PNG_B64}],
    },
    reply(examResult),
  );
  assert.equal(r3b.status, 200);
  assert.equal(r3b.captured[0].request.contents[0].parts[0].text, api.ATTACHMENT_DEFAULT_PROMPT);

  // ── 4) 허용 MIME 6종 모두 통과 ──
  for (const mime of ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']) {
    const r = await call(
      {messages: [{role: 'user', content: '첨부'}], mode: 'record', attachments: [{mimeType: mime, data: PNG_B64}]},
      reply(examResult),
    );
    assert.equal(r.status, 200, `${mime} 허용`);
    assert.equal(r.captured[0].request.contents[0].parts[1].inline_data.mime_type, mime);
  }

  // ── 5) 잘못된 형식/MIME → 400 (Gemini 호출 없음) ──
  const bad = [
    ['지원하지 않는 MIME(image/gif)', {attachments: [{mimeType: 'image/gif', data: PNG_B64}]}],
    ['MIME 없음', {attachments: [{data: PNG_B64}]}],
    ['data 없음', {attachments: [{mimeType: 'image/png'}]}],
    ['빈 data', {attachments: [{mimeType: 'image/png', data: ''}]}],
    ['base64가 아닌 data', {attachments: [{mimeType: 'image/png', data: 'not base64!!'}]}],
    ['data: URL 접두사 포함', {attachments: [{mimeType: 'image/png', data: `data:image/png;base64,${PNG_B64}`}]}],
    ['attachments가 배열이 아님', {attachments: {mimeType: 'image/png', data: PNG_B64}}],
    ['attachments 항목이 null', {attachments: [null]}],
  ];
  for (const [label, extra] of bad) {
    const r = await call(
      {messages: [{role: 'user', content: '첨부'}], mode: 'record', ...extra},
      reply(examResult),
    );
    assert.equal(r.status, 400, `${label} → 400`);
    assert.equal(r.captured.length, 0, `${label}: 400이면 Gemini 호출 없음`);
    assert.ok(r.body && r.body.error, `${label}: error 메시지 포함`);
  }

  // ── 6) 개수 3개 초과 → 413 SAFE_TOO_LARGE_ERROR ──
  const r6 = await call(
    {
      messages: [{role: 'user', content: '첨부 4개'}], mode: 'record',
      attachments: Array.from({length: 4}, () => ({mimeType: 'image/png', data: PNG_B64})),
    },
    reply(examResult),
  );
  assert.equal(r6.status, 413);
  assert.equal(r6.body.error, api.SAFE_TOO_LARGE_ERROR);
  assert.equal(r6.captured.length, 0, '413이면 Gemini 호출 없음');
  // 3개는 통과
  const r6b = await call(
    {
      messages: [{role: 'user', content: '첨부 3개'}], mode: 'record',
      attachments: Array.from({length: 3}, () => ({mimeType: 'image/png', data: PNG_B64})),
    },
    reply(examResult),
  );
  assert.equal(r6b.status, 200, '3개까지 허용');
  assert.equal(r6b.captured[0].request.contents[0].parts.length, 4);

  // ── 7) 총 base64 4.5MB 초과 → 413 SAFE_TOO_LARGE_ERROR ──
  const bigData = 'A'.repeat(api.MAX_CHAT_ATTACHMENTS_TOTAL_BASE64 - 8);
  // 3개 합계가 4.5MB를 넘도록: 1번째는 한도 직전, 2번째에서 초과
  const r7 = await call(
    {
      messages: [{role: 'user', content: '큰 파일'}], mode: 'record',
      attachments: [
        {mimeType: 'application/pdf', data: bigData},
        {mimeType: 'image/png', data: PNG_B64},
      ],
    },
    reply(examResult),
  );
  assert.equal(r7.status, 413);
  assert.equal(r7.body.error, api.SAFE_TOO_LARGE_ERROR);
  assert.equal(r7.captured.length, 0);
  // 정확히 한도 이내는 통과
  const r7b = await call(
    {
      messages: [{role: 'user', content: '한도 딱'}], mode: 'record',
      attachments: [
        {mimeType: 'application/pdf', data: 'A'.repeat(api.MAX_CHAT_ATTACHMENTS_TOTAL_BASE64 - PNG_B64.length)},
        {mimeType: 'image/png', data: PNG_B64},
      ],
    },
    reply(examResult),
  );
  assert.equal(r7b.status, 200, '총 base64 한도 이내는 허용');

  // ── 8) attachments 없음/빈 배열은 기존과 동일하게 동작 ──
  const r8 = await call(
    {messages: [{role: 'user', content: '어제 두통 있었어요'}], mode: 'record', attachments: []},
    reply({...examResult, category: '일상·증상', title: '두통'}),
  );
  assert.equal(r8.status, 200);
  assert.equal(r8.captured[0].request.contents[0].parts.length, 1, '빈 배열이면 inline_data 없음');
  assert.equal('attachments' in r8.captured[0].request, false, '요청 body에 attachments 없음');

  // ── 9) SYSTEM·PAST_SYSTEM 프롬프트에 첨부 판독 규칙 포함 ──
  const systemPrompt = r1.captured[0].request.system_instruction.parts[0].text;
  for (const kw of ['약봉투', '처방전', '진료비 영수증', '검사 결과지', 'new_medications', 'cost', 'batch', '추측해서 지어내지 말고', '의학적 해석·진단·처방 판단·약 추천은 하지 않는다']) {
    assert.ok(systemPrompt.includes(kw), `SYSTEM 첨부 판독 규칙: ${kw}`);
  }
  const r9 = await call(
    {messages: [{role: 'user', content: '작년 처방전이야'}], mode: 'past', attachments: [{mimeType: 'image/png', data: PNG_B64}]},
    reply({...examResult, date: '2025-11-03', date_note: null}),
  );
  assert.equal(r9.status, 200);
  const pastPrompt = r9.captured[0].request.system_instruction.parts[0].text;
  for (const kw of ['약봉투', '처방전', '진료비 영수증', '검사 결과지', '추측해서 지어내지 말고', 'batch']) {
    assert.ok(pastPrompt.includes(kw), `PAST_SYSTEM 첨부 판독 규칙: ${kw}`);
  }
  assert.equal(r9.captured[0].request.contents[0].parts[1].inline_data.data, PNG_B64);

  // ── 10) attachments가 있어도 기존 messages 검증(400/413)은 유지 ──
  const r10 = await call(
    {messages: 'not-array', mode: 'record', attachments: [{mimeType: 'image/png', data: PNG_B64}]},
    reply(examResult),
  );
  assert.equal(r10.status, 400);
  const r10b = await call(
    {messages: [{role: 'user', content: 'a'.repeat(api.MAX_CHAT_MESSAGE_CHARS + 1)}], mode: 'record', attachments: [{mimeType: 'image/png', data: PNG_B64}]},
    reply(examResult),
  );
  assert.equal(r10b.status, 413);
  // 첨부도 없고 텍스트도 비어 있으면 400 (빈 입력으로 Gemini 호출 금지)
  const r10c = await call({messages: [{role: 'user', content: '   '}], mode: 'record'}, reply(examResult));
  assert.equal(r10c.status, 400, '빈 메시지 + 첨부 없음 → 400');
  assert.equal(r10c.captured.length, 0, '400이면 Gemini 호출 없음');

  console.log('PASS: /api/chat — 사진·PDF attachments inline_data 조립(마지막 user 메시지), 텍스트 없이 첨부만 보낸 경우 기본 문구, 허용 MIME 6종·400·413 방어, SYSTEM/PAST_SYSTEM 첨부 판독 규칙');
})().catch(e => {console.error(e); process.exit(1);});
