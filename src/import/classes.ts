export const CLASS_LIST = [
  'Primary 1', 'Primary 2', 'Primary 3', 'Primary 4', 'Primary 5', 'Primary 6',
  'JSS1', 'JSS2', 'JSS3', 'SS1', 'SS2', 'SS3',
] as const;
export type ClassName = (typeof CLASS_LIST)[number];

/** Turns the many ways schools write a class ("JS1", "SSS 2", "J.S.S.3", "Basic 4", "Pry5") into one label. */
export function normaliseClass(raw: unknown): ClassName | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!s) return null;
  let m = s.match(/^(?:jss|jsss|js|juniorsecondary(?:school)?|junior)([1-3])[a-z]?$/);
  if (m) return ('JSS' + m[1]) as ClassName;
  m = s.match(/^(?:sss|ss|seniorsecondary(?:school)?|senior)([1-3])[a-z]?$/);
  if (m) return ('SS' + m[1]) as ClassName;
  m = s.match(/^(?:primary|pri|pry|p|grade|class)([1-6])[a-z]?$/);
  if (m) return ('Primary ' + m[1]) as ClassName;
  m = s.match(/^basic([1-9])[a-z]?$/);
  if (m) {
    const n = Number(m[1]);
    if (n <= 6) return ('Primary ' + n) as ClassName;
    return ('JSS' + (n - 6)) as ClassName;
  }
  return null;
}
