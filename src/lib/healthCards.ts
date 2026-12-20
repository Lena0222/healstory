import {supabase} from './supabase';
import {
  ALLERGY_TYPES,
  normalizeAllergyTag,
  parseAllergyEntry,
  formatAllergyEntry,
  normalizeStringList,
  normalizeAllergyList,
  isMissingFamilyHistoryColumnError,
} from './healthCardFormat';
import type {HealthCard} from './healthCardFormat';

export {ALLERGY_TYPES, normalizeAllergyTag, parseAllergyEntry, formatAllergyEntry, normalizeStringList, normalizeAllergyList, isMissingFamilyHistoryColumnError};
export type {HealthCard};

const empty: HealthCard = {medications: [], allergies: [], conditions: [], familyHistory: []};

// 기기(게스트) 모드 영속화 키 — 기록(onrecord.entries.v1)과 같은 방식의 localStorage 저장
export const LOCAL_HEALTH_CARD_KEY = 'healstory.health_card';
// 가족력 기기 백업 키 (P1-2)
// - 게스트(기기 저장) 모드: 기존 키 'healstory.health_card.family_history' 그대로 사용
// - 로그인 모드: 'healstory.health_card.family_history.<userId>' 로 사용자별 분리해
//   같은 기기를 쓰는 다른 계정과 가족력이 섞이지 않게 한다.
export const FAMILY_HISTORY_BACKUP_KEY = 'healstory.health_card.family_history';
export function familyHistoryBackupKey(userId?: string | null): string {
  const id = String(userId || '').trim();
  return id ? `${FAMILY_HISTORY_BACKUP_KEY}.${id}` : FAMILY_HISTORY_BACKUP_KEY;
}

function isDeviceMode(): boolean {
  try {return typeof localStorage !== 'undefined' && localStorage.getItem('storage_mode') === 'device';} catch {return false;}
}

function normalize(card: (Partial<HealthCard> & {family_history?: unknown}) | null | undefined): HealthCard {
  return {
    medications: Array.isArray(card?.medications) ? normalizeStringList(card!.medications) : [],
    allergies:   Array.isArray(card?.allergies)   ? normalizeAllergyList(card!.allergies)   : [],
    conditions:  Array.isArray(card?.conditions)  ? normalizeStringList(card!.conditions)  : [],
    familyHistory: Array.isArray(card?.familyHistory)
      ? normalizeStringList(card!.familyHistory)
      : Array.isArray(card?.family_history)
        ? normalizeStringList(card!.family_history)
        : [],
  };
}

export function loadFamilyHistoryBackup(userId?: string | null): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(familyHistoryBackupKey(userId));
    if (!raw) return [];
    return normalizeStringList(JSON.parse(raw));
  } catch {return [];}
}

export function saveFamilyHistoryBackup(list: string[], userId?: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(familyHistoryBackupKey(userId), JSON.stringify(normalizeStringList(list)));
  } catch {/* 저장 실패(용량 초과 등)는 기록 저장을 막지 않는다 */}
}

export function loadLocalHealthCard(): HealthCard {
  try {
    if (typeof localStorage === 'undefined') return {...empty};
    const raw = localStorage.getItem(LOCAL_HEALTH_CARD_KEY);
    if (!raw) return {...empty};
    return normalize(JSON.parse(raw));
  } catch {return {...empty};}
}

export function saveLocalHealthCard(card: HealthCard): void {
  // 저장 실패(용량 초과 등)는 호출부가 사용자에게 알릴 수 있도록 그대로 던진다.
  localStorage.setItem(LOCAL_HEALTH_CARD_KEY, JSON.stringify(normalize(card)));
  saveFamilyHistoryBackup(card.familyHistory);
}

export async function fetchHealthCard(): Promise<HealthCard> {
  if (isDeviceMode()) return loadLocalHealthCard();
  const {data: {user}} = await supabase.auth.getUser();
  if (!user) return loadLocalHealthCard();
  const backup = loadFamilyHistoryBackup(user.id);
  const {data, error} = await supabase
    .from('health_cards')
    .select('medications,allergies,conditions,family_history')
    .eq('user_id', user.id)
    .maybeSingle();
  if (!error) {
    if (!data) return {...empty, familyHistory: backup};
    const card = normalize(data as any);
    // 컬럼을 막 추가해 서버 값이 비어 있거나, 컬럼 추가 전 쌓인 기기 백업이 있으면 합친다.
    for (const item of backup) {
      if (!card.familyHistory.includes(item)) card.familyHistory.push(item);
    }
    return card;
  }
  if (!isMissingFamilyHistoryColumnError(error)) throw error;
  // family_history 컬럼이 없어도 기존 컬럼으로 조회하고 가족력은 기기 백업에서 채운다.
  const fallback = await supabase
    .from('health_cards')
    .select('medications,allergies,conditions')
    .eq('user_id', user.id)
    .maybeSingle();
  if (fallback.error) throw fallback.error;
  if (!fallback.data) return {...empty, familyHistory: backup};
  const card = normalize(fallback.data as any);
  card.familyHistory = backup;
  return card;
}

export async function upsertHealthCard(card: HealthCard): Promise<void> {
  const normalized = normalize(card);
  if (isDeviceMode()) {
    // 게스트(기기 저장) 모드: 게스트 키에 백업
    saveFamilyHistoryBackup(normalized.familyHistory);
    saveLocalHealthCard(normalized);
    return;
  }
  const {data: {user}} = await supabase.auth.getUser();
  if (!user) {
    saveFamilyHistoryBackup(normalized.familyHistory);
    saveLocalHealthCard(normalized);
    return;
  }
  // familyHistory는 컬럼 유무와 관계없이 사용자별 키에 함께 백업한다.
  saveFamilyHistoryBackup(normalized.familyHistory, user.id);
  const payload = {
    user_id:     user.id,
    medications: normalized.medications,
    allergies:   normalized.allergies,
    conditions:  normalized.conditions,
    family_history: normalized.familyHistory,
    updated_at:  new Date().toISOString(),
  };
  const {error} = await supabase
    .from('health_cards')
    .upsert(payload as any, {onConflict: 'user_id'});
  if (!error) return;
  if (!isMissingFamilyHistoryColumnError(error)) throw error;
  // family_history 컬럼 추가 전: 기존 컬럼만 저장하고 가족력은 위에서 백업한 localStorage에 보관한다.
  const {family_history, ...legacyPayload} = payload;
  const retry = await supabase
    .from('health_cards')
    .upsert(legacyPayload as any, {onConflict: 'user_id'});
  if (retry.error) throw retry.error;
}

export function isEmptyCard(card: HealthCard): boolean {
  return card.medications.length === 0 && card.allergies.length === 0 && card.conditions.length === 0 && card.familyHistory.length === 0;
}
