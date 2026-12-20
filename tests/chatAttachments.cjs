// src/lib/chatAttachments.ts — 사진·PDF 첨부 준비(용량 제한·MIME·기본 문구·최대 3개) 단위 테스트
const assert = require('node:assert/strict');
const fs = require('node:fs');
const babel = require('@babel/core');
const Module = require('node:module');
const path = require('node:path');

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

const M = loadTs('src/lib/chatAttachments.ts');

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const PNG_B64 = PNG_BYTES.toString('base64');
const PDF_SMALL = Buffer.from('%PDF-1.4 small');
const pdfBytes = Buffer.alloc(2_400_000, 0x41); // base64 약 3.2MB > 3MB 제한

function fileOf(bytes, name, type) {
  return new File([bytes], name, {type});
}

(async () => {
  // ── 0) 상수·기본 문구 ──
  assert.equal(M.ATTACHMENT_DEFAULT_PROMPT, '첨부한 사진·문서 내용을 읽고 건강 기록으로 정리해 주세요.');
  assert.equal(M.ATTACHMENT_SKIPPED_TOO_LARGE, '파일이 커서 첨부만 되고 AI 자동 읽기는 건너뛰었어요');
  assert.equal(M.MAX_CHAT_ATTACHMENTS, 3);
  assert.equal(M.MAX_PDF_BASE64_LENGTH, Math.floor(3 * 1024 * 1024));
  assert.equal(M.ATTACHMENT_SKIPPED_TOO_LARGE.includes('첨부만 되고 AI 자동 읽기는 건너뛰었어요'), true);
  assert.deepEqual([...M.AI_ATTACHMENT_MIME_TYPES].sort(), [
    'application/pdf', 'image/heic', 'image/heif', 'image/jpeg', 'image/png', 'image/webp',
  ]);

  // ── 1) MIME·파일명·data URL 파싱 ──
  assert.equal(M.normalizeAttachmentMime('image/jpg'), 'image/jpeg');
  assert.equal(M.normalizeAttachmentMime('IMAGE/PNG; charset=x'), 'image/png');
  assert.equal(M.inferAttachmentMime('receipt.pdf'), 'application/pdf');
  assert.equal(M.inferAttachmentMime('photo.JPEG'), 'image/jpeg');
  assert.equal(M.inferAttachmentMime('screenshot.heic'), 'image/heic');
  assert.equal(M.inferAttachmentMime('unknown.bin'), '');
  assert.equal(M.isPdfPhoto({name: 'a.pdf', url: 'blob:x'}), true);
  assert.equal(M.isPdfPhoto({name: 'a.jpg', url: 'data:application/pdf;base64,AAA'}), true);
  assert.equal(M.isPdfPhoto({name: 'a.jpg', url: 'data:image/jpeg;base64,AAA'}), false);
  assert.deepEqual(M.parseDataUrl(`data:image/png;base64,${PNG_B64}`), {mimeType: 'image/png', data: PNG_B64});
  assert.equal(M.parseDataUrl('not-a-data-url'), null);
  assert.equal(M.parseDataUrl('data:text/plain,hello'), null, 'base64 data URL만 허용');
  const blob = M.dataUrlToBlob(`data:image/png;base64,${PNG_B64}`);
  assert.equal(blob.type, 'image/png');
  assert.equal(Buffer.from(await blob.arrayBuffer()).toString('base64'), PNG_B64);
  assert.equal(M.estimateBase64Length(3), 4);
  assert.equal(M.estimateBase64Length(2_400_000), Math.ceil(2_400_000 / 3) * 4);

  // ── 2) 이미지 파일(getSource) → 원본 MIME·base64로 첨부 (Node에는 canvas가 없어 원본 유지) ──
  const imgFile = fileOf(PNG_BYTES, 'receipt.png', 'image/png');
  const p1 = {name: 'receipt.png', url: 'https://signed.example/receipt.png'};
  let res = await M.prepareAiAttachments([p1], (p) => (p === p1 ? imgFile : null));
  assert.equal(res.attachments.length, 1);
  assert.equal(res.attachments[0].mimeType, 'image/png');
  assert.equal(res.attachments[0].data, PNG_B64);
  assert.equal(res.skipped, 0);
  assert.deepEqual(res.notices, []);

  // ── 3) 게스트 data URL 사진 → getSource 없이도 data URL에서 base64 추출 ──
  const guestPhoto = {name: 'guest.png', url: `data:image/png;base64,${PNG_B64}`};
  res = await M.prepareAiAttachments([guestPhoto]);
  assert.equal(res.attachments.length, 1);
  assert.deepEqual(res.attachments[0], {mimeType: 'image/png', data: PNG_B64});

  // ── 4) 작은 PDF는 application/pdf 그대로 첨부 ──
  const pdfPhoto = {name: 'result.pdf', url: 'https://signed.example/result.pdf'};
  res = await M.prepareAiAttachments([pdfPhoto], () => fileOf(PDF_SMALL, 'result.pdf', 'application/pdf'));
  assert.equal(res.attachments.length, 1);
  assert.equal(res.attachments[0].mimeType, 'application/pdf');
  assert.equal(res.attachments[0].data, PDF_SMALL.toString('base64'));

  // ── 5) 3MB(base64) 초과 PDF는 첨부만 하고 AI 읽기에서 건너뜀 + 안내 문구 ──
  res = await M.prepareAiAttachments([pdfPhoto], () => fileOf(pdfBytes, 'result.pdf', 'application/pdf'));
  assert.equal(res.attachments.length, 0);
  assert.equal(res.skipped, 1);
  assert.deepEqual(res.notices, [M.ATTACHMENT_SKIPPED_TOO_LARGE]);

  // ── 6) 최대 3개 — 4번째부터는 건너뛰고 안내 ──
  const photos4 = Array.from({length: 4}, (_, i) => ({name: `p${i}.png`, url: `data:image/png;base64,${PNG_B64}`}));
  res = await M.prepareAiAttachments(photos4);
  assert.equal(res.attachments.length, 3);
  assert.equal(res.skipped, 1);
  assert.ok(res.notices.includes(M.ATTACHMENT_SKIPPED_LIMIT));

  // ── 7) 읽지 못한 파일은 건너뛰고 안내 ──
  res = await M.prepareAiAttachments([{name: 'x.png', url: 'data:image/png;base64,@@@'}]);
  assert.equal(res.attachments.length, 0);
  assert.equal(res.skipped, 1);
  assert.deepEqual(res.notices, [M.ATTACHMENT_SKIPPED_READ_ERROR]);

  // ── 8) 허용하지 않는 MIME 파일은 AI 첨부에서 제외 ──
  res = await M.prepareAiAttachments([{name: 'x.png', url: 'blob:x'}], () => fileOf(PNG_BYTES, 'x.gif', 'image/gif'));
  assert.equal(res.attachments.length, 0);
  assert.equal(res.skipped, 1);
  assert.deepEqual(res.notices, [M.ATTACHMENT_SKIPPED_READ_ERROR]);

  // ── 9) 총 base64 예산(4MB) 초과 시 뒤 첨부는 건너뛰고 안내 ──
  const bigImg = Buffer.alloc(3_200_000, 0x42); // base64 약 4.27MB > 4MB 예산
  res = await M.prepareAiAttachments(
    [
      {name: 'a.png', url: 'blob:a'},
      {name: 'b.png', url: 'blob:b'},
    ],
    (p) => fileOf(p.name === 'a.png' ? PNG_BYTES : bigImg, p.name, 'image/png'),
  );
  assert.equal(res.attachments.length, 1, '예산을 넘는 두 번째 첨부는 건너뜀');
  assert.deepEqual(res.notices, [M.ATTACHMENT_SKIPPED_TOO_LARGE]);

  console.log('PASS: chatAttachments — 사진·PDF 첨부 준비(MIME·data URL·PDF 3MB 제한·최대 3개·총 용량 예산·안내 문구)');
})().catch(e => {console.error(e); process.exit(1);});
