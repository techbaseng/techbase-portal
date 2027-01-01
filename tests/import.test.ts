import { describe, expect, it } from 'vitest';
import { normaliseClass } from '../src/import/classes';
import { cleanName, markDuplicates, nameKey, parseCsv, parseStudents } from '../src/import/students';

describe('normaliseClass', () => {
  it.each([
    ['JSS1', 'JSS1'], ['JS1', 'JSS1'], ['js 2', 'JSS2'], ['J.S.S. 3', 'JSS3'], ['Junior Secondary 1', 'JSS1'],
    ['SS1', 'SS1'], ['SSS1', 'SS1'], ['sss 2', 'SS2'], ['SS 3', 'SS3'], ['SS2A', 'SS2'],
    ['Primary 5', 'Primary 5'], ['Pry 4', 'Primary 4'], ['P6', 'Primary 6'], ['Basic 3', 'Primary 3'], ['Basic 7', 'JSS1'], ['Basic 9', 'JSS3'],
  ])('%s -> %s', (raw, want) => expect(normaliseClass(raw)).toBe(want));
  it.each(['', 'JSS4', 'SS0', 'Teacher', null, undefined, 'Nursery'])('rejects %s', (raw) => expect(normaliseClass(raw)).toBeNull());
});

describe('cleanName', () => {
  it('fixes capitals but leaves mixed case alone', () => {
    expect(cleanName('  ADEBAYO   Tunde ')).toBe('ADEBAYO Tunde');
    expect(cleanName('ADEBAYO TUNDE')).toBe('Adebayo Tunde');
    expect(cleanName("o'neil-smith")).toBe("O'Neil-Smith");
    expect(cleanName('')).toBe('');
  });
});

// Shaped like the Ikola attendance sheet: title rows, merged cells, LASTNAME/FIRSTNAME/CLASS, weekly 1/0 columns, a summary table.
const ikola = [
  ['BAPTIST MODEL HIGH SCHOOL, IKOLA', null, null, null, null],
  [null, null, null, null, null],
  ['S/N', 'LASTNAME', 'FIRSTNAME', 'CLASS', 'WEEK 1', 'WEEK 2'],
  [1, 'ADE', 'Bola ', 'JSS1', 1, 0],
  [2, 'Okoro', 'Chidi', 'SSS1', 1, 1],
  [3, 'Musa', 'Aisha', 'JS2', 1, null],
  [4, 'Eze', 'Kemi', 'SS 2', null, null],
  [null, null, null, null, null, null],
  [null, 'TOTAL', null, null, 3, 1],
  [null, 'JSS1', null, null, 31, null],
];
describe('parseStudents with separate columns', () => {
  const r = parseStudents(ikola, 'surname-first', null);
  it('finds the header and columns', () => { expect(r.headerRow).toBe(3); expect(r.columns).toMatchObject({ last: 1, first: 2, cls: 3 }); });
  it('reads four students and skips totals', () => {
    expect(r.students.map((s) => [s.lastName, s.firstName, s.className])).toEqual([
      ['Ade', 'Bola', 'JSS1'], ['Okoro', 'Chidi', 'SS1'], ['Musa', 'Aisha', 'JSS2'], ['Eze', 'Kemi', 'SS2'],
    ]);
    expect(r.skipped).toBeGreaterThan(0);
  });
});

// Shaped like the Ijegun sheet: single "Student Name" column and Class.
const ijegun = [
  ['S/N', 'Student Name', 'Class'],
  [1, 'ADEYEMI OLU TUNDE', 'JSS2'],
  [2, 'Bello Zainab', 'SS1'],
  [3, 'Cole', 'SS2'],
  [4, 'Dada Femi', 'Form 9'],
  [5, 'Dada Femi', 'SS1'],
];
describe('parseStudents with one name column', () => {
  it('splits surname first', () => {
    const r = parseStudents(ijegun, 'surname-first', null);
    expect(r.students[0]).toMatchObject({ lastName: 'Adeyemi', firstName: 'Olu Tunde' });
    expect(r.students[1]).toMatchObject({ lastName: 'Bello', firstName: 'Zainab' });
  });
  it('splits first name first', () => {
    const r = parseStudents(ijegun, 'first-first', null);
    expect(r.students[0]).toMatchObject({ lastName: 'Tunde', firstName: 'Adeyemi Olu' });
  });
  it('flags one-word names and unknown classes', () => {
    const r = parseStudents(ijegun, 'surname-first', null);
    expect(r.students[2].issues).toContain('one-word-name');
    expect(r.students[3].issues).toContain('unknown-class');
  });
  it('flags duplicates in the file and in the portal, in any word order', () => {
    const r = parseStudents(ijegun, 'surname-first', null);
    markDuplicates(r.students, new Set([nameKey({ firstName: 'Zainab', lastName: 'Bello' }), nameKey({ firstName: 'Bello', lastName: 'Zainab' })]));
    expect(r.students[1].issues).toContain('already-exists');
    expect(r.students[4].issues).toContain('duplicate-in-file');
    expect(r.students[3].issues).not.toContain('duplicate-in-file');
  });
});

describe('class column missing', () => {
  const rows = [['Name'], ['Ayo Ade'], ['Bisi Eze']];
  it('flags every row without a default class', () => {
    expect(parseStudents(rows, 'surname-first', null).students.every((s) => s.issues.includes('missing-class'))).toBe(true);
  });
  it('uses the chosen default class', () => {
    const r = parseStudents(rows, 'surname-first', 'JSS3');
    expect(r.students.every((s) => s.className === 'JSS3' && s.issues.length === 0)).toBe(true);
  });
});

describe('bad files', () => {
  it('explains when no name column exists', () => {
    const r = parseStudents([['Item', 'Price'], ['Pen', 5]], 'surname-first', null);
    expect(r.problem).toMatch(/column called Name/);
  });
});

describe('parseCsv', () => {
  it('handles quotes, commas and Windows line endings', () => {
    expect(parseCsv('Name,Class\r\n"Ade, Bola",JSS1\r\nEze Kemi,SS2\r\n')).toEqual([['Name', 'Class'], ['Ade, Bola', 'JSS1'], ['Eze Kemi', 'SS2']]);
  });
});
