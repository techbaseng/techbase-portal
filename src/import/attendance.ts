import { normaliseClass, type ClassName } from './classes';
import { cleanName, findColumns, type Sheet } from './students';

export interface AttendanceRow {
  rowNo: number; firstName: string; lastName: string; className: ClassName | null;
  weeks: Record<number, boolean | null>; // true present, false absent, null not recorded
}
export interface AttendanceParse { rows: AttendanceRow[]; weekColumns: number[]; problem?: string }

const text = (c: unknown) => (c === null || c === undefined ? '' : String(c).replace(/\s+/g, ' ').trim());

/** 1, "1", "P", "present", true mean present. 0, "0", "A", "absent", false mean absent. Blank means not recorded. */
export function markValue(v: unknown): boolean | null {
  if (v === true) return true;
  if (v === false) return false;
  if (typeof v === 'number') return v === 1 ? true : v === 0 ? false : null;
  const s = text(v).toLowerCase();
  if (['1', 'p', 'present', 'y', 'yes', '✓', '✔'].includes(s)) return true;
  if (['0', 'a', 'absent', 'n', 'no', 'x', '✗'].includes(s)) return false;
  return null;
}

export function parseAttendance(rows: Sheet, maxWeek = 20): AttendanceParse {
  const found = findColumns(rows);
  if (!found) return { rows: [], weekColumns: [], problem: 'Could not find a Name column (or Last name and First name).' };
  const { headerRow, columns } = found;
  const weekCol = new Map<number, number>();
  (rows[headerRow] ?? []).forEach((c, i) => {
    const m = /^(?:week|wk|w)\s*0*(\d{1,2})$/i.exec(text(c));
    if (m && +m[1] >= 1 && +m[1] <= maxWeek && !weekCol.has(+m[1])) weekCol.set(+m[1], i);
  });
  if (weekCol.size === 0) return { rows: [], weekColumns: [], problem: 'Could not find week columns such as "WEEK 1", "WEEK 2".' };
  const out: AttendanceRow[] = [];
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    let first = ''; let last = '';
    if (columns.last !== undefined && columns.first !== undefined) { last = cleanName(text(row[columns.last])); first = cleanName(text(row[columns.first])); }
    else { const t = cleanName(text(row[columns.name!])).split(' ').filter(Boolean); last = t[0] ?? ''; first = t.slice(1).join(' '); }
    const whole = (first + ' ' + last).trim();
    if (!whole || /^(total|sub-?total|grand|summary|class|s\/?n|no\.?|#|name|student)(\s|:|$)/i.test(whole) || /^\d+$/.test(whole) || normaliseClass(whole)) continue;
    const weeks: Record<number, boolean | null> = {};
    weekCol.forEach((col, w) => { weeks[w] = markValue(row[col]); });
    out.push({ rowNo: r + 1, firstName: first, lastName: last, className: columns.cls !== undefined ? normaliseClass(text(row[columns.cls])) : null, weeks });
  }
  return { rows: out, weekColumns: [...weekCol.keys()].sort((a, b) => a - b) };
}
