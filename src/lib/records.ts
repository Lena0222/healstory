import {supabase} from './supabase';
import type {RecordItem, RecordPhoto} from '../model';
import {key, normalizeEndDate} from '../model';
import {resolvePhotoUrl} from './storage';

// 기간 기록 종료일 — 비어 있거나 시작일과 같거나 앞서면 null로 저장한다.
export function toRow(item: RecordItem, userId: string) {
  return {
    id:        item.id,
    user_id:   userId,
    date:      item.date || null,
    end_date:  normalizeEndDate(item.date, item.endDate) || null,
    category:  item.category,
    title:     item.title,
    note:      item.body || null,
    original:  item.original || null,
    hospital:  item.hospital || null,
    cost:      item.cost || null,
    planned:   item.planned,
    date_note: item.dateNote || null,
    // 저장 참조(storage:<path>)가 있으면 그 경로를, 없으면 기존 URL을 저장한다(하위 호환).
    photos:    item.photos.map(p => p.path || p.url),
    updated_at: new Date().toISOString(),
  };
}

async function photosFromRow(rowPhotos: unknown): Promise<RecordPhoto[]> {
  const refs = Array.isArray(rowPhotos) ? rowPhotos.filter((s): s is string => typeof s === 'string' && !!s) : [];
  return Promise.all(refs.map(async raw => ({
    name: '',
    // 원본 참조(path)를 보존해 수정 저장·삭제 때 같은 경로를 다시 쓴다.
    path: raw,
    url: await resolvePhotoUrl(raw),
  })));
}

// end_date 컬럼이 없던 시절의 행(end_date undefined/null)도 하루짜리 기록으로 그대로 읽는다.
export async function fromRow(row: any): Promise<RecordItem> {
  const date = row.date ?? '';
  return {
    id:       row.id,
    date,
    endDate:  normalizeEndDate(date, row.end_date) ?? '',
    dateNote: row.date_note ?? '',
    category: row.category,
    title:    row.title,
    hospital: row.hospital ?? '',
    body:     row.note ?? '',
    original: row.original ?? '',
    cost:     row.cost ?? '',
    planned:  row.planned ?? false,
    photos:   await photosFromRow(row.photos),
  };
}

export async function fetchRecords(): Promise<RecordItem[]> {
  const {data, error} = await supabase
    .from('records')
    .select('*')
    .order('date', {ascending: false, nullsFirst: false});
  if (error) throw error;
  return Promise.all((data ?? []).map(fromRow));
}

export async function upsertRecord(item: RecordItem, userId: string): Promise<void> {
  const {error} = await supabase
    .from('records')
    .upsert(toRow(item, userId), {onConflict: 'id'});
  if (error) throw error;
}

export async function deleteRecord(id: string): Promise<void> {
  const {error} = await supabase.from('records').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteAllRecords(): Promise<void> {
  const {data: {user}} = await supabase.auth.getUser();
  if (!user) return;
  const {error} = await supabase.from('records').delete().eq('user_id', user.id);
  if (error) throw error;
}

// localStorage fallback
export function loadLocal(): RecordItem[] {
  try {
    const s = localStorage.getItem(key);
    return s ? JSON.parse(s) : [];
  } catch {return [];}
}

export function saveLocal(records: RecordItem[]): void {
  try {localStorage.setItem(key, JSON.stringify(records));} catch {}
}
