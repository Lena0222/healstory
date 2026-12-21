// 기록 카테고리 정규화 — AI가 돌려주는 6종(일상·증상 / 여성 건강 / 치과·교정 / 검사·치료 /
// 갑상선·내분비 / 피부·기타)을 앱이 실제로 보여 주는 4종 카테고리에 맞춘다.
// 사용자가 카테고리 관리에서 직접 만든 이름이 이미 있으면 그 이름은 그대로 둔다.
export const DEFAULT_CATEGORY_NAMES = ['일상·증상', '여성 건강', '치과·교정', '검사·치료'];

// AI 6종 중 앱 기본 4종에 없는 카테고리의 대응표.
// - 갑상선·내분비 → 검사·치료 (색상 토큰 --color-category-thyroid도 검사·치료와 함께 쓴다)
// - 피부·기타 → 일상·증상
export const AI_LEGACY_CATEGORY_MAP: Record<string, string> = {
  '갑상선·내분비': '검사·치료',
  '피부·기타': '일상·증상',
};

export function normalizeCategory(raw: unknown, available?: string[]): string {
  const name = String(raw ?? '').trim();
  const list = (available && available.length ? available : DEFAULT_CATEGORY_NAMES)
    .map(c => String(c ?? '').trim())
    .filter(Boolean);
  if (!list.length) return name || '일상·증상';
  if (name && list.includes(name)) return name;

  const mapped = name ? AI_LEGACY_CATEGORY_MAP[name] : '';
  if (mapped && list.includes(mapped)) return mapped;

  // 이름이 살짝 달라도 뜻이 같은 분류는 가장 가까운 기본 카테고리로 보낸다.
  if (/갑상선|내분비/.test(name) && list.includes('검사·치료')) return '검사·치료';
  if (/피부/.test(name) && list.includes('일상·증상')) return '일상·증상';
  if (/여성|산부인과|생리/.test(name) && list.includes('여성 건강')) return '여성 건강';
  if (/치과|교정|치아/.test(name) && list.includes('치과·교정')) return '치과·교정';
  if (/검사|치료|검진/.test(name) && list.includes('검사·치료')) return '검사·치료';
  if (list.includes('일상·증상')) return '일상·증상';
  return list[0];
}

// AI 응답 카테고리 전용 별칭(가독성을 위한 이름). 동작은 normalizeCategory와 같다.
export function normalizeAiCategory(raw: unknown, available?: string[]): string {
  return normalizeCategory(raw, available);
}

// 수정 화면의 카테고리 선택지 — 사용 가능한 카테고리 목록에 현재 값을 빠뜨리지 않는다.
export function categoryOptions(current?: string | null, available?: string[]): string[] {
  const list = (available && available.length ? available : DEFAULT_CATEGORY_NAMES)
    .map(c => String(c ?? '').trim())
    .filter(Boolean);
  const cur = String(current ?? '').trim();
  return cur && !list.includes(cur) ? [...list, cur] : [...list];
}
