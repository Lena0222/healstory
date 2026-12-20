// 채팅에 첨부한 사진·PDF를 Gemini inline_data 첨부로 바꾸는 도우미.
// - 서버(/api/chat)는 attachments: [{ mimeType, data }] (순수 base64, "data:" 접두사 없음)를 받는다.
// - 이미지는 캔버스로 긴 변 최대 1280px·JPEG quality 0.82로 줄여 전송 안정성과 속도를 확보한다.
//   (캔버스를 쓸 수 없는 환경이거나 디코딩에 실패하면 원본 그대로 보낸다.)
// - PDF는 base64 기준 개당 3MB 이하만 AI가 읽는다. 넘으면 "첨부만 되고 자동 읽기는 건너뛴다" 안내를 남긴다.
// - 한 번에 최대 3개까지 AI에게 보낸다. 나머지는 기록에 첨부만 된다.

export type AiAttachment = {mimeType: string; data: string};
export type ChatPhotoLike = {name: string; url: string; path?: string};

export const AI_ATTACHMENT_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];
export const MAX_CHAT_ATTACHMENTS = 3;
export const MAX_PDF_BASE64_LENGTH = Math.floor(3 * 1024 * 1024); // 3,145,728자
export const MAX_ATTACHMENT_TOTAL_BASE64_LENGTH = Math.floor(4.5 * 1024 * 1024); // 서버 방어값
// Vercel 요청 본문 한도(4.5MB) 안에 messages·context까지 들어가도록 프론트에서는 조금 여유를 둔다.
export const FRONTEND_TOTAL_BASE64_BUDGET = Math.floor(4 * 1024 * 1024);
export const IMAGE_MAX_EDGE = 1280;
export const IMAGE_JPEG_QUALITY = 0.82;
export const ATTACHMENT_DEFAULT_PROMPT = '첨부한 사진·문서 내용을 읽고 건강 기록으로 정리해 주세요.';
export const ATTACHMENT_SKIPPED_TOO_LARGE = '파일이 커서 첨부만 되고 AI 자동 읽기는 건너뛰었어요';
export const ATTACHMENT_SKIPPED_LIMIT = '사진·PDF는 한 번에 최대 3개까지 AI가 읽을 수 있어요. 나머지는 첨부만 할게요.';
export const ATTACHMENT_SKIPPED_READ_ERROR = '첨부 파일을 읽지 못해 AI 자동 읽기에서 건너뛰었어요.';

export function normalizeAttachmentMime(mime: string): string {
  const m = String(mime || '').split(';')[0].trim().toLowerCase();
  if (m === 'image/jpg') return 'image/jpeg';
  if (m === 'image/pjpeg') return 'image/jpeg';
  return m;
}

export function inferAttachmentMime(name: string): string {
  const n = String(name || '').toLowerCase();
  if (/\.pdf$/.test(n)) return 'application/pdf';
  if (/\.jpe?g$/.test(n)) return 'image/jpeg';
  if (/\.png$/.test(n)) return 'image/png';
  if (/\.webp$/.test(n)) return 'image/webp';
  if (/\.heic$/.test(n)) return 'image/heic';
  if (/\.heif$/.test(n)) return 'image/heif';
  return '';
}

export function isPdfPhoto(p: {name?: string; url?: string}): boolean {
  return /\.pdf(?:$|[?#])/i.test(String(p?.name || '')) || String(p?.url || '').toLowerCase().startsWith('data:application/pdf');
}

export function parseDataUrl(dataUrl: string): {mimeType: string; data: string} | null {
  const s = String(dataUrl || '');
  const comma = s.indexOf(',');
  if (!/^data:/i.test(s) || comma < 0) return null;
  const header = s.slice(5, comma);
  if (!/;base64/i.test(header)) return null;
  const mimePart = header.split(';')[0];
  return {mimeType: normalizeAttachmentMime(mimePart), data: s.slice(comma + 1)};
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) return null;
  try {
    const bin = atob(parsed.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], {type: parsed.mimeType});
  } catch {
    return null;
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => {
        const s = String(r.result || '');
        const i = s.indexOf(',');
        resolve(i >= 0 ? s.slice(i + 1) : s);
      };
      r.onerror = () => reject(new Error('파일을 읽지 못했어요.'));
      r.readAsDataURL(blob);
    });
  }
  const buf = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < buf.length; i += chunk) {
    binary += String.fromCharCode(...buf.subarray(i, i + chunk));
  }
  return btoa(binary);
}

