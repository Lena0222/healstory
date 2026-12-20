const assert = require('node:assert/strict');
const fs = require('node:fs');
const babel = require('@babel/core');
const Module = require('node:module');
const path = require('node:path');

function loadApi() {
  const file = 'api/health-card.js';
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

async function call(body, geminiReply, opts = {}) {
  process.env.GEMINI_API_KEY = 'test-key';
  const captured = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, init) => {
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
    await handler({method: opts.method || 'POST', body}, res);
  } finally {
    global.fetch = originalFetch;
  }
  return {...out, captured};
}

const card0 = {medications: [], allergies: [], conditions: [], familyHistory: []};

(async () => {
  // ── 순수 헬퍼 ──
  assert.equal(api.normalizeAllergyTag('피부·성분'), '피부');
  assert.equal(api.normalizeAllergyTag('즉시'), '급성');
  assert.deepEqual(api.mergeLists(['새우'], ['[급성] 새우'], true), ['[급성] 새우']); // 유형 새로 밝혀짐 → 교체
  assert.deepEqual(api.mergeLists(['[급성] 새우'], ['[지연성] 새우'], true), ['[지연성] 새우']); // 유형 정정
  assert.deepEqual(api.mergeLists(['[급성] 새우'], ['[급성] 새우', '[지연성] 유제품'], true), ['[급성] 새우', '[지연성] 유제품']);
  assert.deepEqual(api.mergeLists(['부 - 고혈압'], ['부 - 고혈압', '모 - 당뇨'], false), ['부 - 고혈압', '모 - 당뇨']);
  assert.equal(api.isDecline('없어요'), true);
  assert.equal(api.isDecline('이대로 저장해줘'), true);
  assert.equal(api.isDecline('그냥 저장'), true);
  assert.equal(api.isDecline('복용약은 없어요'), false);
  assert.equal(api.isDecline('모르겠어요'), false);

  // ── 1차 답변 → 유도 질문(프리뷰로 바로 넘어가지 않음) ──
  const first = await call(
    {text: '고혈압약 먹고 있고 새우 알레르기 있는데 급성이에요'},
    {medications: ['고혈압약'], allergies: ['[급성] 새우'], conditions: [], familyHistory: []},
  );
  assert.equal(first.status, 200);
  assert.equal(first.body.done, false);
  assert.equal(first.body.question, api.HEALTH_CARD_FOLLOWUP_QUESTION);
  assert.match(first.body.question, /이런 내용도 같이 등록/);
  assert.match(first.body.question, /급성·지연성|알레르기 세부/);
  assert.match(first.body.question, /가족력/);
  assert.deepEqual(first.body.medications, ['고혈압약']);
  assert.deepEqual(first.body.allergies, ['[급성] 새우']);
  assert.deepEqual(first.body.partial, {
    medications: ['고혈압약'], allergies: ['[급성] 새우'], conditions: [], familyHistory: [],
  });
  assert.ok(first.captured[0].url.includes('generativelanguage.googleapis.com'));
  const systemPrompt = first.captured[0].request.system_instruction.parts[0].text;
  assert.match(systemPrompt, /familyHistory/);
  assert.match(systemPrompt, /부 - 고혈압/);
  assert.match(systemPrompt, /\[급성\] 새우/);

  // ── 2차 답변: 기존 추출분과 합쳐 최종 draft ──
  const prev = {medications: ['고혈압약'], allergies: ['[급성] 새우'], conditions: [], familyHistory: []};
  const convo = [
    {role: 'user', content: '고혈압약 먹고 있고 새우 알레르기 있는데 급성이에요'},
    {role: 'assistant', content: api.HEALTH_CARD_FOLLOWUP_QUESTION},
    {role: 'user', content: '엄마가 당뇨 있고 유제품은 몇 시간 뒤에 배가 아파요'},
  ];
  const second = await call(
    {messages: convo, previous: prev},
    {medications: [], allergies: ['[지연성] 유제품'], conditions: [], familyHistory: ['모 - 당뇨']},
  );
  assert.equal(second.status, 200);
  assert.equal(second.body.done, true);
  assert.equal(second.body.question, null);
  assert.deepEqual(second.body.medications, ['고혈압약']);
  assert.deepEqual(second.body.allergies, ['[급성] 새우', '[지연성] 유제품']);
  assert.deepEqual(second.body.familyHistory, ['모 - 당뇨']);
  assert.equal(second.captured[0].request.contents.length, 3);
  assert.equal(second.captured[0].request.contents[1].role, 'model');

  // 모델이 previous를 빼먹고 새 항목만 줘도 서버가 합친다
  const mergedByServer = await call(
    {messages: convo, previous: prev},
    {medications: ['철분제'], allergies: ['[지연성] 유제품'], conditions: ['갑상선 저하증'], familyHistory: ['모 - 당뇨']},
  );
  assert.deepEqual(mergedByServer.body.medications, ['고혈압약', '철분제']);
  assert.deepEqual(mergedByServer.body.allergies, ['[급성] 새우', '[지연성] 유제품']);
  assert.deepEqual(mergedByServer.body.conditions, ['갑상선 저하증']);

  // ── 2차 답변 '없어요' → 기존 1차 내용 그대로 최종 프리뷰 ──
  const secondDecline = await call(
    {messages: [...convo.slice(0, 2), {role: 'user', content: '없어요'}], previous: prev},
    {medications: [], allergies: [], conditions: [], familyHistory: []},
  );
  assert.equal(secondDecline.body.done, true);
  assert.deepEqual(secondDecline.body.medications, ['고혈압약']);
  assert.deepEqual(secondDecline.body.allergies, ['[급성] 새우']);

  // ── 1차 답변이 명확한 '없음/끝'이면 바로 최종 ──
  for (const decline of ['없어요', '됐어요', '이대로 저장해줘', '그냥 저장']) {
    const r = await call({text: decline}, card0);
    assert.equal(r.body.done, true, decline);
    assert.equal(r.body.question, null, decline);
  }
  const emptyPrevDecline = await call({text: '이대로 저장할게요'}, card0, {});
  assert.deepEqual(emptyPrevDecline.body.medications, []);

  // ── 1차 답변에 알레르기 세부 + 가족력까지 이미 답했으면 유도 질문 생략 ──
  const full = await call(
    {text: '새우 급성 알레르기 있고 아버지가 고혈압이세요'},
    {medications: [], allergies: ['[급성] 새우'], conditions: [], familyHistory: ['부 - 고혈압']},
  );
  assert.equal(full.body.done, true);
  assert.equal(full.body.question, null);
  assert.deepEqual(full.body.familyHistory, ['부 - 고혈압']);

  // 알레르기 유형까지 답하고 가족력은 '없음'을 명확히 → 유도 질문 생략
  const allergyOnlyDeclinedFamily = await call(
    {text: '새우 급성 알레르기 있어요. 가족력은 없어요.'},
    {medications: [], allergies: ['[급성] 새우'], conditions: [], familyHistory: []},
  );
  assert.equal(allergyOnlyDeclinedFamily.body.done, true);

  // 알레르기 이름만 말하고 유형과 가족력을 아직 안 답했으면 유도 질문
  const partial = await call(
    {text: '복숭아 알레르기 있어요'},
    {medications: [], allergies: ['복숭아'], conditions: [], familyHistory: []},
  );
  assert.equal(partial.body.done, false);
  assert.match(partial.body.question, /급성·지연성/);
  assert.match(partial.body.question, /가족력/);

  // 모델이 준 느슨한 태그 표기도 저장 전 정리: [피부·성분] → [피부]
  const normalized = await call(
    {text: '나이아신아마이드가 안 맞아요. 아버지는 고혈압이에요.'},
    {medications: [], allergies: ['[피부·성분] 나이아신아마이드'], conditions: [], familyHistory: ['부 - 고혈압']},
  );
  assert.deepEqual(normalized.body.allergies, ['[피부] 나이아신아마이드']);

  // ── 요청 방어 ──
  const badMethod = await call({text: 'x'}, card0, {method: 'GET'});
  assert.equal(badMethod.status, 405);
  const noText = await call({}, card0);
  assert.equal(noText.status, 400);

  console.log('PASS: /api/health-card — 1차 유도 질문, 2차 병합(알레르기 태그·가족력), 없음/끝 스킵, 태그 정규화');
})().catch(e => {console.error(e); process.exit(1);});
