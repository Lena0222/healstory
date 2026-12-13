import {supabase} from './supabase';

export interface HealthCard {
  medications: string[];
  allergies: string[];
  conditions: string[];
}

const empty: HealthCard = {medications: [], allergies: [], conditions: []};

// 기기(게스트) 모드 영속화 키 — 기록(onrecord.entries.v1)과 같은 방식의 localStorage 저장
export const LOCAL_HEALTH_CARD_KEY = 'healstory.health_card';

function isDeviceMode(): boolean {
  try {return localStorage.getItem('storage_mode') === 'device';} catch {return false;}
}

function normalize(card: Partial<HealthCard> | null | undefined): HealthCard {
  return {
    medications: Array.isArray(card?.medications) ? card!.medications : [],
    allergies:   Array.isArray(card?.allergies)   ? card!.allergies   : [],
    conditions:  Array.isArray(card?.conditions)  ? card!.conditions  : [],
  };
}

export function loadLocalHealthCard(): HealthCard {
  try {
    const raw = localStorage.getItem(LOCAL_HEALTH_CARD_KEY);
    if (!raw) return {...empty};
    return normalize(JSON.parse(raw));
  } catch {return {...empty};}
}

export function saveLocalHealthCard(card: HealthCard): void {
  // 저장 실패(용량 초과 등)는 호출부가 사용자에게 알릴 수 있도록 그대로 던진다.
  localStorage.setItem(LOCAL_HEALTH_CARD_KEY, JSON.stringify(normalize(card)));
}

export async function fetchHealthCard(): Promise<HealthCard> {
  if (isDeviceMode()) return loadLocalHealthCard();
  const {data: {user}} = await supabase.auth.getUser();
  if (!user) return loadLocalHealthCard();
  const {data, error} = await supabase
    .from('health_cards')
    .select('medications,allergies,conditions')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return {...empty};
  return normalize(data as Partial<HealthCard>);
}

export async function upsertHealthCard(card: HealthCard): Promise<void> {
  if (isDeviceMode()) {saveLocalHealthCard(card);return;}
  const {data: {user}} = await supabase.auth.getUser();
  if (!user) {saveLocalHealthCard(card);return;}
  const {error} = await supabase
    .from('health_cards')
    .upsert({
      user_id:     user.id,
      medications: card.medications,
      allergies:   card.allergies,
      conditions:  card.conditions,
      updated_at:  new Date().toISOString(),
    }, {onConflict: 'user_id'});
  if (error) throw error;
}

export function isEmptyCard(card: HealthCard): boolean {
  return card.medications.length === 0 && card.allergies.length === 0 && card.conditions.length === 0;
}
