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

const FULL_COLS = 'medications,allergies,conditions,family_history,past_medications,supplements,vaccinations,specialty_cards';
const LEGACY_COLS = 'medications,allergies,conditions,family_history';
const BASE_COLS = 'medications,allergies,conditions';

(async () => {
  // ── 1. 기기(게스트) 모드: 가족력·확장 필드 포함 전체를 localStorage에 저장/복원 ──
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
    pastMedications: ['갑상선 저하증 - 씬지로이드 (2년)'],
    supplements: ['유산균', '비타민D'],
    vaccinations: ['가다실9 접종', '독감'],
    specialtyCards: {'치과·교정': ['임플란트 개수', '사랑니 제거'], '여성 건강': ['가다실 접종']},
  };
  await mod.upsertHealthCard(deviceCard);
  const savedRaw = JSON.parse(localStorage.getItem(mod.LOCAL_HEALTH_CARD_KEY));
  assert.deepEqual(savedRaw.familyHistory, ['부 - 고혈압', '모 - 당뇨']);
  assert.deepEqual(savedRaw.allergies, ['새우', '[급성] 견과류']);
  assert.deepEqual(savedRaw.pastMedications, ['갑상선 저하증 - 씬지로이드 (2년)']);
  assert.deepEqual(savedRaw.supplements, ['유산균', '비타민D']);
  assert.deepEqual(savedRaw.vaccinations, ['가다실9 접종', '독감']);
  assert.deepEqual(savedRaw.specialtyCards, {'치과·교정': ['임플란트 개수', '사랑니 제거'], '여성 건강': ['가다실 접종']});
  assert.deepEqual(JSON.parse(localStorage.getItem(mod.FAMILY_HISTORY_BACKUP_KEY)), ['부 - 고혈압', '모 - 당뇨']);
  // 게스트 확장 백업 키(healstory.health_card.ext)
  const guestExt = JSON.parse(localStorage.getItem('healstory.health_card.ext'));
  assert.deepEqual(guestExt.supplements, ['유산균', '비타민D']);
  assert.deepEqual(guestExt.specialtyCards, {'치과·교정': ['임플란트 개수', '사랑니 제거'], '여성 건강': ['가다실 접종']});
  const loaded = await mod.fetchHealthCard();
  assert.deepEqual(loaded.familyHistory, ['부 - 고혈압', '모 - 당뇨']);
  assert.deepEqual(loaded.pastMedications, ['갑상선 저하증 - 씬지로이드 (2년)']);
  assert.deepEqual(loaded.vaccinations, ['가다실9 접종', '독감']);
  assert.equal(mod.isEmptyCard({medications: [], allergies: [], conditions: [], familyHistory: []}), true);
  assert.equal(mod.isEmptyCard({medications: [], allergies: [], conditions: [], familyHistory: ['부 - 고혈압']}), false);
  assert.equal(mod.isEmptyCard({medications: [], allergies: [], conditions: [], familyHistory: [], supplements: ['유산균']}), false);
  assert.equal(mod.isEmptyCard({medications: [], allergies: [], conditions: [], familyHistory: [], specialtyCards: {'치과·교정': ['사랑니 제거']}}), false);

  // ── 2. 로그인 모드: v2 컬럼 포함 조회 + 사용자별 기기 백업 병합 ──
  const userKey = mod.familyHistoryBackupKey('u1');
  const extKey = mod.extBackupKey('u1');
  assert.equal(extKey, 'healstory.health_card.ext.u1');
  global.localStorage = makeStorage({
    [userKey]: JSON.stringify(['모 - 당뇨']),
    [extKey]: JSON.stringify({
      pastMedications: ['피임약 (1년)'],
      supplements: ['오메가3'],
      vaccinations: ['독감'],
      specialtyCards: {'치과·교정': ['교정 치료 기간'], '여성 건강': ['피임약 장기복용 이력']},
    }),
  });
  {
    const supabase = makeSupabase({
      selects: [{
        data: {
          medications: ['약A'], allergies: ['[피부·성분] 나이아신아마이드'], conditions: [], family_history: ['부 - 고혈압'],
          past_medications: ['갑상선 저하증 - 씬지로이드 (2년)'], supplements: ['유산균'], vaccinations: ['가다실9 접종'],
          specialty_cards: {'치과·교정': ['임플란트 개수']},
        },
        error: null,
      }],
    });
    mod = compileTs('src/lib/healthCards.ts', {'./supabase': {supabase}, './healthCardFormat': formatMod});
    const card = await mod.fetchHealthCard();
    assert.equal(supabase.calls.selects.length, 1, 'v2 컬럼이 있으면 한 번에 조회');
    assert.equal(supabase.calls.selects[0].cols, FULL_COLS);
    assert.deepEqual(card.familyHistory, ['부 - 고혈압', '모 - 당뇨']);
    assert.deepEqual(card.allergies, ['[피부] 나이아신아마이드']);
    // 서버 값을 우선하고 기기 백업을 중복 없이 합친다.
    assert.deepEqual(card.pastMedications, ['갑상선 저하증 - 씬지로이드 (2년)', '피임약 (1년)']);
    assert.deepEqual(card.supplements, ['유산균', '오메가3']);
    assert.deepEqual(card.vaccinations, ['가다실9 접종', '독감']);
    assert.deepEqual(card.specialtyCards, {
      '치과·교정': ['임플란트 개수', '교정 치료 기간'],
      '여성 건강': ['피임약 장기복용 이력'],
    });
  }

  // ── 3. v2 컬럼만 아직 없을 때(PGRST204): family_history까지 포함한 기존 스키마로 fallback + 확장 필드는 기기 백업 ──
  global.localStorage = makeStorage({
    [userKey]: JSON.stringify(['부 - 고혈압']),
    [extKey]: JSON.stringify({pastMedications: [], supplements: ['유산균'], vaccinations: ['독감'], specialtyCards: {}}),
  });
  {
    const supabase = makeSupabase({
      selects: [
        {data: null, error: {code: 'PGRST204', message: "Could not find the 'specialty_cards' column of 'health_cards' in the schema cache"}},
        {data: {medications: ['약A'], allergies: ['복숭아'], conditions: ['부작용'], family_history: ['모 - 당뇨']}, error: null},
      ],
    });
    mod = compileTs('src/lib/healthCards.ts', {'./supabase': {supabase}, './healthCardFormat': formatMod});
    const card = await mod.fetchHealthCard();
    assert.equal(supabase.calls.selects.length, 2);
    assert.equal(supabase.calls.selects[0].cols, FULL_COLS);
    assert.equal(supabase.calls.selects[1].cols, LEGACY_COLS);
    assert.deepEqual(card.familyHistory, ['모 - 당뇨', '부 - 고혈압']);
    assert.deepEqual(card.medications, ['약A']);
    assert.deepEqual(card.supplements, ['유산균'], '확장 필드는 기기 백업에서 채운다');
    assert.deepEqual(card.vaccinations, ['독감']);
    assert.deepEqual(card.specialtyCards, {});
  }

  // ── 3b. family_history까지 아직 없을 때(42703): 기본 4컬럼으로 한 번 더 fallback ──
  global.localStorage = makeStorage({
    [userKey]: JSON.stringify(['부 - 고혈압']),
    [extKey]: JSON.stringify({pastMedications: [], supplements: ['비타민D'], vaccinations: [], specialtyCards: {'여성 건강': ['가다실 접종']}}),
  });
  {
    const supabase = makeSupabase({
      selects: [
        {data: null, error: {code: '42703', message: 'column health_cards.family_history does not exist'}},
        {data: null, error: {code: '42703', message: 'column health_cards.family_history does not exist'}},
        {data: {medications: ['약A'], allergies: ['복숭아'], conditions: ['부작용']}, error: null},
      ],
    });
    mod = compileTs('src/lib/healthCards.ts', {'./supabase': {supabase}, './healthCardFormat': formatMod});
    const card = await mod.fetchHealthCard();
    assert.equal(supabase.calls.selects.length, 3);
    assert.deepEqual(supabase.calls.selects.map(c => c.cols), [FULL_COLS, LEGACY_COLS, BASE_COLS]);
    assert.deepEqual(card.familyHistory, ['부 - 고혈압']);
    assert.deepEqual(card.medications, ['약A']);
    assert.deepEqual(card.conditions, ['부작용']);
    assert.deepEqual(card.supplements, ['비타민D']);
    assert.deepEqual(card.specialtyCards, {'여성 건강': ['가다실 접종']});
  }

  // ── 4. 저장 시 v2 컬럼만 없음(PGRST204): 확장 필드만 빼고 family_history 포함해 다시 저장 + 확장 필드는 localStorage 백업 ──
  global.localStorage = makeStorage({});
  {
    const supabase = makeSupabase({
      upserts: [
        {error: {code: 'PGRST204', message: "Could not find the 'past_medications' column of 'health_cards' in the schema cache"}},
        {error: null},
      ],
    });
    mod = compileTs('src/lib/healthCards.ts', {'./supabase': {supabase}, './healthCardFormat': formatMod});
    const card = {
      medications: ['약A'], allergies: ['새우'], conditions: [], familyHistory: ['부 - 고혈압'],
      pastMedications: ['씬지로이드 (2년)'], supplements: ['유산균'], vaccinations: ['독감'],
      specialtyCards: {'치과·교정': ['임플란트 개수']},
    };
    await mod.upsertHealthCard(card);
    assert.equal(supabase.calls.upserts.length, 2);
    assert.deepEqual(supabase.calls.upserts[0].payload.specialty_cards, {'치과·교정': ['임플란트 개수']});
    assert.equal(supabase.calls.upserts[0].payload.past_medications[0], '씬지로이드 (2년)');
    const retry = supabase.calls.upserts[1].payload;
    for (const k of ['past_medications', 'supplements', 'vaccinations', 'specialty_cards']) {
      assert.equal(k in retry, false, `${k} 컬럼은 재시도에서 뺀다`);
    }
    assert.deepEqual(retry.family_history, ['부 - 고혈압']);
    assert.deepEqual(retry.medications, ['약A']);
    assert.equal(supabase.calls.upserts[1].opts.onConflict, 'user_id');
    // 확장 필드 사용자별 백업 키
    const backup = JSON.parse(localStorage.getItem('healstory.health_card.ext.u1'));
    assert.deepEqual(backup.pastMedications, ['씬지로이드 (2년)']);
    assert.deepEqual(backup.supplements, ['유산균']);
    assert.deepEqual(backup.vaccinations, ['독감']);
    assert.deepEqual(backup.specialtyCards, {'치과·교정': ['임플란트 개수']});
    assert.deepEqual(JSON.parse(localStorage.getItem(mod.familyHistoryBackupKey('u1'))), ['부 - 고혈압']);
  }

  // ── 4b. family_history까지 없을 때: 기본 4컬럼으로 한 번 더 재시도 ──
  global.localStorage = makeStorage({});
  {
    const supabase = makeSupabase({
      upserts: [
        {error: {code: 'PGRST204', message: "Could not find the 'family_history' column of 'health_cards' in the schema cache"}},
        {error: {code: 'PGRST204', message: "Could not find the 'family_history' column of 'health_cards' in the schema cache"}},
        {error: null},
      ],
    });
    mod = compileTs('src/lib/healthCards.ts', {'./supabase': {supabase}, './healthCardFormat': formatMod});
    await mod.upsertHealthCard({medications: ['약A'], allergies: ['새우'], conditions: [], familyHistory: ['부 - 고혈압'], pastMedications: [], supplements: ['유산균'], vaccinations: [], specialtyCards: {}});
    assert.equal(supabase.calls.upserts.length, 3);
    assert.equal('family_history' in supabase.calls.upserts[1].payload, true, '2차는 family_history 포함 스키마');
    const base = supabase.calls.upserts[2].payload;
    assert.equal('family_history' in base, false);
    assert.equal('supplements' in base, false);
    assert.deepEqual(base.medications, ['약A']);
    assert.equal(supabase.calls.upserts[2].opts.onConflict, 'user_id');
  }

  // ── 5. 컬럼이 있을 때 저장: 한 번에 v2 컬럼 포함 성공 ──
  global.localStorage = makeStorage({});
  {
    const supabase = makeSupabase({upserts: [{error: null}]});
    mod = compileTs('src/lib/healthCards.ts', {'./supabase': {supabase}, './healthCardFormat': formatMod});
    await mod.upsertHealthCard({
      medications: [], allergies: [], conditions: [], familyHistory: ['모 - 당뇨'],
      pastMedications: ['씬지로이드 (2년)'], supplements: ['유산균'], vaccinations: ['가다실9 접종'],
      specialtyCards: {'여성 건강': ['가다실9 접종', ' 가다실9 접종 ']},
    });
    assert.equal(supabase.calls.upserts.length, 1);
    const payload = supabase.calls.upserts[0].payload;
    assert.deepEqual(payload.family_history, ['모 - 당뇨']);
    assert.deepEqual(payload.past_medications, ['씬지로이드 (2년)']);
    assert.deepEqual(payload.supplements, ['유산균']);
    assert.deepEqual(payload.vaccinations, ['가다실9 접종']);
    assert.deepEqual(payload.specialty_cards, {'여성 건강': ['가다실9 접종']});
    assert.deepEqual(JSON.parse(localStorage.getItem(mod.familyHistoryBackupKey('u1'))), ['모 - 당뇨']);
    const extBackup = JSON.parse(localStorage.getItem('healstory.health_card.ext.u1'));
    assert.deepEqual(extBackup.vaccinations, ['가다실9 접종']);
  }

  // ── 6. 스키마와 무관한 오류는 그대로 던진다 ──
  {
    const supabase = makeSupabase({selects: [{data: null, error: {code: '500', message: 'network down'}}]});
    mod = compileTs('src/lib/healthCards.ts', {'./supabase': {supabase}, './healthCardFormat': formatMod});
    await assert.rejects(() => mod.fetchHealthCard(), e => e.code === '500');
    const supabase2 = makeSupabase({upserts: [{error: {code: '23505', message: 'duplicate'}}]});
    mod = compileTs('src/lib/healthCards.ts', {'./supabase': {supabase: supabase2}, './healthCardFormat': formatMod});
    await assert.rejects(() => mod.upsertHealthCard({medications: [], allergies: [], conditions: [], familyHistory: [], pastMedications: [], supplements: [], vaccinations: [], specialtyCards: {}}), e => e.code === '23505');
  }

  console.log('PASS: healthCards — 기기 저장, v2 확장 컬럼 조회/병합, 42703/PGRST204 3단 fallback, 사용자별 localStorage 백업(ext)');
})().catch(e => {console.error(e); process.exit(1);});
