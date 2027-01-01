import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, doc, getDocs, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { audit } from '../audit';
import { useOrg } from '../data';
import { reserveNumbers, studentNoFor } from '../students';
import { CLASS_LIST, type ClassName } from '../import/classes';
import {
  BLOCKING, ISSUE_TEXT, SKIPPED_BY_DEFAULT, markDuplicates, nameKey, parseCsv, parseStudents,
  type NameOrder, type ParsedStudent, type Sheet,
} from '../import/students';
import { Msg, useAction } from '../ui';
import type { Profile } from '../types';

interface NamedSheet { name: string; rows: Sheet }

async function readFile(file: File): Promise<NamedSheet[]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv')) return [{ name: 'CSV', rows: parseCsv(await file.text()) }];
  if (lower.endsWith('.xlsx')) {
    const { default: readExcel } = await import('read-excel-file/browser');
    const res = (await readExcel(file)) as unknown;
    if (Array.isArray(res) && res.length && typeof res[0] === 'object' && res[0] !== null && 'data' in (res[0] as object)) {
      return (res as { sheet: string; data: Sheet }[]).map((s) => ({ name: s.sheet, rows: s.data }));
    }
    return [{ name: 'Sheet 1', rows: res as Sheet }];
  }
  throw new Error('Please choose an .xlsx or .csv file. (Old .xls files: open in Excel and Save As .xlsx.)');
}

