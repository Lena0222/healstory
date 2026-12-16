// 건강카드 표기·정규화 순수 함수 — supabase 의존 없이 테스트할 수 있도록 분리한다.

export interface HealthCard {
  medications: string[];
  allergies: string[];
  conditions: string[];
  familyHistory: string[];
}

// 알레르기 유형 칩 — 저장 표기는 [급성] · [지연성] · [피부] · [약물·음식]
export const ALLERGY_TYPES: {key: string; label: string}[] = [
  {key: '급성', label: '급성'},
  {key: '지연성', label: '지연성'},
  {key: '피부', label: '피부·성분'},
  {key: '약물·음식', label: '약물·음식'},
];

export function normalizeAllergyTag(tag: string | null | undefined): string {
  const t = String(tag ?? '').trim();
  if (/^(급성|즉시|즉각)/.test(t)) return '급성';
  if (/^(지연)/.test(t)) return '지연성';
  if (/^(피부|성분|화장품)/.test(t)) return '피부';
  if (/^(약물|음식)/.test(t)) return '약물·음식';
  return t;
}

/** "[급성] 새우" → {tag: '급성', name: '새우'} / 태그가 없으면 {tag: null, name: 원문} */
export function parseAllergyEntry(entry: string): {tag: string | null; name: string} {
  const m = String(entry ?? '').trim().match(/^\[([^\]]+)\]\s*(.*)$/);
  if (!m) return {tag: null, name: String(entry ?? '').trim()};
  return {tag: normalizeAllergyTag(m[1]), name: m[2].trim()};
}

/** 유형 칩 선택값과 함께 알레르기 항목을 저장용 문자열로 만든다. 미선택(type 없음)이면 원문 그대로. */
export function formatAllergyEntry(value: string, type?: string | null): string {
  const raw = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!raw) return '';
  const existing = parseAllergyEntry(raw);
  const name = (existing.tag ? existing.name : raw).trim();
  const tag = type ? normalizeAllergyTag(type) : existing.tag;
  if (!tag) return name;
  return name ? `[${tag}] ${name}` : `[${tag}]`;
}

export function normalizeStringList(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const v of list) {
    if (typeof v !== 'string') continue;
    const s = v.trim();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

export function normalizeAllergyList(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const v of list) {
    if (typeof v !== 'string') continue;
    const s = formatAllergyEntry(v);
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

/** Supabase health_cards 테이블에 family_history 컬럼이 아직 없을 때 나는 오류인지 판별 */
export function isMissingFamilyHistoryColumnError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code ?? error?.cause?.code ?? '');
  const msg = String(error.message ?? error?.details ?? error ?? '');
  if (code === '42703' || code === 'PGRST204') return true;
  if (/family_history/i.test(msg) && /(does not exist|schema cache|could not find|column)/i.test(msg)) return true;
  if (/schema cache/i.test(msg) && /health_cards/i.test(msg)) return true;
  return false;
}
