const assert = require('node:assert/strict');
const fs = require('node:fs');
const babel = require('@babel/core');
const Module = require('node:module');

function compileTs(file, mocks = {}) {
  const out = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    filename: file,
    babelrc: false,
    configFile: false,
    plugins: ['@babel/plugin-transform-typescript', '@babel/plugin-transform-modules-commonjs'],
  });
  const mod = new Module(file);
  mod.require = (name) => (name in mocks ? mocks[name] : require(name));
  mod._compile(out.code, file);
  return mod.exports;
}

const formatMod = compileTs('src/lib/healthCardFormat.ts');

// localStorage 스텁
function makeStorage(initial = {}) {
  const store = {...initial};
  return {
    store,
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => {store[k] = String(v);},
    removeItem: k => {delete store[k];},
  };
}

// supabase 체인 스텁 — select/upsert 호출 순서대로 응답을 돌려준다.
function makeSupabase({user = {id: 'u1'}, selects = [], upserts = []} = {}) {
  const calls = {selects: [], upserts: []};
  let si = 0;
  let ui = 0;
  return {
    calls,
    auth: {getUser: async () => ({data: {user}})},
    from(table) {
      return {
        select(cols) {
          calls.selects.push({table, cols});
          const response = selects[si++] || {data: null, error: null};
          const chain = {
            eq() {return chain;},
            maybeSingle: async () => response,
          };
          return chain;
        },
        upsert(payload, opts) {
          calls.upserts.push({table, payload, opts});
          return Promise.resolve(upserts[ui++] || {error: null});
        },
      };
    },
  };
}

