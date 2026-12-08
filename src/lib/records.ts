import {supabase} from './supabase';
import type {RecordItem} from '../model';
import {key} from '../model';

function toRow(item: RecordItem, userId: string) {
  return {
    id:        item.id,
    user_id:   userId,
    date:      item.date || null,
    category:  item.category,
    title:     item.title,
    note:      item.body || null,
    original:  item.original || null,
    hospital:  item.hospital || null,
    cost:      item.cost || null,
    planned:   item.planned,
    date_note: item.dateNote || null,
    photos:    item.photos.map(p => p.url),
    updated_at: new Date().toISOString(),
  };
}

function fromRow(row: any): RecordItem {
  return {
    id:       row.id,
    date:     row.date ?? '',
    dateNote: row.date_note ?? '',
    category: row.category,
    title:    row.title,
    hospital: row.hospital ?? '',
    body:     row.note ?? '',
    original: row.original ?? '',
    cost:     row.cost ?? '',
    planned:  row.planned ?? false,
    photos:   (row.photos ?? []).map((url: string) => ({name: '', url})),
  };
}

export async function fetchRecords(): Promise<RecordItem[]> {
  const {data, error} = await supabase
    .from('records')
    .select('*')
    .order('date', {ascending: false, nullsFirst: false});
  if (error) throw error;
  return (data ?? []).map(fromRow);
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
