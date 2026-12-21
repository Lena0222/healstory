// RFC 4180 기준 CSV 내보내기·가져오기.
// - 값에 쉼표·줄바꿈·큰따옴표가 들어 있어도 항상 "..."로 감싸고 내부 "는 ""로 바꾼다.
// - UTF-8 BOM을 붙여 엑셀에서 한글이 깨지지 않게 한다.
// - 가져올 때는 줄 단위가 아니라 문자 단위로 읽어, 따옴표 안의 줄바꿈을 한 셀로 유지한다.
import type {RecordItem} from '../model';

export const CSV_COLUMNS = ['date', 'category', 'title', 'hospital', 'body', 'cost', 'planned'] as const;
export const UTF8_BOM = '\uFEFF';

export function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv(records: RecordItem[]): string {
  const header = CSV_COLUMNS.join(',');
  const rows = records.map(r => [
    r.date,
    r.category,
    r.title,
    r.hospital,
    r.body,
    r.cost,
    r.planned ? 'true' : 'false',
  ].map(csvEscape).join(','));
  return UTF8_BOM + [header, ...rows].join('\r\n');
}

export function parseCsv(text: string): string[][] {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cur);
      cur = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cur);
      cur = '';
      rows.push(row);
      row = [];
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur);
    rows.push(row);
  }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}