export default function ImportStudents({ profile }: { profile: Profile }) {
  const org = useOrg(profile);
  const [schoolId, setSchoolId] = useState(''); const [campusId, setCampusId] = useState('');
  const [fileName, setFileName] = useState(''); const [sheets, setSheets] = useState<NamedSheet[]>([]); const [sheetIdx, setSheetIdx] = useState(0);
  const [order, setOrder] = useState<NameOrder>('surname-first'); const [defClass, setDefClass] = useState<ClassName | ''>('');
  const [existing, setExisting] = useState<Set<string>>(new Set());
  const [fix, setFix] = useState<Record<number, ClassName>>({}); const [off, setOff] = useState<Record<number, boolean>>({}); const [on, setOn] = useState<Record<number, boolean>>({});
  const load = useAction(); const go = useAction();
  const [result, setResult] = useState('');

  const campuses = org.campuses.filter((c) => c.schoolId === schoolId && c.active);
  const parsed = useMemo(() => {
    const sh = sheets[sheetIdx]; if (!sh) return null;
    const r = parseStudents(sh.rows, order, defClass || null);
    r.students.forEach((s) => { const f = fix[s.rowNo]; if (f) { s.className = f; s.issues = s.issues.filter((i) => i !== 'missing-class' && i !== 'unknown-class'); } });
    markDuplicates(r.students, existing);
    return r;
  }, [sheets, sheetIdx, order, defClass, existing, fix]);

  const included = (s: ParsedStudent) => {
    if (s.issues.some((i) => BLOCKING.includes(i)) || !s.className) return false;
    if (on[s.rowNo] !== undefined) return on[s.rowNo];
    if (off[s.rowNo]) return false;
    return !s.issues.some((i) => SKIPPED_BY_DEFAULT.includes(i));
  };
  const toAdd = parsed?.students.filter(included) ?? [];
  const blocked = parsed?.students.filter((s) => s.issues.some((i) => BLOCKING.includes(i))) ?? [];

  async function pick(file: File | undefined) {
    if (!file) return;
    setResult(''); setFix({}); setOff({}); setOn({});
    await load.run(async () => {
      const s = await readFile(file);
      setSheets(s); setFileName(file.name);
      let idx = s.findIndex((x) => !parseStudents(x.rows, 'surname-first', null).problem);
      if (idx < 0) idx = 0;
      setSheetIdx(idx);
    });
  }
  async function chooseCampus(id: string) {
    setCampusId(id); setExisting(new Set());
    if (!id) return;
    const snap = await getDocs(query(collection(db, 'students'), where('campusId', '==', id)));
    setExisting(new Set(snap.docs.map((d) => nameKey(d.data() as { firstName: string; lastName: string }))));
  }
  function run() {
    void go.run(async () => {
      if (!parsed || !campusId || toAdd.length === 0) return;
      if (toAdd.length > 590) throw new Error('Too many rows at once. Import 590 or fewer at a time.');
      const start = await reserveNumbers(toAdd.length);
      const stamp = 'imp-' + Date.now().toString(36);
      for (let i = 0; i < toAdd.length; i += 200) {
        const b = writeBatch(db);
        toAdd.slice(i, i + 200).forEach((s, j) => {
          const no = studentNoFor(start + i + j);
          b.set(doc(db, 'students', no), { studentNo: no, schoolId, campusId, firstName: s.firstName, lastName: s.lastName, className: s.className, status: 'active', source: stamp, createdAt: serverTimestamp() });
        });
        await b.commit();
      }
      const skipped = (parsed.students.length) - toAdd.length;
      const b = writeBatch(db);
      b.set(doc(collection(db, 'imports')), { fileName, schoolId, campusId, total: parsed.students.length, added: toAdd.length, skipped, createdBy: profile.uid, createdAt: serverTimestamp() });
      audit(b, profile, 'student.import', 'import', stamp, `Imported ${toAdd.length} students from ${fileName.slice(0, 120)}`);
      await b.commit();
      setResult(`Done. ${toAdd.length} students added (${studentNoFor(start)} to ${studentNoFor(start + toAdd.length - 1)}), ${skipped} left out.`);
      setSheets([]); setFileName('');
    });
  }

  return (
    <>
      <p><Link to="/app/students">← Students</Link></p>
      <h1>Import students from Excel</h1>
      <p className="muted">Choose the school and campus, pick your file, then check the preview. Nothing is saved until you press the final button. Names are never uploaded anywhere except your own portal.</p>
      {result && <Msg kind="ok">{result} <Link to="/app/students">See the list</Link></Msg>}
      <div className="card">
        <h2>1. Where do these students go?</h2>
        <div className="row">
          <select aria-label="School" className="grow" value={schoolId} onChange={(e) => { setSchoolId(e.target.value); void chooseCampus(''); }}><option value="">Choose school…</option>{org.schools.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <select aria-label="Campus" className="grow" value={campusId} onChange={(e) => void chooseCampus(e.target.value)} disabled={!schoolId}><option value="">Choose campus…</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </div>
        {schoolId && campuses.length === 0 && <Msg kind="info">This school has no campuses yet. Add one on the Schools page first.</Msg>}
      </div>
      <div className="card">
        <h2>2. Choose your file</h2>
        <input type="file" accept=".xlsx,.csv" disabled={!campusId} onChange={(e) => void pick(e.target.files?.[0])} aria-label="Spreadsheet file" />
        {load.busy && <p>Reading…</p>}{load.error && <Msg kind="err">{load.error}</Msg>}
        <p className="muted">Use the class list with a Name column (or Last name and First name) and a Class column. Attendance sheets work too. Only names and classes are read.</p>
      </div>
      {parsed && (
        <div className="card">
          <h2>3. Check the preview</h2>
          {sheets.length > 1 && <><label htmlFor="sh">Sheet in the workbook</label><select id="sh" value={sheetIdx} onChange={(e) => { setSheetIdx(Number(e.target.value)); setFix({}); setOff({}); setOn({}); }}>{sheets.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}</select></>}
          {parsed.problem ? <Msg kind="err">{parsed.problem}</Msg> : (
            <>
              <div className="row mt">
                {parsed.columns.name !== undefined && <div className="grow"><label htmlFor="no">Names are written as</label><select id="no" value={order} onChange={(e) => setOrder(e.target.value as NameOrder)}><option value="surname-first">Surname first (Ade Bola)</option><option value="first-first">First name first (Bola Ade)</option></select></div>}
                {parsed.columns.cls === undefined && <div className="grow"><label htmlFor="dc">No class column. Use this class for all</label><select id="dc" value={defClass} onChange={(e) => setDefClass(e.target.value as ClassName | '')}><option value="">Choose…</option>{CLASS_LIST.map((c) => <option key={c}>{c}</option>)}</select></div>}
              </div>
              <p className="mt"><span className="tag">{toAdd.length} will be added</span> {blocked.length > 0 && <span className="tag off">{blocked.length} need a class</span>} <span className="tag off">{parsed.students.length - toAdd.length - blocked.length} left out</span> <span className="muted">· {parsed.skipped} total or title rows ignored</span></p>
              <div className="list">
                {parsed.students.map((s) => {
                  const bad = s.issues.some((i) => BLOCKING.includes(i));
                  return (
                    <div key={s.rowNo}>
                      <input type="checkbox" aria-label={`Include row ${s.rowNo}`} style={{ width: 'auto', minHeight: 0 }} checked={included(s)} disabled={bad}
                        onChange={(e) => { setOn({ ...on, [s.rowNo]: e.target.checked }); setOff({ ...off, [s.rowNo]: !e.target.checked }); }} />
                      <div className="t"><b>{s.lastName} {s.firstName}</b><small>Row {s.rowNo}{s.rawClass && ` · "${s.rawClass}"`}</small></div>
                      {s.issues.map((i) => <span key={i} className={'tag ' + (BLOCKING.includes(i) ? 'off' : '')}>{ISSUE_TEXT[i]}</span>)}
                      {bad ? <select aria-label={`Class for row ${s.rowNo}`} value="" onChange={(e) => setFix({ ...fix, [s.rowNo]: e.target.value as ClassName })} style={{ width: 'auto' }}><option value="">Pick class…</option>{CLASS_LIST.map((c) => <option key={c}>{c}</option>)}</select> : <span className="tag">{s.className}</span>}
                    </div>
                  );
                })}
              </div>
              {go.error && <Msg kind="err">{go.error}</Msg>}
              <div className="row mt"><button disabled={go.busy || toAdd.length === 0} onClick={run}>{go.busy ? 'Saving… please wait' : `Add ${toAdd.length} students`}</button></div>
              {blocked.length > 0 && <p className="muted">Rows that need a class are not added until you pick one. Or just leave them out.</p>}
            </>
          )}
        </div>
      )}
    </>
  );
}
