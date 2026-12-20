import {supabase} from './supabase';
import {
  ALLERGY_TYPES,
  SPECIALTY_HINTS,
  specialtyHintsFor,
  normalizeAllergyTag,
  parseAllergyEntry,
  formatAllergyEntry,
  normalizeStringList,
  normalizeAllergyList,
  normalizeSpecialtyCards,
  hasAnySpecialtyCard,
  isMissingFamilyHistoryColumnError,
  isMissingHealthCardExtColumnError,
} from './healthCardFormat';
import type {HealthCard} from './healthCardFormat';

export {
  ALLERGY_TYPES, SPECIALTY_HINTS, specialtyHintsFor,
  normalizeAllergyTag, parseAllergyEntry, formatAllergyEntry, normalizeStringList, normalizeAllergyList,
  normalizeSpecialtyCards, hasAnySpecialtyCard,
  isMissingFamilyHistoryColumnError, isMissingHealthCardExtColumnError,
};
export type {HealthCard};

function emptyCard(): HealthCard {
  return {medications: [], allergies: [], conditions: [], familyHistory: [], pastMedications: [], supplements: [], vaccinations: [], specialtyCards: {}};
}
export function emptyHealthCard(): HealthCard {return emptyCard();}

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

// 건강카드 확장 필드(과거 장기복용 약·영양제·예방접종·과별 카드) 기기 백업 키
// - 게스트: 'healstory.health_card.ext'
// - 로그인: 'healstory.health_card.ext.<userId>' (사용자별 분리)
// Supabase health_cards v2 컬럼이 아직 없어도(42703·PGRST204) 값이 사라지지 않도록 한다.
export const EXT_BACKUP_KEY = 'healstory.health_card.ext';
export function extBackupKey(userId?: string | null): string {
  const id = String(userId || '').trim();
  return id ? `${EXT_BACKUP_KEY}.${id}` : EXT_BACKUP_KEY;
}

type ExtFields = {pastMedications: string[]; supplements: string[]; vaccinations: string[]; specialtyCards: Record<string, string[]>};

function isDeviceMode(): boolean {
  try {return typeof localStorage !== 'undefined' && localStorage.getItem('storage_mode') === 'device';} catch {return false;}
}

function normalize(card: (Partial<HealthCard> & {family_history?: unknown; past_medications?: unknown; specialty_cards?: unknown}) | null | undefined): HealthCard {
  return {
    medications: Array.isArray(card?.medications) ? normalizeStringList(card!.medications) : [],
    allergies:   Array.isArray(card?.allergies)   ? normalizeAllergyList(card!.allergies)   : [],
    conditions:  Array.isArray(card?.conditions)  ? normalizeStringList(card!.conditions)  : [],
    familyHistory: Array.isArray(card?.familyHistory)
      ? normalizeStringList(card!.familyHistory)
      : Array.isArray(card?.family_history)
        ? normalizeStringList(card!.family_history)
        : [],
    pastMedications: Array.isArray(card?.pastMedications)
      ? normalizeStringList(card!.pastMedications)
      : Array.isArray(card?.past_medications)
        ? normalizeStringList(card!.past_medications)
        : [],
    supplements: Array.isArray(card?.supplements) ? normalizeStringList(card!.supplements) : [],
    vaccinations: Array.isArray(card?.vaccinations) ? normalizeStringList(card!.vaccinations) : [],
    specialtyCards: normalizeSpecialtyCards(card?.specialtyCards ?? card?.specialty_cards),
  };
}

function mergeUnique(base: string[], add: string[]): string[] {
  const out = [...base];
  for (const item of add) {
    if (item && !out.includes(item)) out.push(item);
  }
  return out;
}

function mergeSpecialtyCards(base: Record<string, string[]>, add: Record<string, string[]>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(base || {})) {
    const list = normalizeStringList(v);
    if (list.length) out[k] = list;
  }
  for (const [k, v] of Object.entries(add || {})) {
    const list = normalizeStringList(v);
    if (!list.length) continue;
    out[k] = mergeUnique(out[k] || [], list);
  }
  return out;
}

function extOf(card: HealthCard): ExtFields {
  return {
    pastMedications: normalizeStringList(card.pastMedications),
    supplements: normalizeStringList(card.supplements),
    vaccinations: normalizeStringList(card.vaccinations),
    specialtyCards: normalizeSpecialtyCards(card.specialtyCards),
  };
}

