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
const guard = require(path.resolve(process.cwd(), 'src/lib/apiGuard.cjs'));
const usageMock = require('./aiUsageRpcMock.cjs');

async function call(body, geminiReply, opts = {}) {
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
    await handler({method: opts.method || 'POST', headers: {authorization: 'Bearer token-ok'}, body}, res);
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
  // 과별 카드 객체 정규화·병합
  assert.deepEqual(api.normalizeSpecialtyCards({'치과·교정': [' 임플란트 1개 ', '임플란트 1개', ''], '빈 과': [], '': ['버림']}), {'치과·교정': ['임플란트 1개']});
  assert.deepEqual(api.normalizeSpecialtyCards(null), {});
  assert.deepEqual(api.mergeSpecialtyCards({'치과·교정': ['임플란트 1개']}, {'치과·교정': ['임플란트 1개', '교정 치료 2년'], '여성 건강': ['가다실 접종']}), {
    '치과·교정': ['임플란트 1개', '교정 치료 2년'],
    '여성 건강': ['가다실 접종'],
  });
  // 확장 필드 기본값
  assert.deepEqual(api.normalizeCard({}), {
    medications: [], allergies: [], conditions: [], familyHistory: [],
    pastMedications: [], supplements: [], vaccinations: [], specialtyCards: {},
  });
  assert.deepEqual(api.normalizeCard({past_medications: ['씬지로이드 (2년)'], supplements: ['유산균'], vaccinations: ['독감'], specialty_cards: {'여성 건강': ['가다실 접종']}}), {
    medications: [], allergies: [], conditions: [], familyHistory: [],
    pastMedications: ['씬지로이드 (2년)'], supplements: ['유산균'], vaccinations: ['독감'], specialtyCards: {'여성 건강': ['가다실 접종']},
  });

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
  assert.match(first.body.question, /과거 장기복용 약·영양제·예방접종/);
  assert.match(first.body.question, /과별 상시 이력/);
  assert.deepEqual(first.body.medications, ['고혈압약']);
  assert.deepEqual(first.body.allergies, ['[급성] 새우']);
  assert.deepEqual(first.body.partial, {
    medications: ['고혈압약'], allergies: ['[급성] 새우'], conditions: [], familyHistory: [],
  });
  // 확장 필드가 없을 때는 기존 4항목 응답 형식 그대로(하위 호환)
  assert.equal('pastMedications' in first.body, false);
  assert.equal('supplements' in first.body, false);
  assert.equal('vaccinations' in first.body, false);
  assert.equal('specialtyCards' in first.body, false);
  assert.ok(first.captured[0].url.includes('generativelanguage.googleapis.com'));
  const systemPrompt = first.captured[0].request.system_instruction.parts[0].text;
  assert.match(systemPrompt, /familyHistory/);
  assert.match(systemPrompt, /부 - 고혈압/);
  assert.match(systemPrompt, /\[급성\] 새우/);
  assert.match(systemPrompt, /pastMedications/);
  assert.match(systemPrompt, /supplements/);
  assert.match(systemPrompt, /vaccinations/);
  assert.match(systemPrompt, /specialtyCards/);
  assert.match(systemPrompt, /치과·교정/);
  assert.match(systemPrompt, /가다실/);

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

  // ── 확장 필드(과거 장기복용 약·영양제·예방접종·과별 카드) 추출과 병합 ──
  const extFirst = await call(
    {text: '가다실9 맞았고 유산균 먹고 있어요. 예전에 갑상선 때문에 씬지로이드 2년 먹었고 치과에서 임플란트 했어요'},
    {
      medications: [], allergies: [], conditions: [], familyHistory: [],
      pastMedications: ['갑상선 저하증 - 씬지로이드 (2년)'], supplements: ['유산균'], vaccinations: ['가다실9 접종'],
      specialtyCards: {'치과·교정': ['임플란트 1개'], '여성 건강': ['가다실 접종']},
    },
  );
  assert.equal(extFirst.status, 200);
  assert.equal(extFirst.body.done, false);
  assert.deepEqual(extFirst.body.pastMedications, ['갑상선 저하증 - 씬지로이드 (2년)']);
  assert.deepEqual(extFirst.body.supplements, ['유산균']);
  assert.deepEqual(extFirst.body.vaccinations, ['가다실9 접종']);
  assert.deepEqual(extFirst.body.specialtyCards, {'치과·교정': ['임플란트 1개'], '여성 건강': ['가다실 접종']});
  assert.deepEqual(extFirst.body.partial.specialtyCards, extFirst.body.specialtyCards, '1차 partial에도 확장 필드 포함');

  const prevExt = {
    medications: [], allergies: ['[급성] 새우'], conditions: [], familyHistory: ['부 - 고혈압'],
    pastMedications: ['갑상선 저하증 - 씬지로이드 (2년)'], supplements: ['유산균'], vaccinations: ['가다실9 접종'],
    specialtyCards: {'치과·교정': ['임플란트 1개'], '여성 건강': ['가다실 접종']},
  };
  const extSecond = await call(
    {messages: [...convo.slice(0, 2), {role: 'user', content: '비타민D도 먹고 교정 2년 했어요'}], previous: prevExt},
    {medications: [], allergies: [], conditions: [], familyHistory: [], pastMedications: [], supplements: ['유산균', '비타민D'], vaccinations: ['독감'], specialtyCards: {'치과·교정': ['임플란트 1개', '교정 치료 2년']}},
  );
  assert.equal(extSecond.body.done, true);
  assert.deepEqual(extSecond.body.pastMedications, ['갑상선 저하증 - 씬지로이드 (2년)'], 'previous 값 유지');
  assert.deepEqual(extSecond.body.supplements, ['유산균', '비타민D']);
  assert.deepEqual(extSecond.body.vaccinations, ['가다실9 접종', '독감']);
  assert.deepEqual(extSecond.body.specialtyCards, {
    '치과·교정': ['임플란트 1개', '교정 치료 2년'],
    '여성 건강': ['가다실 접종'],
  });
  assert.match(extSecond.captured[0].request.system_instruction.parts[0].text, /pastMedications/);

  // ── 요청 방어 ──
  const badMethod = await call({text: 'x'}, card0, {method: 'GET'});
  assert.equal(badMethod.status, 405);
  const noText = await call({}, card0);
  assert.equal(noText.status, 400);

  console.log('PASS: /api/health-card — 1차 유도 질문, 2차 병합(알레르기 태그·가족력·확장 필드), 없음/끝 스킵, 태그·과별 카드 정규화, 하위 호환');
})().catch(e => {console.error(e); process.exit(1);});
