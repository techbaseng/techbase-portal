import { toIsoDate } from '../fmt';
import { cleanName, type Sheet } from './students';

export type ReportStatus = 'Done' | 'In progress' | 'Not done';
export interface ParsedReport {
  rowNo: number; schoolLabel: string; project: string; status: ReportStatus; instructorName: string;
  date: string | null; issues: ('no-date' | 'future-date' | 'no-project' | 'duplicate')[];
}
export interface ReportParse { rows: ParsedReport[]; problem?: string }

const text = (c: unknown) => (c === null || c === undefined ? '' : String(c).replace(/\s+/g, ' ').trim());
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function normaliseStatus(v: unknown): ReportStatus {
  const s = text(v).toLowerCase();
  if (/^(done|complete|completed|finished|yes)$/.test(s)) return 'Done';
  if (/progress|ongoing|partial|started/.test(s)) return 'In progress';
  if (!s) return 'Done';
  return 'Not done';
}

export function parseReports(rows: Sheet, todayIso: string): ReportParse {
  let hr = -1; const col: Record<string, number> = {};
  for (let r = 0; r < Math.min(rows.length, 20) && hr < 0; r++) {
    const c: Record<string, number> = {};
    (rows[r] ?? []).forEach((cell, i) => {
      const s = text(cell).toLowerCase();
      if (/^school/.test(s)) c.school = i;
      else if (/^(project|topic|activity)/.test(s)) c.project = i;
      else if (/^status/.test(s)) c.status = i;
      else if (/^(instructor|teacher|facilitator)/.test(s)) c.instructor = i;
      else if (/^date/.test(s)) c.date = i;
    });
    if (c.school !== undefined && c.project !== undefined && c.date !== undefined) { hr = r; Object.assign(col, c); }
  }
  if (hr < 0) return { rows: [], problem: 'Could not find the columns School, Project Carried Out and Date.' };
  const out: ParsedReport[] = []; const seen = new Set<string>();
  for (let r = hr + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const school = text(row[col.school]); const project = text(row[col.project]);
    if (!school && !project) continue;
    const date = toIsoDate(row[col.date]);
    const instructorName = cleanName(text(col.instructor !== undefined ? row[col.instructor] : '')) || 'Unknown';
    const issues: ParsedReport['issues'] = [];
    if (!project) issues.push('no-project');
    if (!date) issues.push('no-date'); else if (date > todayIso) issues.push('future-date');
    const key = [norm(school), norm(project), date, norm(instructorName)].join('|');
    if (seen.has(key)) issues.push('duplicate'); seen.add(key);
    out.push({ rowNo: r + 1, schoolLabel: school, project, status: normaliseStatus(col.status !== undefined ? row[col.status] : ''), instructorName, date, issues });
  }
  return { rows: out };
}

/** Picks the campus whose name appears in the sheet's school label ("BMHS Ikola" -> Ikola). Null if none or more than one. */
export function matchCampus(label: string, campuses: { id: string; name: string }[]): string | null {
  const l = norm(label);
  const hits = campuses.filter((c) => norm(c.name) && l.includes(norm(c.name)));
  return hits.length === 1 ? hits[0].id : null;
}
