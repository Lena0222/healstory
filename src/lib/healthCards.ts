import {supabase} from './supabase';

export interface HealthCard {
  medications: string[];
  allergies: string[];
  conditions: string[];
}

const empty: HealthCard = {medications: [], allergies: [], conditions: []};

export async function fetchHealthCard(): Promise<HealthCard> {
  const {data: {user}} = await supabase.auth.getUser();
  if (!user) return empty;
  const {data, error} = await supabase
    .from('health_cards')
    .select('medications,allergies,conditions')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error || !data) return empty;
  return {
    medications: (data.medications as string[]) ?? [],
    allergies:   (data.allergies as string[])   ?? [],
    conditions:  (data.conditions as string[])  ?? [],
  };
}

export async function upsertHealthCard(card: HealthCard): Promise<void> {
  const {data: {user}} = await supabase.auth.getUser();
  if (!user) return;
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