(async () => {
  // ── 1. 기기(게스트) 모드: 가족력 포함 전체를 localStorage에 저장/복원 ──
  global.localStorage = makeStorage({storage_mode: 'device'});
  let mod = compileTs('src/lib/healthCards.ts', {
    './supabase': {supabase: makeSupabase()},
    './healthCardFormat': formatMod,
  });
  const deviceCard = {
    medications: ['고혈압약'],
    allergies: ['새우', '[급성] 견과류'],
    conditions: ['갑상선 저하증'],
    familyHistory: ['부 - 고혈압', '모 - 당뇨'],
  };
  await mod.upsertHealthCard(deviceCard);
  const savedRaw = JSON.parse(localStorage.getItem(mod.LOCAL_HEALTH_CARD_KEY));
  assert.deepEqual(savedRaw.familyHistory, ['부 - 고혈압', '모 - 당뇨']);
  assert.deepEqual(savedRaw.allergies, ['새우', '[급성] 견과류']);
  assert.deepEqual(JSON.parse(localStorage.getItem(mod.FAMILY_HISTORY_BACKUP_KEY)), ['부 - 고혈압', '모 - 당뇨']);
  const loaded = await mod.fetchHealthCard();
  assert.deepEqual(loaded.familyHistory, ['부 - 고혈압', '모 - 당뇨']);
  assert.equal(mod.isEmptyCard({medications: [], allergies: [], conditions: [], familyHistory: []}), true);
  assert.equal(mod.isEmptyCard({medications: [], allergies: [], conditions: [], familyHistory: ['부 - 고혈압']}), false);

  // ── 2. 로그인 모드: family_history 컬럼이 있을 때 조회 + 기기 백업 병합 ──
  const userKey = mod.familyHistoryBackupKey('u1');
  global.localStorage = makeStorage({
    [userKey]: JSON.stringify(['모 - 당뇨']),
  });
  {
    const supabase = makeSupabase({
      selects: [{data: {medications: ['약A'], allergies: ['[피부·성분] 나이아신아마이드'], conditions: [], family_history: ['부 - 고혈압']}, error: null}],
    });
    mod = compileTs('src/lib/healthCards.ts', {'./supabase': {supabase}, './healthCardFormat': formatMod});
    const card = await mod.fetchHealthCard();
    assert.equal(supabase.calls.selects.length, 1);
    assert.equal(supabase.calls.selects[0].cols, 'medications,allergies,conditions,family_history');
    assert.deepEqual(card.familyHistory, ['부 - 고혈압', '모 - 당뇨']);
    assert.deepEqual(card.allergies, ['[피부] 나이아신아마이드']);
  }

  // ── 3. family_history 컬럼이 아직 없을 때(42703): 기존 컬럼으로 fallback + 가족력은 기기 백업 ──
  global.localStorage = makeStorage({
    [userKey]: JSON.stringify(['부 - 고혈압']),
  });
  {
    const supabase = makeSupabase({
      selects: [
        {data: null, error: {code: '42703', message: 'column health_cards.family_history does not exist'}},
        {data: {medications: ['약A'], allergies: ['복숭아'], conditions: ['부작용'], family_history: ['무시']}, error: null},
      ],
    });
    mod = compileTs('src/lib/healthCards.ts', {'./supabase': {supabase}, './healthCardFormat': formatMod});
    const card = await mod.fetchHealthCard();
    assert.equal(supabase.calls.selects.length, 2);
    assert.equal(supabase.calls.selects[0].cols, 'medications,allergies,conditions,family_history');
    assert.equal(supabase.calls.selects[1].cols, 'medications,allergies,conditions');
    assert.deepEqual(card.familyHistory, ['부 - 고혈압']);
    assert.deepEqual(card.medications, ['약A']);
    assert.deepEqual(card.conditions, ['부작용']);
  }

  // ── 4. 저장 시 family_history 컬럼 없음(PGRST204): 기존 컬럼만 다시 저장 + 가족력은 localStorage 백업 ──
  global.localStorage = makeStorage({});
  {
    const supabase = makeSupabase({
      upserts: [
        {error: {code: 'PGRST204', message: "Could not find the 'family_history' column of 'health_cards' in the schema cache"}},
        {error: null},
      ],
    });
    mod = compileTs('src/lib/healthCards.ts', {'./supabase': {supabase}, './healthCardFormat': formatMod});
    const card = {medications: ['약A'], allergies: ['새우'], conditions: [], familyHistory: ['부 - 고혈압']};
    await mod.upsertHealthCard(card);
    assert.equal(supabase.calls.upserts.length, 2);
    assert.deepEqual(supabase.calls.upserts[0].payload.family_history, ['부 - 고혈압']);
    assert.equal('family_history' in supabase.calls.upserts[1].payload, false);
    assert.deepEqual(supabase.calls.upserts[1].payload.medications, ['약A']);
    assert.equal(supabase.calls.upserts[1].opts.onConflict, 'user_id');
    assert.deepEqual(JSON.parse(localStorage.getItem(mod.familyHistoryBackupKey('u1'))), ['부 - 고혈압']);
  }

  // ── 5. 컬럼이 있을 때 저장: 한 번에 family_history 포함 성공 ──
  global.localStorage = makeStorage({});
  {
    const supabase = makeSupabase({upserts: [{error: null}]});
    mod = compileTs('src/lib/healthCards.ts', {'./supabase': {supabase}, './healthCardFormat': formatMod});
    await mod.upsertHealthCard({medications: [], allergies: [], conditions: [], familyHistory: ['모 - 당뇨']});
    assert.equal(supabase.calls.upserts.length, 1);
    assert.deepEqual(supabase.calls.upserts[0].payload.family_history, ['모 - 당뇨']);
    assert.deepEqual(JSON.parse(localStorage.getItem(mod.familyHistoryBackupKey('u1'))), ['모 - 당뇨']);
  }

  // ── 6. 스키마와 무관한 오류는 그대로 던진다 ──
  {
    const supabase = makeSupabase({selects: [{data: null, error: {code: '500', message: 'network down'}}]});
    mod = compileTs('src/lib/healthCards.ts', {'./supabase': {supabase}, './healthCardFormat': formatMod});
    await assert.rejects(() => mod.fetchHealthCard(), e => e.code === '500');
    const supabase2 = makeSupabase({upserts: [{error: {code: '23505', message: 'duplicate'}}]});
    mod = compileTs('src/lib/healthCards.ts', {'./supabase': {supabase: supabase2}, './healthCardFormat': formatMod});
    await assert.rejects(() => mod.upsertHealthCard({medications: [], allergies: [], conditions: [], familyHistory: []}), e => e.code === '23505');
  }

  console.log('PASS: healthCards — 기기 저장, family_history 조회/병합, 42703/PGRST204 fallback, localStorage 백업');
})().catch(e => {console.error(e); process.exit(1);});
