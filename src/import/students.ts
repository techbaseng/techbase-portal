import { normaliseClass, type ClassName } from './classes';

export type Cell = unknown;
export type Sheet = Cell[][];
export type NameOrder = 'surname-first' | 'first-first';

export type IssueCode =
  | 'missing-class' | 'unknown-class' | 'one-word-name' | 'duplicate-in-file' | 'already-exists';

export interface ParsedStudent {
  rowNo: number;           // spreadsheet row number (1-based) for the preview
  firstName: string;
  lastName: string;
  className: ClassName | null;
  rawClass: string;
  issues: IssueCode[];
}

export interface ParseResult {
  headerRow: number | null;
  columns: { name?: number; last?: number; first?: number; cls?: number };
  students: ParsedStudent[];
  skipped: number;
  problem?: string;
}

const text = (c: Cell): string => (c === null || c === undefined ? '' : String(c).replace(/\s+/g, ' ').trim());

/** "ADEBAYO" and "adebayo" become "Adebayo". Mixed case is left as typed. */
export function cleanName(raw: string): string {
  const s = raw.replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const letters = s.replace(/[^A-Za-z]/g, '');
  if (letters && (letters === letters.toUpperCase() || letters === letters.toLowerCase())) {
    return s.toLowerCase().replace(/(^|[\s'’-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
  }
  return s;
}

const isName = (s: string) => /^(student'?s?\s*)?(full\s*)?names?$/i.test(s);
const isLast = (s: string) => /^(last\s*name|surname|family\s*name)$/i.test(s);
const isFirst = (s: string) => /^(first\s*name|given\s*name|other\s*names?)$/i.test(s);
const isClass = (s: string) => /^(class|level|grade|form)$/i.test(s);
const SKIP_ROW = /^(total|sub-?total|grand\s*total|summary|class|s\/?n|no\.?|#|name|student)(\s|:|$)/i;

export function findColumns(rows: Sheet): { headerRow: number; columns: ParseResult['columns'] } | null {
  for (let r = 0; r < Math.min(rows.length, 25); r++) {
    const columns: ParseResult['columns'] = {};
    (rows[r] ?? []).forEach((c, i) => {
      const s = text(c);
      if (!s) return;
      if (columns.name === undefined && isName(s)) columns.name = i;
      else if (columns.last === undefined && isLast(s)) columns.last = i;
      else if (columns.first === undefined && isFirst(s)) columns.first = i;
      else if (columns.cls === undefined && isClass(s)) columns.cls = i;
    });
    if (columns.name !== undefined || (columns.last !== undefined && columns.first !== undefined)) {
      return { headerRow: r, columns };
    }
  }
  return null;
}

export function parseStudents(rows: Sheet, nameOrder: NameOrder, defaultClass: ClassName | null): ParseResult {
  const found = findColumns(rows);
  if (!found) {
    return { headerRow: null, columns: {}, students: [], skipped: 0,
      problem: 'Could not find a column called Name (or Last name and First name). Check the sheet and try again.' };
  }
  const { headerRow, columns } = found;
  const students: ParsedStudent[] = [];
  let skipped = 0;
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    let first = ''; let last = ''; let shown = '';
    if (columns.last !== undefined && columns.first !== undefined) {
      last = cleanName(text(row[columns.last])); first = cleanName(text(row[columns.first])); shown = (last + ' ' + first).trim();
    } else {
      const full = cleanName(text(row[columns.name!])); shown = full;
      const t = full.split(' ').filter(Boolean);
      if (t.length === 1) { last = t[0]; }
      else if (t.length > 1) {
        if (nameOrder === 'surname-first') { last = t[0]; first = t.slice(1).join(' '); }
        else { last = t[t.length - 1]; first = t.slice(0, -1).join(' '); }
      }
    }
    const whole = (first + ' ' + last).trim();
    if (!whole || SKIP_ROW.test(shown) || /^\d+$/.test(whole) || normaliseClass(whole)) { if (whole) skipped++; continue; }
    const rawClass = columns.cls !== undefined ? text(row[columns.cls]) : '';
    let className = rawClass ? normaliseClass(rawClass) : defaultClass;
    const issues: IssueCode[] = [];
    if (!rawClass && !defaultClass) issues.push('missing-class');
    else if (rawClass && !className) issues.push('unknown-class');
    if (!first) issues.push('one-word-name');
    if (rawClass && !className && defaultClass) className = null;
    students.push({ rowNo: r + 1, firstName: first, lastName: last, className, rawClass, issues });
  }
  return { headerRow: headerRow + 1, columns, students, skipped };
}

/** Same name in any word order counts as the same person: "Ade Bola" = "Bola Ade". */
export function nameKey(s: { firstName: string; lastName: string }): string {
  return (s.firstName + ' ' + s.lastName).toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter(Boolean).sort().join(' ');
}

export function markDuplicates(list: ParsedStudent[], existingKeys: Set<string>): void {
  const seen = new Set<string>();
  for (const s of list) {
    const k = nameKey(s);
    s.issues = s.issues.filter((i) => i !== 'duplicate-in-file' && i !== 'already-exists');
    if (existingKeys.has(k)) s.issues.push('already-exists');
    else if (seen.has(k)) s.issues.push('duplicate-in-file');
    seen.add(k);
  }
}

/** Problems that stop a row being imported unless the admin fixes it. */
export const BLOCKING: IssueCode[] = ['missing-class', 'unknown-class'];
export const SKIPPED_BY_DEFAULT: IssueCode[] = ['duplicate-in-file', 'already-exists'];

export const ISSUE_TEXT: Record<IssueCode, string> = {
  'missing-class': 'No class',
  'unknown-class': 'Class not recognised',
  'one-word-name': 'Only one name',
  'duplicate-in-file': 'Repeated in this file',
  'already-exists': 'Already in the portal',
};

/** Parses a CSV file's text into rows (handles quotes and commas inside quotes). */
export function parseCsv(textIn: string): Sheet {
  const rows: Sheet = []; let row: string[] = []; let cur = ''; let q = false;
  const s = textIn.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