// 이미지를 긴 변 최대 1280px로 줄여 JPEG(base64)로 돌려준다. 캔버스를 못 쓰면 null.
export async function resizeImageToJpegBase64(blob: Blob): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const g: any = globalThis as any;
  const canBitmap = typeof g.createImageBitmap === 'function';
  const canImage = typeof g.Image === 'function' && g.URL && typeof g.URL.createObjectURL === 'function';
  if (!canBitmap && !canImage) return null;
  let source: any = null;
  let objectUrl = '';
  try {
    let width = 0;
    let height = 0;
    if (canBitmap) {
      source = await g.createImageBitmap(blob);
      width = source.width;
      height = source.height;
    } else {
      objectUrl = g.URL.createObjectURL(blob);
      source = await new Promise<any>((resolve, reject) => {
        const img = new g.Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('image decode failed'));
        img.src = objectUrl;
      });
      width = source.naturalWidth || source.width;
      height = source.naturalHeight || source.height;
    }
    if (!width || !height) return null;
    const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    // 투명 PNG를 JPEG로 바꿀 때 검게 변하지 않도록 흰 배경을 깐다.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
    const parsed = parseDataUrl(canvas.toDataURL('image/jpeg', IMAGE_JPEG_QUALITY));
    return parsed && parsed.mimeType === 'image/jpeg' && parsed.data ? parsed.data : null;
  } catch {
    return null;
  } finally {
    try {if (source && typeof source.close === 'function') source.close();} catch {}
    try {if (objectUrl) g.URL.revokeObjectURL(objectUrl);} catch {}
  }
}

export type PrepareAttachmentsResult = {
  attachments: AiAttachment[];
  notices: string[];
  skipped: number;
  analyzed: number;
};

/**
 * 채팅 첨부(chatPhotos)를 /api/chat attachments로 변환한다.
 * getSource가 있으면 그 File/Blob을 우선 사용하고(업로드 직후 원본), 없으면 URL(data: 또는 서명 URL)에서 읽는다.
 */
export async function prepareAiAttachments(
  photos: ChatPhotoLike[],
  getSource?: (photo: ChatPhotoLike) => Blob | null | undefined,
): Promise<PrepareAttachmentsResult> {
  const attachments: AiAttachment[] = [];
  const notices: string[] = [];
  let skipped = 0;
  let total = 0;
  const addNotice = (msg: string) => {if (!notices.includes(msg)) notices.push(msg);};

  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    if (attachments.length >= MAX_CHAT_ATTACHMENTS) {
      skipped++;
      addNotice(ATTACHMENT_SKIPPED_LIMIT);
      continue;
    }
    let blob: Blob | null = null;
    try {
      const src = getSource ? getSource(p) : null;
      if (src) {
        blob = src;
      } else if (typeof p.url === 'string' && p.url.startsWith('data:')) {
        blob = dataUrlToBlob(p.url);
      } else if (typeof p.url === 'string' && p.url && typeof fetch === 'function') {
        const res = await fetch(p.url);
        if (res && res.ok) blob = await res.blob();
      }
    } catch {
      blob = null;
    }
    if (!blob) {
      skipped++;
      addNotice(ATTACHMENT_SKIPPED_READ_ERROR);
      continue;
    }

    const dataUrlMime = typeof p.url === 'string' && p.url.startsWith('data:') ? (parseDataUrl(p.url)?.mimeType || '') : '';
    const mime = normalizeAttachmentMime(blob.type || dataUrlMime || inferAttachmentMime(p.name));
    const pdf = mime === 'application/pdf' || isPdfPhoto(p);
    try {
      if (pdf) {
        const data = await blobToBase64(blob);
        if (!data) {
          skipped++;
          addNotice(ATTACHMENT_SKIPPED_READ_ERROR);
          continue;
        }
        if (data.length > MAX_PDF_BASE64_LENGTH || total + data.length > FRONTEND_TOTAL_BASE64_BUDGET) {
          skipped++;
          addNotice(ATTACHMENT_SKIPPED_TOO_LARGE);
          continue;
        }
        total += data.length;
        attachments.push({mimeType: 'application/pdf', data});
      } else {
        let data = await resizeImageToJpegBase64(blob);
        let outMime = 'image/jpeg';
        if (!data) {
          // 캔버스 리사이즈를 못 쓰거나 디코딩에 실패하면 원본을 그대로 보낸다(허용 MIME만).
          if (!AI_ATTACHMENT_MIME_TYPES.includes(mime) || mime === 'application/pdf') {
            skipped++;
            addNotice(ATTACHMENT_SKIPPED_READ_ERROR);
            continue;
          }
          data = await blobToBase64(blob);
          outMime = mime;
        }
        if (!data) {
          skipped++;
          addNotice(ATTACHMENT_SKIPPED_READ_ERROR);
          continue;
        }
        if (total + data.length > FRONTEND_TOTAL_BASE64_BUDGET) {
          skipped++;
          addNotice(ATTACHMENT_SKIPPED_TOO_LARGE);
          continue;
        }
        total += data.length;
        attachments.push({mimeType: outMime, data});
      }
    } catch {
      skipped++;
      addNotice(ATTACHMENT_SKIPPED_READ_ERROR);
    }
  }
  return {attachments, notices, skipped, analyzed: attachments.length};
}

// PDF 파일 크기(바이트)로 예상 base64 길이를 어림한다(3바이트 → 4자, 줄바꿈 없음).
export function estimateBase64Length(byteLength: number): number {
  const n = Math.max(0, Number(byteLength) || 0);
  return Math.ceil(n / 3) * 4;
}
