const assert = require('node:assert/strict');
const fs = require('node:fs');
const babel = require('@babel/core');
const Module = require('node:module');

function loadTs(file) {
  const out = babel.transformSync(fs.readFileSync(file, 'utf8'), {
    filename: file,
    babelrc: false,
    configFile: false,
    plugins: ['@babel/plugin-transform-typescript', '@babel/plugin-transform-modules-commonjs'],
  });
  const mod = new Module(file);
  mod._compile(out.code, file);
  return mod.exports;
}

const {
  ALLERGY_TYPES, formatAllergyEntry, parseAllergyEntry, normalizeAllergyTag,
  normalizeAllergyList, isMissingFamilyHistoryColumnError,
} = loadTs('src/lib/healthCardFormat.ts');

// 유형 칩
assert.deepEqual(ALLERGY_TYPES.map(t => t.label), ['급성', '지연성', '피부·성분', '약물·음식']);

// 유형별 저장 표기
assert.equal(formatAllergyEntry('새우', '급성'), '[급성] 새우');
assert.equal(formatAllergyEntry('유제품', '지연성'), '[지연성] 유제품');
assert.equal(formatAllergyEntry('나이아신아마이드', '피부'), '[피부] 나이아신아마이드');
assert.equal(formatAllergyEntry('진통제', '약물·음식'), '[약물·음식] 진통제');
// 미선택 시 일반(태그 없음)
assert.equal(formatAllergyEntry('복숭아', ''), '복숭아');
assert.equal(formatAllergyEntry('복숭아', null), '복숭아');
// 기존 태그가 있으면 새 유형으로 교체
assert.equal(formatAllergyEntry('[급성] 새우', '지연성'), '[지연성] 새우');
// 표기 정규화: 피부·성분 → 피부
assert.deepEqual(parseAllergyEntry('[피부·성분] 나이아신아마이드'), {tag: '피부', name: '나이아신아마이드'});
assert.deepEqual(parseAllergyEntry('새우'), {tag: null, name: '새우'});
assert.equal(normalizeAllergyTag('약물'), '약물·음식');
assert.equal(normalizeAllergyTag('화장품'), '피부');

// 목록 정규화: 공백·중복 제거와 태그 통일
assert.deepEqual(
  normalizeAllergyList([' [피부·성분] 나이아신아마이드 ', '[급성]  새우', '[급성] 새우', '', null, 3]),
  ['[피부] 나이아신아마이드', '[급성] 새우'],
);

// Supabase 스키마 오류 판별
assert.equal(isMissingFamilyHistoryColumnError({code: '42703', message: 'column health_cards.family_history does not exist'}), true);
assert.equal(isMissingFamilyHistoryColumnError({code: 'PGRST204', message: "Could not find the 'family_history' column of 'health_cards' in the schema cache"}), true);
assert.equal(isMissingFamilyHistoryColumnError({message: "Could not find the 'family_history' column of 'health_cards' in the schema cache"}), true);
assert.equal(isMissingFamilyHistoryColumnError({code: '23505', message: 'duplicate key value'}), false);
assert.equal(isMissingFamilyHistoryColumnError(null), false);

console.log('PASS: healthCardFormat — 유형 칩, [급성]/[지연성]/[피부] 표기, 목록 정규화, 컬럼 오류 판별');
