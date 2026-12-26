// P0-6 + P0-1 약관·정책 문서 검증 — 공백 채움, 운영자 정보, AI 국외이전 사실 고지
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');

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

const M = loadTs('src/lib/policies.ts');
const docs = M.POLICY_DOCS;
const allText = Object.values(docs).map(d => [d.title, ...d.sections.map(s => `${s.heading}\n${s.body}`)].join('\n')).join('\n\n');

// 1) 모든 빈칸([          ])이 채워졌는지 — 문서 전체에서 공백 플레이스홀더 금지
assert.doesNotMatch(allText, /\[\s{2,}\]/, '약관·정책에 빈 [          ] 플레이스홀더가 남아 있으면 안 된다');

// 2) 운영자 정보
assert.equal(M.POLICY_OPERATOR, '김지현');
assert.equal(M.POLICY_EMAIL, 'jgim53722@gmail.com');
assert.equal(M.POLICY_EFFECTIVE_DATE, '2026년 12월 20일');
const privacy = docs.privacy.sections.map(s => s.body).join('\n');
const terms = docs.terms.sections.map(s => s.body).join('\n');
assert.match(privacy, /운영자\(성명\/상호\):\s*김지현/);
assert.match(privacy, /문의 이메일:\s*jgim53722@gmail\.com/);
assert.match(privacy, /시행일:\s*2026년 12월 20일/);
assert.match(privacy, /담당자:\s*김지현/);
assert.match(terms, /김지현\(이하 "운영자"\)/);
assert.match(terms, /시행일:\s*2026년 12월 20일/);
assert.match(terms, /문의 이메일:\s*jgim53722@gmail\.com/);

// 3) 개인정보처리방침 — 실제 사업자 Google LLC (미국) Gemini API + 유료 API(모델 학습 미활용) + 불필요한 개인식별정보 자제
assert.match(privacy, /Google LLC \(미국\).*Gemini API/);
assert.match(privacy, /음성 입력.*Google LLC \(미국\) Gemini API/s);
assert.match(privacy, /유료 Gemini API를 이용하며/);
assert.match(privacy, /모델 학습 및 품질 개선에 활용되지 않습니다/);
assert.match(privacy, /불필요한 개인식별정보는 AI 입력창에 직접 입력하지 마/);
assert.match(privacy, /직접 입력.*건강 기록을 남길 수 있/);
assert.doesNotMatch(privacy, /무료 체험|무료 티어|무료 테스트/);

// 4) ai_transfer — AI 기록 정리·음성 인식 모두 Google LLC (미국) Gemini API 명시, 유료 API(학습 미활용) 고지, 거짓 "학습 미이용" 문구 제거
const ai = docs.ai_transfer.sections.map(s => s.body).join('\n');
assert.match(ai, /AI 기록 정리.*Google LLC \(미국\).*Gemini API/);
assert.match(ai, /음성 입력.*Google LLC \(미국\).*Gemini API/s);
assert.doesNotMatch(ai, /해외 음성 인식 API 사업자/);
assert.doesNotMatch(ai, /모델 학습에 이용하지 않는 설정/);
assert.match(ai, /유료 Gemini API를 이용하며/);
assert.match(ai, /모델 학습 및 품질 개선에 활용되지 않습니다/);
assert.match(ai, /불필요한 개인식별정보는 (AI 입력창에 |직접 )?직접 입력하지 마/);
assert.match(ai, /동의하지 않아도 서비스는 이용할 수 있으며/);
assert.match(ai, /직접 입력만으로 건강 기록을 남길 수 있/);
assert.doesNotMatch(ai, /무료 체험|무료 티어|무료 테스트|스토어 정식 출시 시에는/);
// 4-1) 첨부 사진·PDF 분석도 국외 이전 항목에 포함
assert.match(privacy, /첨부한 사진·PDF 파일\(약봉투·처방전·진료비 영수증·검사 결과지 등\)/);
assert.match(ai, /사진·PDF 첨부 분석: 채팅에 첨부한 사진·PDF 파일/);
assert.match(docs.sensitive.sections.map(s => s.body).join('\n'), /채팅에 입력한 건강 기록 텍스트, 첨부한 사진·PDF 파일/);

// 5) 문서 종류 5종 유지
assert.deepEqual(Object.keys(docs).sort(), ['ai_transfer', 'license', 'privacy', 'sensitive', 'terms']);

console.log('PASS: policies — 약관 공백 채움(김지현·jgim53722@gmail.com·시행일 2026-12-20), Google LLC (미국) Gemini API 명시, 유료 API 모델 학습 미활용 및 불필요한 개인식별정보 자제 고지');
