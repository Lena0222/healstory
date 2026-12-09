import {supabase} from './supabase';

const BUCKET = 'record-photos';

export async function uploadPhoto(file: File, recordId: string): Promise<string> {
  const {data: {user}} = await supabase.auth.getUser();
  if (!user) throw new Error('로그인이 필요해요.');

  const ext = file.name.split('.').pop() || 'jpg';
  const path = `${user.id}/${recordId}/${Date.now()}.${ext}`;

  const {error} = await supabase.storage.from(BUCKET).upload(path, file, {upsert: false});
  if (error) throw error;

  const {data} = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export async function deletePhoto(url: string): Promise<void> {
  // URL에서 path 추출: .../record-photos/<path>
  const marker = `/${BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return;
  const path = url.slice(idx + marker.length);
  await supabase.storage.from(BUCKET).remove([path]);
}
