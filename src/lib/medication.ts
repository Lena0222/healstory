// 복용약 루틴/간헐 구분 순수 함수 — supabase·React 의존 없이 테스트할 수 있도록 분리한다.
// 건강카드 medications 항목은 "[루틴] 약이름" / "[간헐] 약이름" 문자열로 저장한다(기존 JSONB 문자열 배열과 100% 호환).

export type MedFrequency = 'routine' | 'occasional';
export type MedSuggestion = {name: string; frequency: MedFrequency};

export const MED_FREQ_LABEL: Record<MedFrequency, string> = {routine: '루틴', occasional: '간헐'};

const OCCASIONAL_RE = /간헐|필요할\s*때|아플\s*때|가끔|단기|일시|두통|진통|타이레놀|아세트아미노펜|부루펜|이부프로펜|감기|항생제|알레르기|소염|진해|지사제|멀미|수면제/;
const ROUTINE_RE = /루틴|매일|꾸준|장기|상시|정기|혈압|갑상선|당뇨|영양제|피임|유산균|비타민|오메가|철분|호르몬|스타틴|고지혈/;

/** 응답의 frequency 값(영문/한글/라벨)을 'routine' | 'occasional'로 정규화한다. 알 수 없으면 null. */
export function normalizeMedFrequency(v: unknown): MedFrequency | null {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return null;
  if (/^(routine|regular|daily|maintenance)$/.test(s) || /루틴|매일|꾸준/.test(s)) return 'routine';
  if (/^(occasional|prn|as[-_ ]?needed|temporary|short)$/.test(s) || /간헐|필요|가끔|단기/.test(s)) return 'occasional';
  return null;
}

/** 문맥 문구로 빈도 추정 — 간헐 키워드(두통약·진통제·감기약 등)를 먼저 보고, 없으면 루틴으로 본다. */
export function inferMedFrequency(text: string): MedFrequency {
  const t = String(text ?? '');
  if (/\[간헐\]/.test(t)) return 'occasional';
  if (/\[루틴\]/.test(t)) return 'routine';
  if (OCCASIONAL_RE.test(t)) return 'occasional';
  if (ROUTINE_RE.test(t)) return 'routine';
  return 'routine';
}

/**
 * api/chat.js 의 new_medications 응답을 {name, frequency}[] 로 안전하게 파싱한다.
 * - 신규 포맷: [{ name, frequency: 'routine' | 'occasional' }]
 * - 구버전/문자열 호환: "혈압약", "[루틴] 혈압약", "타이레놀(간헐)" 등
 */
export function parseNewMedications(raw: unknown): MedSuggestion[] {
  const list: unknown[] = Array.isArray(raw) ? raw : (typeof raw === 'string' && raw.trim() ? [raw] : []);
  const out: MedSuggestion[] = [];
  for (const item of list) {
    let name = '';
    let freq: MedFrequency | null = null;
    if (typeof item === 'string') {
      let s = item.trim();
      if (!s) continue;
      const tag = s.match(/^\[(루틴|간헐)\]\s*(.+)$/);
      const tail = !tag ? s.match(/^(.+?)\s*[(\[（]\s*(루틴|간헐|routine|occasional)\s*[)\]）]$/i) : null;
      if (tag) {freq = tag[1] === '루틴' ? 'routine' : 'occasional'; s = tag[2].trim();}
      else if (tail) {name = tail[1].trim(); freq = normalizeMedFrequency(tail[2]);}
      if (!name) name = s;
      if (!freq) freq = inferMedFrequency(item);
    } else if (item && typeof item === 'object') {
      const o = item as Record<string, unknown>;
      name = String(o.name ?? o.medication ?? o.med ?? '').trim();
      if (!name) continue;
      freq = normalizeMedFrequency(o.frequency ?? o.freq ?? o.type ?? o.kind);
      if (!freq) freq = inferMedFrequency(`${String(o.frequency ?? '')} ${name}`);
    }
    name = name.replace(/^\[(루틴|간헐)\]\s*/, '').trim();
    if (!name) continue;
    if (out.some(m => m.name === name)) continue;
    out.push({name, frequency: freq ?? 'routine'});
  }
  return out;
}

/** 건강카드 medications 저장용 문자열: "[루틴] 약이름" / "[간헐] 약이름" */
export function formatMedicationEntry(med: {name: string; frequency: MedFrequency}): string {
  const label = MED_FREQ_LABEL[med.frequency] ?? MED_FREQ_LABEL.routine;
  return `[${label}] ${String(med.name ?? '').trim()}`.trim();
}

/** "[루틴] 혈압약" → {tag: 'routine', label: '루틴', name: '혈압약'} / 접두사가 없으면 tag: null */
export function parseMedicationEntry(entry: string): {tag: MedFrequency | null; label: string | null; name: string} {
  const s = String(entry ?? '').trim();
  const m = s.match(/^\[(루틴|간헐)\]\s*(.*)$/);
  if (!m) return {tag: null, label: null, name: s};
  return {tag: m[1] === '루틴' ? 'routine' : 'occasional', label: m[1], name: m[2].trim()};
}

/** 건강카드에 같은 이름의 약이 이미 있는지(접두사 [루틴]/[간헐] 무시) */
export function isMedNameInCard(name: string, medications: string[]): boolean {
  const target = parseMedicationEntry(name).name;
  if (!target) return false;
  return (medications || []).some(m => parseMedicationEntry(m).name === target);
}

/** 복용약 메모 한 줄: "[복용약] 혈압약(루틴), 타이레놀(간헐)" */
export function medicationNoteLine(meds: MedSuggestion[]): string {
  const parts = (meds || []).filter(m => m && m.name).map(m => `${m.name}(${MED_FREQ_LABEL[m.frequency] ?? MED_FREQ_LABEL.routine})`);
  return parts.length ? `[복용약] ${parts.join(', ')}` : '';
}

/**
 * 기록 body 에 복용약 정보를 함께 남긴다.
 * - body 에 약 이름이 이미 자연스럽게 들어 있으면 아무것도 덧붙이지 않는다.
 * - 기존 "[복용약] ..." 줄이 있으면 새 내용으로 교체한다(빈도 토글 반영).
 */
export function appendMedicationNote(body: string | null | undefined, meds: MedSuggestion[]): string {
  const base = String(body ?? '').replace(/(^|\n)\s*\[복용약\][^\n]*/g, '').trim();
  const list = (meds || []).filter(m => m && m.name);
  if (!list.length) return base;
  const missing = list.filter(m => !base.includes(m.name));
  if (!missing.length) return base;
  const line = medicationNoteLine(missing);
  return base ? `${base}\n${line}` : line;
}
