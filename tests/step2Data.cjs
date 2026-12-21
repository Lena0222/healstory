// STEP 2 데이터 로직 — 카테고리 정규화(6종→4종), RFC 4180 CSV, PWA 정적 파일
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const Module = require('node:module');

const root = process.cwd();

function loadTs(rel) {
  const filename = path.join(root, rel);
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const source = fs.readFileSync(filename, 'utf8');
  const code = filename.endsWith('.ts')
    ? babel.transformSync(source, {
      filename, babelrc: false, configFile: false,
      plugins: [
        ['@babel/plugin-transform-typescript', {isTSX: true, allowDeclareFields: true}],
        ['@babel/plugin-transform-react-jsx', {runtime: 'automatic'}],
        '@babel/plugin-transform-modules-commonjs',
      ],
    }).code
    : source;
  mod._compile(code, filename);
  return mod.exports;
}

(async () => {
  // ── 1) 카테고리 매핑 (AI 6종 → 앱 4종) ──
  const cat = loadTs('src/lib/categories.ts');
  assert.deepEqual(cat.DEFAULT_CATEGORY_NAMES, ['일상·증상', '여성 건강', '치과·교정', '검사·치료']);
  assert.equal(cat.normalizeCategory('갑상선·내분비'), '검사·치료', '갑상선·내분비 → 검사·치료');
  assert.equal(cat.normalizeCategory('피부·기타'), '일상·증상', '피부·기타 → 일상·증상');
  assert.equal(cat.normalizeCategory('여성 건강'), '여성 건강', '기본 4종 유지');
  assert.equal(cat.normalizeCategory('치과·교정'), '치과·교정');
  // 사용자가 직접 추가한 카테고리 이름은 그대로 유지
  assert.equal(cat.normalizeCategory('이비인후과', ['일상·증상', '이비인후과']), '이비인후과');
  // 사용자가 만든 '피부·기타'가 목록에 있으면 매핑하지 않고 유지
  assert.equal(cat.normalizeCategory('피부·기타', ['일상·증상', '피부·기타']), '피부·기타');
  // 목록에 없는 낯선 값은 기본값으로
  assert.equal(cat.normalizeCategory('알 수 없음', ['일상·증상', '검사·치료']), '일상·증상');
  assert.equal(cat.normalizeCategory('', ['여성 건강']), '여성 건강', '빈 값은 목록 첫 항목');
  assert.deepEqual(cat.categoryOptions('사용자 카테고리', ['일상·증상']), ['일상·증상', '사용자 카테고리'], '수정 선택지에 현재 값 포함');

  // 서버(/api/chat)도 같은 4종으로 프롬프트·응답을 맞춘다
  const chatApi = await import('file://' + path.join(root, 'api/chat.js'));
  assert.deepEqual(chatApi.APP_CATEGORIES, ['일상·증상', '여성 건강', '치과·교정', '검사·치료']);
  assert.equal(chatApi.normalizeChatCategory('갑상선·내분비'), '검사·치료');
  assert.equal(chatApi.normalizeChatCategory('피부·기타'), '일상·증상');
  assert.equal(chatApi.normalizeChatCategory('치과·교정'), '치과·교정');
  assert.equal(chatApi.normalizeChatCategory(''), '일상·증상');
  const chatSrc = fs.readFileSync(path.join(root, 'api/chat.js'), 'utf8');
  assert.doesNotMatch(chatSrc, /"일상·증상" \| "여성 건강" \| "치과·교정" \| "검사·치료" \| "갑상선·내분비" \| "피부·기타"/, '프롬프트에 6종 목록 제거');
  assert.match(chatSrc, /반드시 아래 4개 중 하나/, 'SYSTEM 프롬프트 4종 안내');
  assert.match(chatSrc, /obj\.category = normalizeChatCategory\(obj\.category\)/, '응답 방어로 카테고리 정규화');

  // ── 2) CSV RFC 4180 + UTF-8 BOM ──
  const csv = loadTs('src/lib/csv.ts');
  const records = [
    {
      id: 'r1', date: '2026-12-01', dateNote: '', category: '일상·증상',
      title: '제목 "따옴표", 쉼표', hospital: '서울,내과',
      body: '첫 줄\n둘째 줄, 쉼표 "인용"\r\n셋째 줄', original: '원문', cost: '15000', planned: false, photos: [],
    },
    {
      id: 'r2', date: '', dateNote: '날짜 미확인', category: '검사·치료',
      title: '피검사', hospital: '', body: '줄1\n줄2', original: '', cost: '', planned: true, photos: [],
    },
  ];
  const text = csv.toCsv(records);
  assert.equal(text.charCodeAt(0), 0xFEFF, 'UTF-8 BOM으로 시작');
  assert.ok(text.includes('\r\n'), '행 구분 CRLF');
  assert.ok(text.includes('"제목 ""따옴표"", 쉼표"'), '큰따옴표는 ""로 이스케이프');
  assert.ok(text.includes('"첫 줄\n둘째 줄, 쉼표 ""인용""\r\n셋째 줄"'), '줄바꿈·쉼표·따옴표가 든 본문은 한 셀로 감쌈');
  const back = csv.parseCsv(text);
  assert.equal(back.length, 3, '헤더 + 2건');
  assert.deepEqual(back[0], ['date', 'category', 'title', 'hospital', 'body', 'cost', 'planned']);
  assert.equal(back[1].length, 7, '열이 밀리지 않음');
  assert.equal(back[1][2], records[0].title);
  assert.equal(back[1][3], records[0].hospital);
  assert.equal(back[1][4], records[0].body, '다중 줄 본문 라운드트립');
  assert.equal(back[2][4], '줄1\n줄2');
  assert.equal(back[2][6], 'true');
  // BOM 없는 파일도 읽는다
  assert.deepEqual(csv.parseCsv('a,b\r\n1,"x\ny"\r\n'), [['a', 'b'], ['1', 'x\ny']]);

  // App이 새 CSV 함수를 쓰는지(줄 단위 split 파서 제거) 확인
  const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /const csv=toCsv\(records\)/, '내보내기는 toCsv 사용');
  assert.match(appSrc, /const rows=parseCsv\(text\)/, '가져오기는 parseCsv 사용');
  assert.doesNotMatch(appSrc, /text\.split\(\/\\r\?\\n\/\)/, '줄 단위 CSV 파서 제거');

  // ── 3) PWA manifest · 아이콘 ──
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.name, '힐스토리');
  assert.equal(manifest.short_name, '힐스토리');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.ok(manifest.theme_color && manifest.background_color, '테마·배경색');
  const iconSizes = (manifest.icons || []).map(i => i.sizes);
  assert.ok(iconSizes.includes('192x192'), '192 아이콘');
  assert.ok(iconSizes.includes('512x512'), '512 아이콘');
  assert.ok((manifest.icons || []).some(i => i.purpose === 'maskable'), 'maskable 아이콘');
  function pngSize(file) {
    const b = fs.readFileSync(file);
    assert.equal(b.slice(1, 4).toString(), 'PNG', path.basename(file) + ' PNG');
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  }
  assert.deepEqual(pngSize(path.join(root, 'src/assets/icons/icon-192.png')), [192, 192]);
  assert.deepEqual(pngSize(path.join(root, 'src/assets/icons/icon-512.png')), [512, 512]);
  assert.deepEqual(pngSize(path.join(root, 'src/assets/icons/icon-maskable-512.png')), [512, 512]);
  assert.deepEqual(pngSize(path.join(root, 'src/assets/icons/apple-touch-icon.png')), [180, 180]);
  // manifest의 아이콘 경로가 실제 빌드 산출물 경로와 일치
  for (const icon of manifest.icons || []) {
    assert.ok(icon.src.startsWith('/assets/icons/'), '아이콘은 /assets/icons/ 아래');
    assert.ok(fs.existsSync(path.join(root, 'src', icon.src)), '아이콘 원본 존재 ' + icon.src);
  }
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(indexHtml, /<link rel="manifest" href="\/manifest\.webmanifest">/);
  assert.match(indexHtml, /<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(indexHtml, /<meta name="apple-mobile-web-app-status-bar-style" content="default">/);
  assert.match(indexHtml, /<meta name="apple-mobile-web-app-title" content="힐스토리">/);
  assert.match(indexHtml, /<link rel="apple-touch-icon" sizes="180x180" href="\/assets\/icons\/apple-touch-icon\.png">/);
  const buildSrc = fs.readFileSync(path.join(root, 'build.cjs'), 'utf8');
  assert.match(buildSrc, /manifest\.webmanifest/, 'build.cjs가 manifest를 dist로 복사');
  if (fs.existsSync(path.join(root, 'dist/manifest.webmanifest'))) {
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'dist/manifest.webmanifest'), 'utf8')), manifest, 'dist manifest 최신');
    for (const rel of ['dist/assets/icons/icon-192.png', 'dist/assets/icons/icon-512.png', 'dist/assets/icons/apple-touch-icon.png']) {
      assert.ok(fs.existsSync(path.join(root, rel)), rel + ' 빌드 산출물');
    }
  }

  console.log('PASS: step2Data — 카테고리 6종→4종 매핑(클라이언트·API), RFC 4180 CSV(BOM·따옴표·쉼표·다중 줄 라운드트립), PWA manifest·아이콘 192/512/180·index.html 메타·build 복사');
})().catch(e => {console.error(e); process.exit(1);});
