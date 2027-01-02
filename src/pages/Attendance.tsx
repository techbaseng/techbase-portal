import { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { useOrg, useTerms } from '../data';
import { attendanceId, loadAttendance, percent } from '../attendance';
import { loadStudents } from '../students';
import { CLASS_LIST } from '../import/classes';
import { nameKey } from '../import/students';
import { parseAttendance } from '../import/attendance';
import { Msg, useAction } from '../ui';
import type { Attendance, Campus, Profile, Student, Term } from '../types';

type Draft = Record<string, boolean | undefined>;

function Mark({ v, onClick, disabled, label }: { v: boolean | undefined; onClick: () => void; disabled: boolean; label: string }) {
  return <button type="button" className={'mark ' + (v === true ? 'p' : v === false ? 'a' : '')} onClick={onClick} disabled={disabled} aria-label={`${label}: ${v === true ? 'present' : v === false ? 'absent' : 'not marked'}`}>{v === true ? '✓' : v === false ? '✗' : '–'}</button>;
}

function ImportPanel({ profile, terms, campuses, onDone }: { profile: Profile; terms: Term[]; campuses: Campus[]; onDone: () => void }) {
  const [termId, setTermId] = useState(terms[0]?.id ?? ''); const [campusId, setCampusId] = useState(campuses[0]?.id ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [plan, setPlan] = useState<null | { matched: number; unmatched: string[]; weeks: number[]; writes: { id: string; data: Omit<Attendance, 'id'>; marks: Record<string, boolean> }[] }>(null);
  const a = useAction(); const go = useAction();
  useEffect(() => { if (!termId && terms[0]) setTermId(terms[0].id); }, [terms, termId]);
  useEffect(() => { if (!campusId && campuses[0]) setCampusId(campuses[0].id); }, [campuses, campusId]);

  async function check() {
    await a.run(async () => {
      setPlan(null);
      const campus = campuses.find((c) => c.id === campusId); if (!campus || !file || !termId) throw new Error('Choose the term, campus and file first.');
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.xlsx')) throw new Error('Please use an .xlsx file.');
      const { default: readExcel } = await import('read-excel-file/browser');
      const res = (await readExcel(file)) as unknown as { sheet: string; data: unknown[][] }[];
      const sheets = Array.isArray(res) && res.length && (res[0] as { data?: unknown }).data ? res : [{ sheet: 'Sheet1', data: res as unknown as unknown[][] }];
      const parsed = sheets.map((s) => parseAttendance(s.data)).find((p) => !p.problem);
      if (!parsed) throw new Error(parseAttendance(sheets[0].data).problem ?? 'Could not read the sheet.');
      const students = (await loadStudents(profile, campus.schoolId)).filter((s) => s.campusId === campusId && s.status === 'active');
      const byName = new Map<string, Student>();
      students.forEach((s) => byName.set(nameKey(s), s));
      const existing = await loadAttendance(termId, campusId);
      const docs = new Map<string, { data: Omit<Attendance, 'id'>; marks: Record<string, boolean> }>();
      const unmatched: string[] = []; let matched = 0;
      for (const r of parsed.rows) {
        const st = byName.get(nameKey(r));
        if (!st) { unmatched.push(`${r.lastName} ${r.firstName} (row ${r.rowNo})`.trim()); continue; }
        matched++;
        for (const w of parsed.weekColumns) {
          const v = r.weeks[w]; if (v === null || v === undefined) continue;
          const id = attendanceId(termId, campusId, st.className, w);
          if (!docs.has(id)) {
            const prev = existing.find((e) => e.id === id);
            docs.set(id, { data: { termId, schoolId: campus.schoolId, campusId, className: st.className, week: String(w).padStart(2, '0'), marks: {} }, marks: { ...(prev?.marks ?? {}) } });
          }
          docs.get(id)!.marks[st.studentNo] = v;
        }
      }
      setPlan({ matched, unmatched, weeks: parsed.weekColumns, writes: [...docs.entries()].map(([id, d]) => ({ id, ...d })) });
    });
  }
  function save() {
    void go.run(async () => {
      if (!plan) return;
      for (let i = 0; i < plan.writes.length; i += 60) {
        const b = writeBatch(db);
        plan.writes.slice(i, i + 60).forEach((w) => b.set(doc(db, 'attendance', w.id), { ...w.data, marks: w.marks, updatedBy: profile.uid, updatedAt: serverTimestamp() }));
        await b.commit();
      }
      const n = plan.writes.length; setPlan(null); setFile(null); onDone();
      return `Done. ${n} class-weeks saved.`;
    });
  }
  return (
    <div className="card">
      <h2>Import weekly attendance from Excel</h2>
      <p className="muted">Works with sheets that have a Name (or Last name and First name) column and columns headed WEEK 1, WEEK 2… with 1 for present and 0 for absent. Students are matched by name to the students already in the portal, so import the class list first.</p>
      <div className="row">
        <select aria-label="Term" className="grow" value={termId} onChange={(e) => setTermId(e.target.value)}>{terms.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
        <select aria-label="Campus" className="grow" value={campusId} onChange={(e) => setCampusId(e.target.value)}>{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </div>
      <div className="row mt"><input type="file" accept=".xlsx" aria-label="Attendance file" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPlan(null); }} className="grow" /><button disabled={a.busy || !file} onClick={() => void check()}>Check file</button></div>
      {a.error && <Msg kind="err">{a.error}</Msg>}
      {plan && (
        <>
          <Msg kind="info">{plan.matched} students matched · weeks found: {plan.weeks.join(', ')} · {plan.writes.length} class-weeks will be saved. Any week already saved for these students is replaced by the file.</Msg>
          {plan.unmatched.length > 0 && <Msg kind="warn">{plan.unmatched.length} rows were not matched and will be left out: {plan.unmatched.slice(0, 8).join('; ')}{plan.unmatched.length > 8 ? '…' : ''}</Msg>}
          <div className="row mt"><button disabled={go.busy || plan.writes.length === 0} onClick={save}>{go.busy ? 'Saving…' : 'Save attendance'}</button></div>
        </>
      )}
      {go.error && <Msg kind="err">{go.error}</Msg>}{go.done && <Msg kind="ok">{go.done}</Msg>}
    </div>
  );
}

export default function AttendancePage({ profile }: { profile: Profile }) {
  const org = useOrg(profile); const { terms, error: termError } = useTerms();
  const [termId, setTermId] = useState(''); const [campusId, setCampusId] = useState(''); const [cls, setCls] = useState(''); const [week, setWeek] = useState(1);
  const [students, setStudents] = useState<Student[]>([]); const [docs, setDocs] = useState<Attendance[]>([]);
  const [draft, setDraft] = useState<Draft>({}); const [loading, setLoading] = useState(false); const [showImport, setShowImport] = useState(false);
  const save = useAction();

  const campuses = useMemo(() => org.campuses.filter((c) => c.active && (profile.role !== 'instructor' || profile.campusIds.includes(c.id))), [org.campuses, profile]);
  useEffect(() => { if (!termId && terms[0]) setTermId(terms[0].id); }, [terms, termId]);
  useEffect(() => { if (!campusId && campuses[0]) setCampusId(campuses[0].id); }, [campuses, campusId]);
  const campus = campuses.find((c) => c.id === campusId); const term = terms.find((t) => t.id === termId);
  const canMark = profile.role === 'admin' || (profile.role === 'instructor' && profile.campusIds.includes(campusId));

  useEffect(() => {
    if (!campus) return;
    setLoading(true);
    loadStudents(profile, campus.schoolId).then((all) => setStudents(all.filter((s) => s.campusId === campusId && s.status === 'active'))).catch(() => setStudents([])).finally(() => setLoading(false));
  }, [campusId, campus?.schoolId]); // eslint-disable-line react-hooks/exhaustive-deps
  const classes = useMemo(() => CLASS_LIST.filter((c) => students.some((s) => s.className === c)), [students]);
  useEffect(() => { if (!classes.includes(cls as never)) setCls(classes[0] ?? ''); }, [classes, cls]);
  const roster = useMemo(() => students.filter((s) => s.className === cls), [students, cls]);

  const reloadDocs = async () => { if (termId && campusId && cls) { try { setDocs(await loadAttendance(termId, campusId, cls)); } catch { setDocs([]); } } };
  useEffect(() => { void reloadDocs(); }, [termId, campusId, cls]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = docs.find((d) => d.week === String(week).padStart(2, '0'));
  useEffect(() => { setDraft({ ...(current?.marks ?? {}) }); save.setDone(''); save.setError(''); }, [current?.id, week, cls, campusId, termId, docs.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const cycle = (no: string) => setDraft((d) => ({ ...d, [no]: d[no] === undefined ? true : d[no] === true ? false : undefined }));
  const weeks = Array.from({ length: term?.weeks ?? 10 }, (_, i) => i + 1);
  const weekHas = (w: number) => docs.some((d) => d.week === String(w).padStart(2, '0'));

  function saveWeek() {
    void save.run(async () => {
      if (!campus || !term) return;
      const marks: Record<string, boolean> = {};
      Object.entries(draft).forEach(([k, v]) => { if (v !== undefined) marks[k] = v; });
      await setDoc(doc(db, 'attendance', attendanceId(termId, campusId, cls, week)), {
        termId, schoolId: campus.schoolId, campusId, className: cls, week: String(week).padStart(2, '0'), marks, updatedBy: profile.uid, updatedAt: serverTimestamp(),
      });
      await reloadDocs();
      return `Week ${week} saved.`;
    });
  }
  const markedCount = roster.filter((s) => draft[s.studentNo] !== undefined).length;

  return (
    <>
      <div className="row"><h1 className="grow" style={{ margin: 0 }}>Attendance</h1>
        {canMark && terms.length > 0 && <button className="ghost" onClick={() => setShowImport(!showImport)}>{showImport ? 'Close import' : 'Import from Excel'}</button>}</div>
      {(org.error || termError) && <Msg kind="err">{org.error || termError}</Msg>}
      {terms.length === 0 && <Msg kind="info">No term has been set up yet. {profile.role === 'admin' ? 'Add one on the Setup page.' : 'Ask the administrator to add the current term.'}</Msg>}
      {showImport && <div className="mt"><ImportPanel profile={profile} terms={terms} campuses={campuses} onDone={() => void reloadDocs()} /></div>}
      {terms.length > 0 && (
        <div className="card mt">
          <div className="row">
            <select aria-label="Term" className="grow" value={termId} onChange={(e) => setTermId(e.target.value)}>{terms.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
            <select aria-label="Campus" className="grow" value={campusId} onChange={(e) => setCampusId(e.target.value)}>{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <select aria-label="Class" className="grow" value={cls} onChange={(e) => setCls(e.target.value)}>{classes.map((c) => <option key={c}>{c}</option>)}</select>
          </div>
          <div className="row mt" role="group" aria-label="Week">
            {weeks.map((w) => <button key={w} type="button" className={'small ' + (w === week ? '' : 'ghost')} onClick={() => setWeek(w)} aria-pressed={w === week}>{w}{weekHas(w) ? ' ✓' : ''}</button>)}
          </div>
        </div>
      )}
      {loading && <p>Loading…</p>}
      {terms.length > 0 && !loading && roster.length === 0 && <Msg kind="info">No students found for this campus and class yet.</Msg>}
      {roster.length > 0 && (
        <div className="card">
          <h2>Week {week} · {cls}</h2>
          {canMark ? <p className="muted">Tap a student to switch between present (✓), absent (✗) and not marked (–).</p> : <p className="muted">You can view attendance but not change it.</p>}
          <div className="list">
            {roster.map((s) => (
              <div key={s.studentNo}>
                <div className="t"><b>{s.lastName} {s.firstName}</b><small>{s.studentNo}</small></div>
                <Mark v={draft[s.studentNo]} onClick={() => cycle(s.studentNo)} disabled={!canMark} label={`${s.lastName} ${s.firstName}`} />
              </div>
            ))}
          </div>
          {canMark && (
            <div className="row mt">
              <button className="ghost" type="button" onClick={() => setDraft(Object.fromEntries(roster.map((s) => [s.studentNo, true])))}>Everyone present</button>
              <button className="ghost" type="button" onClick={() => setDraft({})}>Clear</button>
              <span className="muted">{markedCount} of {roster.length} marked</span><span className="sp" />
              <button disabled={save.busy} onClick={saveWeek}>{save.busy ? 'Saving…' : `Save week ${week}`}</button>
            </div>
          )}
          {save.error && <Msg kind="err">{save.error}</Msg>}{save.done && <Msg kind="ok">{save.done}</Msg>}
        </div>
      )}
      {roster.length > 0 && term && (
        <div className="card">
          <h2>Term overview · {cls}</h2>
          <div className="tablewrap"><table className="t">
            <thead><tr><th>Student</th>{weeks.map((w) => <th key={w} className="c">{w}</th>)}<th className="n">Present</th></tr></thead>
            <tbody>
              {roster.map((s) => {
                let p = 0; let r = 0;
                const cells = weeks.map((w) => { const v = docs.find((d) => d.week === String(w).padStart(2, '0'))?.marks[s.studentNo]; if (v !== undefined) { r++; if (v) p++; } return v; });
                const pc = percent(p, r);
                return <tr key={s.studentNo}><td>{s.lastName} {s.firstName}</td>{cells.map((v, i) => <td key={i} className="c">{v === true ? '✓' : v === false ? '✗' : '·'}</td>)}<td className="n">{pc === null ? '–' : `${pc}%`}</td></tr>;
              })}
              <tr><th>Whole class</th>{weeks.map((w) => {
                const d = docs.find((x) => x.week === String(w).padStart(2, '0')); const vals = d ? roster.map((s) => d.marks[s.studentNo]).filter((v) => v !== undefined) : [];
                const pc = percent(vals.filter(Boolean).length, vals.length); return <th key={w} className="c">{pc === null ? '·' : pc + '%'}</th>;
              })}<th /></tr>
            </tbody>
          </table></div>
        </div>
      )}
    </>
  );
}
