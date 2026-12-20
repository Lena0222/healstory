import {supabase} from './supabase';

// P0-8: record-photos 버킷을 비공개(public=false)로 두고, 본인 폴더({uid}/...)만 접근한다.
// DB(records.photos)에는 서명 URL이 아닌 저장 경로 참조('storage:<path>')를 저장하고,
// 화면에 표시할 때 createSignedUrl 로 짧은 수명의 서명 URL을 발급한다.
// 기존에 공개 URL('.../record-photos/<path>')로 저장된 사진도 경로를 추출해 서명 URL로 조회한다.
export const PHOTO_BUCKET = 'record-photos';
export const SIGNED_URL_TTL_SECONDS = 3600;
const STORAGE_REF_PREFIX = 'storage:';

export type UploadedPhoto = {url: string; path: string};

// 저장 참조('storage:...') 또는 URL(공개 URL·서명 URL)에서 버킷 안 저장 경로를 뽑아낸다.
// data:/blob: 처럼 기기에만 있는 게스트 사진은 null.
export function photoStoragePath(ref: string | null | undefined): string | null {
  const s = String(ref || '').trim();
  if (!s) return null;
  if (s.startsWith(STORAGE_REF_PREFIX)) {
    const p = s.slice(STORAGE_REF_PREFIX.length).replace(/^\/+/, '');
    return p || null;
  }
  if (s.startsWith('data:') || s.startsWith('blob:')) return null;
  const marker = `/${PHOTO_BUCKET}/`;
  const idx = s.indexOf(marker);
  if (idx === -1) return null;
  let rest = s.slice(idx + marker.length);
  const q = rest.indexOf('?');
  if (q >= 0) rest = rest.slice(0, q);
  const h = rest.indexOf('#');
  if (h >= 0) rest = rest.slice(0, h);
  try {rest = decodeURIComponent(rest);} catch {/* 이미 디코딩된 경로 */}
  return rest || null;
}

// 비공개 버킷의 경로로 표시용 서명 URL을 만든다. 서명 실패 시 원래 참조를 그대로 돌려준다.
export async function resolvePhotoUrl(ref: string): Promise<string> {
  const path = photoStoragePath(ref);
  if (!path) return ref;
  try {
    const {data, error} = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
    if (!error && data?.signedUrl) return data.signedUrl;
  } catch {/* storage 미연결·모킹 환경 등 */}
  // 비공개 전환 전(버킷이 아직 공개)이거나 서명을 못 만든 경우를 위해 공개 URL도 시도한다.
  if (String(ref).startsWith(STORAGE_REF_PREFIX)) {
    try {
      const {data} = supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path);
      if (data?.publicUrl) return data.publicUrl;
    } catch {/* 무시 */}
  }
  return ref;
}

// 업로드 후 화면 표시용 서명 URL과 DB에 저장할 경로 참조를 함께 돌려준다.
export async function uploadPhoto(file: File, recordId: string): Promise<UploadedPhoto> {
  const {data: {user}} = await supabase.auth.getUser();
  if (!user) throw new Error('로그인이 필요해요.');

  const ext = file.name.split('.').pop() || 'jpg';
  const path = `${user.id}/${recordId}/${Date.now()}.${ext}`;

  const {error} = await supabase.storage.from(PHOTO_BUCKET).upload(path, file, {upsert: false});
  if (error) throw error;

  let url = '';
  try {
    const {data, error: signErr} = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
    if (!signErr && data?.signedUrl) url = data.signedUrl;
  } catch {/* 아래 공개 URL fallback */}
  if (!url) {
    try {
      const {data} = supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path);
      url = data?.publicUrl || '';
    } catch {/* 무시 */}
  }
  return {url, path: `${STORAGE_REF_PREFIX}${path}`};
}

// 기록 삭제 시 클라우드 첨부 사진도 함께 삭제한다(P1-9).
export async function deletePhoto(refOrUrl: string): Promise<void> {
  const path = photoStoragePath(refOrUrl);
  if (!path) return;
  await supabase.storage.from(PHOTO_BUCKET).remove([path]);
}
