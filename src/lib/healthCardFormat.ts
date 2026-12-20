// 건강카드 표기·정규화 순수 함수 — supabase 의존 없이 테스트할 수 있도록 분리한다.

export interface HealthCard {
  medications: string[];
  allergies: string[];
  conditions: string[];
  familyHistory: string[];
  /** 과거에 장기간 복용했던 약 — 목적·기간 포함 자유 입력 (예: "갑상선 저하증 - 씬지로이드 (2년)") */
  pastMedications: string[];
  /** 자주 먹는 영양제 */
  supplements: string[];
  /** 예방접종·주사 이력 (예: "가다실9 접종", "독감") */
  vaccinations: string[];
  /** 과별 건강카드 — 과/카테고리명 → 상시 이력 태그 배열 */
  specialtyCards: Record<string, string[]>;
}

/** 과별 건강카드에 자주 쓰는 진료과(카테고리)와 빠른 추천 칩 */
export const SPECIALTY_HINTS: {name: string; hints: string[]}[] = [
  {name: '치과·교정', hints: ['임플란트 개수', '교정 치료 기간', '사랑니 제거']},
  {name: '여성 건강', hints: ['가다실 접종', '피임약 장기복용 이력', '출산·수유 이력']},
  {name: '갑상선·내분비', hints: ['갑상선 저하증 진단', '씬지로이드 복용 기간', '초음파 검사 주기']},
  {name: '피부·기타', hints: ['민감성 피부', '시술·레이저 이력']},
  {name: '검사·치료', hints: ['정기 검진 주기', '예약 중인 검사']},
];

export function specialtyHintsFor(name: string): string[] {
  const n = String(name ?? '').trim();
  if (!n) return [];
  const exact = SPECIALTY_HINTS.find(s => s.name === n);
  if (exact) return exact.hints;
  if (/치과|교정|치아/.test(n)) return SPECIALTY_HINTS[0].hints;
  if (/여성|산부인과|부인과|산과/.test(n)) return SPECIALTY_HINTS[1].hints;
  if (/갑상선|내분비/.test(n)) return SPECIALTY_HINTS[2].hints;
  if (/피부/.test(n)) return SPECIALTY_HINTS[3].hints;
  if (/검사|치료/.test(n)) return SPECIALTY_HINTS[4].hints;
  return [];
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

/** 과별 건강카드 객체 정규화 — 문자열 배열만 남기고 공백·중복을 제거하며, 빈 과는 뺀다. */
export function normalizeSpecialtyCards(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, string[]> = {};
  for (const [rawKey, rawList] of Object.entries(value as Record<string, unknown>)) {
    const key = String(rawKey ?? '').trim();
    if (!key) continue;
    const list = normalizeStringList(rawList);
    if (!list.length) continue;
    const prev = out[key] || [];
    for (const item of list) {
      if (!prev.includes(item)) prev.push(item);
    }
    out[key] = prev;
  }
  return out;
}

/** 과별 건강카드에 비어 있지 않은 항목이 하나라도 있는지 */
export function hasAnySpecialtyCard(cards: Record<string, string[]> | null | undefined): boolean {
  if (!cards || typeof cards !== 'object') return false;
  return Object.values(cards).some(list => Array.isArray(list) && list.some(v => typeof v === 'string' && v.trim()));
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

/** health_cards v2 컬럼(past_medications·supplements·vaccinations·specialty_cards)이 아직 없어서 나는 오류인지 판별 */
export function isMissingHealthCardExtColumnError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code ?? error?.cause?.code ?? '');
  const msg = String(error.message ?? error?.details ?? error ?? '');
  if (code === '42703' || code === 'PGRST204') return true;
  if (/(past_medications|supplements|vaccinations|specialty_cards)/i.test(msg)
    && /(does not exist|schema cache|could not find|column)/i.test(msg)) return true;
  if (/schema cache/i.test(msg) && /health_cards/i.test(msg)) return true;
  return false;
}