function mergeExt(card: HealthCard, ext: ExtFields): HealthCard {
  return {
    ...card,
    pastMedications: mergeUnique(card.pastMedications, ext.pastMedications),
    supplements: mergeUnique(card.supplements, ext.supplements),
    vaccinations: mergeUnique(card.vaccinations, ext.vaccinations),
    specialtyCards: mergeSpecialtyCards(card.specialtyCards, ext.specialtyCards),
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

export function loadExtBackup(userId?: string | null): ExtFields {
  const empty: ExtFields = {pastMedications: [], supplements: [], vaccinations: [], specialtyCards: {}};
  try {
    if (typeof localStorage === 'undefined') return empty;
    const raw = localStorage.getItem(extBackupKey(userId));
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return empty;
    return extOf(parsed as HealthCard);
  } catch {return empty;}
}

export function saveExtBackup(card: ExtFields, userId?: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(extBackupKey(userId), JSON.stringify(extOf(card as HealthCard)));
  } catch {/* 저장 실패(용량 초과 등)는 기록 저장을 막지 않는다 */}
}

export function loadLocalHealthCard(): HealthCard {
  try {
    if (typeof localStorage === 'undefined') return emptyCard();
    const raw = localStorage.getItem(LOCAL_HEALTH_CARD_KEY);
    if (!raw) return emptyCard();
    return normalize(JSON.parse(raw));
  } catch {return emptyCard();}
}

export function saveLocalHealthCard(card: HealthCard): void {
  // 저장 실패(용량 초과 등)는 호출부가 사용자에게 알릴 수 있도록 그대로 던진다.
  const normalized = normalize(card);
  localStorage.setItem(LOCAL_HEALTH_CARD_KEY, JSON.stringify(normalized));
  saveFamilyHistoryBackup(normalized.familyHistory);
  saveExtBackup(normalized);
}

const FULL_COLS = 'medications,allergies,conditions,family_history,past_medications,supplements,vaccinations,specialty_cards';
const LEGACY_COLS = 'medications,allergies,conditions,family_history';
const BASE_COLS = 'medications,allergies,conditions';

function isAnyMissingColumnError(error: any): boolean {
  return isMissingHealthCardExtColumnError(error) || isMissingFamilyHistoryColumnError(error);
}

export async function fetchHealthCard(): Promise<HealthCard> {
  if (isDeviceMode()) return loadLocalHealthCard();
  const {data: {user}} = await supabase.auth.getUser();
  if (!user) return loadLocalHealthCard();
  const familyBackup = loadFamilyHistoryBackup(user.id);
  const extBackup = loadExtBackup(user.id);
  const selectCard = (cols: string) => supabase
    .from('health_cards')
    .select(cols)
    .eq('user_id', user.id)
    .maybeSingle();

  // v2 컬럼까지 한 번에 조회 → 없으면 family_history 포함 스키마 → 그래도 없으면 기본 4컬럼 순으로 내려간다.
  let data: any = null;
  let error: any = null;
  const full = await selectCard(FULL_COLS);
  if (!full.error) {
    data = full.data;
  } else if (isAnyMissingColumnError(full.error)) {
    const legacy = await selectCard(LEGACY_COLS);
    if (!legacy.error) {
      data = legacy.data;
      error = null;
    } else if (isMissingFamilyHistoryColumnError(legacy.error)) {
      const base = await selectCard(BASE_COLS);
      if (base.error) throw base.error;
      data = base.data;
      error = null;
    } else {
      error = legacy.error;
    }
  } else {
    error = full.error;
  }
  if (error) throw error;
  if (!data) {
    const blank = emptyCard();
    blank.familyHistory = mergeUnique([], familyBackup);
    return mergeExt(blank, extBackup);
  }
  const card = normalize(data as any);
  // 서버 값을 우선으로, 컬럼 추가 전 기기에 쌓인 백업을 합친다.
  card.familyHistory = mergeUnique(card.familyHistory, familyBackup);
  return mergeExt(card, extBackup);
}

export async function upsertHealthCard(card: HealthCard): Promise<void> {
  const normalized = normalize(card);
  if (isDeviceMode()) {
    // 게스트(기기 저장) 모드: 게스트 키에 백업
    saveFamilyHistoryBackup(normalized.familyHistory);
    saveExtBackup(normalized);
    saveLocalHealthCard(normalized);
    return;
  }
  const {data: {user}} = await supabase.auth.getUser();
  if (!user) {
    saveFamilyHistoryBackup(normalized.familyHistory);
    saveExtBackup(normalized);
    saveLocalHealthCard(normalized);
    return;
  }
  // 가족력·확장 필드는 컬럼 유무와 관계없이 사용자별 키에 함께 백업한다.
  saveFamilyHistoryBackup(normalized.familyHistory, user.id);
  saveExtBackup(normalized, user.id);
  const payload = {
    user_id:      user.id,
    medications:  normalized.medications,
    allergies:    normalized.allergies,
    conditions:   normalized.conditions,
    family_history: normalized.familyHistory,
    past_medications: normalized.pastMedications,
    supplements:  normalized.supplements,
    vaccinations: normalized.vaccinations,
    specialty_cards: normalized.specialtyCards,
    updated_at:   new Date().toISOString(),
  };
  const {error} = await supabase
    .from('health_cards')
    .upsert(payload as any, {onConflict: 'user_id'});
  if (!error) return;
  if (!isAnyMissingColumnError(error)) throw error;
  // v2 컬럼 추가 전: family_history까지 포함한 기존 스키마로 먼저 저장해 보고, 그것도 없으면 기본 4컬럼만 저장한다.
  const {past_medications, supplements, vaccinations, specialty_cards, ...legacyPayload} = payload;
  void past_medications; void supplements; void vaccinations; void specialty_cards;
  const retry = await supabase
    .from('health_cards')
    .upsert(legacyPayload as any, {onConflict: 'user_id'});
  if (!retry.error) return;
  if (!isMissingFamilyHistoryColumnError(retry.error)) throw retry.error;
  const {family_history, ...basePayload} = legacyPayload;
  void family_history;
  const retryBase = await supabase
    .from('health_cards')
    .upsert(basePayload as any, {onConflict: 'user_id'});
  if (retryBase.error) throw retryBase.error;
}

export function isEmptyCard(card: HealthCard): boolean {
  return card.medications.length === 0
    && card.allergies.length === 0
    && card.conditions.length === 0
    && card.familyHistory.length === 0
    && (card.pastMedications || []).length === 0
    && (card.supplements || []).length === 0
    && (card.vaccinations || []).length === 0
    && !hasAnySpecialtyCard(card.specialtyCards);
}
