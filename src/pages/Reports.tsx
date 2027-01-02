import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { collection, doc, getDocs, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { audit } from '../audit';
import { useOrg } from '../data';
import { niceDate, today } from '../fmt';
import { matchCampus, parseReports, type ParsedReport, type ReportStatus } from '../import/reports';
import { cleanName } from '../import/students';
import { Msg, useAction } from '../ui';
import type { Campus, Profile, Report } from '../types';

const STATUSES: ReportStatus[] = ['Done', 'In progress', 'Not done'];
const tone = (s: string) => (s === 'Done' ? 'good' : s === 'In progress' ? '' : 'bad');

async function loadReports(profile: Profile, campusIds: string[], schoolIds: string[]): Promise<Report[]> {
  const col = collection(db, 'reports');
  const snaps = profile.role === 'admin' ? [await getDocs(col)]
    : profile.role === 'instructor' ? await Promise.all(campusIds.map((c) => getDocs(query(col, where('campusId', '==', c)))))
      : await Promise.all(schoolIds.map((s) => getDocs(query(col, where('schoolId', '==', s)))));
  const out: Report[] = [];
  snaps.forEach((sn) => sn.forEach((d) => out.push({ id: d.id, ...(d.data() as Omit<Report, 'id'>) })));
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

function AddReport({ profile, campuses, onDone }: { profile: Profile; campuses: Campus[]; onDone: () => void }) {
  const [campusId, setCampusId] = useState(campuses[0]?.id ?? ''); const [project, setProject] = useState(''); const [status, setStatus] = useState<ReportStatus>('Done');
  const [date, setDate] = useState(today()); const [who, setWho] = useState(profile.name); const [note, setNote] = useState('');
  const a = useAction();
  useEffect(() => { if (!campusId && campuses[0]) setCampusId(campuses[0].id); }, [campuses, campusId]);
  function submit(e: FormEvent) {
    e.preventDefault();
    void a.run(async () => {
      const c = campuses.find((x) => x.id === campusId); if (!c) throw new Error('Choose a campus.');
      const b = writeBatch(db);
      const data: Record<string, unknown> = { schoolId: c.schoolId, campusId, project: project.trim(), status, instructorName: who.trim(), date, createdBy: profile.uid, createdAt: serverTimestamp() };
      if (note.trim()) data.note = note.trim();
      b.set(doc(collection(db, 'reports')), data);
      await b.commit(); setProject(''); setNote(''); onDone(); return 'Report saved.';
    });
  }
  return (
    <form className="card" onSubmit={submit}>
      <h2>New training report</h2>
      <div className="row">
        <div className="grow"><label htmlFor="rc">Campus</label><select id="rc" value={campusId} onChange={(e) => setCampusId(e.target.value)}>{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div><label htmlFor="rd">Date</label><input id="rd" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} required /></div>
      </div>
      <label htmlFor="rp">Project or topic carried out</label><input id="rp" value={project} onChange={(e) => setProject(e.target.value)} required maxLength={300} placeholder="e.g. Scratch: animate your name" />
      <div className="row">
        <div><label htmlFor="rs">Status</label><select id="rs" value={status} onChange={(e) => setStatus(e.target.value as ReportStatus)}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div className="grow"><label htmlFor="ri">Instructor</label><input id="ri" value={who} onChange={(e) => setWho(e.target.value)} required maxLength={80} readOnly={profile.role !== 'admin'} /></div>
      </div>
      <label htmlFor="rn">Note (optional)</label><input id="rn" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      {a.error && <Msg kind="err">{a.error}</Msg>}{a.done && <Msg kind="ok">{a.done}</Msg>}
      <div className="row mt"><button disabled={a.busy || !campusId}>Save report</button></div>
    </form>
  );
}

function ReportRow({ r, campusName, canEdit, onDone }: { r: Report; campusName: string; canEdit: boolean; onDone: () => void }) {
  const a = useAction();
  return (
    <div>
      <div className="t"><b>{r.project}</b><small>{campusName} · {r.instructorName} · {niceDate(r.date)}{r.note ? ' · ' + r.note : ''}</small></div>
      {canEdit ? (
        <select aria-label="Status" value={r.status} disabled={a.busy} onChange={(e) => void a.run(async () => { const b = writeBatch(db); b.update(doc(db, 'reports', r.id), { status: e.target.value }); await b.commit(); onDone(); })} style={{ width: 'auto' }}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
      ) : <span className={'tag ' + tone(r.status)}>{r.status}</span>}
      {a.error && <Msg kind="err">{a.error}</Msg>}
    </div>
  );
}

function ImportReports({ profile, campuses, onDone }: { profile: Profile; campuses: Campus[]; onDone: () => void }) {
  const [rows, setRows] = useState<ParsedReport[] | null>(null); const [map, setMap] = useState<Record<string, string>>({}); const [name, setName] = useState('');
  const [skip, setSkip] = useState<Record<number, boolean>>({});
  const a = useAction(); const go = useAction();
  async function pick(f: File | undefined) {
    if (!f) return;
    await a.run(async () => {
      setRows(null); setSkip({});
      if (!f.name.toLowerCase().endsWith('.xlsx')) throw new Error('Please use an .xlsx file.');
      const { default: readExcel } = await import('read-excel-file/browser');
      const res = (await readExcel(f)) as unknown as { sheet: string; data: unknown[][] }[];
      const sheets = Array.isArray(res) && res.length && (res[0] as { data?: unknown }).data ? res : [{ sheet: 's', data: res as unknown as unknown[][] }];
      const ok = sheets.map((s) => parseReports(s.data, today())).find((p) => !p.problem);
      if (!ok) throw new Error('Could not find the columns School, Project Carried Out and Date in any sheet.');
      const m: Record<string, string> = {};
      ok.rows.forEach((r) => { if (!(r.schoolLabel in m)) m[r.schoolLabel] = matchCampus(r.schoolLabel, campuses) ?? ''; });
      setMap(m); setRows(ok.rows); setName(f.name);
    });
  }
  const usable = (r: ParsedReport) => !skip[r.rowNo] && !!map[r.schoolLabel] && !!r.date && !r.issues.some((i) => ['no-project', 'duplicate', 'future-date'].includes(i));
  const toAdd = rows?.filter(usable) ?? [];
  function run() {
    void go.run(async () => {
      const stamp = 'imp-' + Date.now().toString(36);
      for (let i = 0; i < toAdd.length; i += 150) {
        const b = writeBatch(db);
        toAdd.slice(i, i + 150).forEach((r) => {
          const c = campuses.find((x) => x.id === map[r.schoolLabel])!;
          b.set(doc(collection(db, 'reports')), { schoolId: c.schoolId, campusId: c.id, project: r.project.slice(0, 300), status: r.status, instructorName: cleanName(r.instructorName).slice(0, 80) || 'Unknown', date: r.date, source: stamp, createdBy: profile.uid, createdAt: serverTimestamp() });
        });
        await b.commit();
      }
      const b = writeBatch(db); audit(b, profile, 'report.import', 'import', stamp, `Imported ${toAdd.length} training reports from ${name.slice(0, 100)}`); await b.commit();
      setRows(null); onDone(); return `Done. ${toAdd.length} reports added.`;
    });
  }
  return (
    <div className="card">
      <h2>Import past reports from Excel</h2>
      <p className="muted">Columns needed: School, Project Carried Out, Status, Instructor, Date. Rows with no project, a future date, a date that cannot be read, or that repeat an earlier row are left out. Check the dates in the preview: the file is read as day/month/year.</p>
      <input type="file" accept=".xlsx" aria-label="Reports file" onChange={(e) => void pick(e.target.files?.[0])} />
      {a.error && <Msg kind="err">{a.error}</Msg>}{go.error && <Msg kind="err">{go.error}</Msg>}{go.done && <Msg kind="ok">{go.done}</Msg>}
      {rows && (
        <>
          <h3 className="mt">Which campus is each school name?</h3>
          <div className="list">{Object.keys(map).map((l) => (
            <div key={l}><div className="t"><b>{l || '(blank)'}</b></div>
              <select aria-label={`Campus for ${l}`} value={map[l]} onChange={(e) => setMap({ ...map, [l]: e.target.value })} style={{ width: 'auto' }}><option value="">Leave out</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          ))}</div>
          <p className="mt"><span className="tag">{toAdd.length} will be added</span> <span className="tag off">{rows.length - toAdd.length} left out</span></p>
          <div className="tablewrap" style={{ maxHeight: 340 }}><table className="t"><thead><tr><th>Row</th><th>Date</th><th>Instructor</th><th>Project</th><th>Note</th></tr></thead><tbody>
            {rows.slice(0, 300).map((r) => (
              <tr key={r.rowNo} style={usable(r) ? undefined : { opacity: .55 }}><td>{r.rowNo}</td><td>{r.date ? niceDate(r.date) : '?'}</td><td>{r.instructorName}</td><td style={{ whiteSpace: 'normal' }}>{r.project}</td>
                <td>{r.issues.join(', ') || (!map[r.schoolLabel] ? 'no campus' : '')}</td></tr>
            ))}</tbody></table></div>
          <div className="row mt"><button disabled={go.busy || toAdd.length === 0} onClick={run}>{go.busy ? 'Saving…' : `Add ${toAdd.length} reports`}</button></div>
        </>
      )}
    </div>
  );
}

export default function Reports({ profile }: { profile: Profile }) {
  const org = useOrg(profile);
  const [list, setList] = useState<Report[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [campus, setCampus] = useState(''); const [q, setQ] = useState(''); const [show, setShow] = useState<'' | 'add' | 'import'>('');
  const campuses = useMemo(() => org.campuses.filter((c) => c.active && (profile.role !== 'instructor' || profile.campusIds.includes(c.id))), [org.campuses, profile]);
  const canAdd = profile.role === 'admin' || profile.role === 'instructor';
  async function reload() {
    setLoading(true);
    try { setList(await loadReports(profile, profile.campusIds, profile.schoolIds)); setError(''); } catch { setError('Could not load reports.'); }
    setLoading(false);
  }
  useEffect(() => { void reload(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const nameOf = (id: string) => org.campuses.find((c) => c.id === id)?.name ?? '?';
  const shown = list.filter((r) => (!campus || r.campusId === campus) && (!q.trim() || (r.project + ' ' + r.instructorName).toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <>
      <div className="row"><h1 className="grow" style={{ margin: 0 }}>Training reports</h1>
        {canAdd && <button onClick={() => setShow(show === 'add' ? '' : 'add')}>{show === 'add' ? 'Close' : 'New report'}</button>}
        {profile.role === 'admin' && <button className="ghost" onClick={() => setShow(show === 'import' ? '' : 'import')}>{show === 'import' ? 'Close import' : 'Import from Excel'}</button>}</div>
      {show === 'add' && <div className="mt"><AddReport profile={profile} campuses={campuses} onDone={() => void reload()} /></div>}
      {show === 'import' && <div className="mt"><ImportReports profile={profile} campuses={campuses} onDone={() => void reload()} /></div>}
      <div className="card mt">
        <div className="row">
          <select aria-label="Campus" className="grow" value={campus} onChange={(e) => setCampus(e.target.value)}><option value="">All campuses</option>{org.campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <input className="grow" type="search" aria-label="Search reports" placeholder="Search project or instructor" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {error && <Msg kind="err">{error}</Msg>}
      <div className="card">
        {loading ? <p>Loading…</p> : <>
          <p className="muted" style={{ marginTop: 0 }}>{shown.length} reports{shown.length > 150 ? ' (showing the latest 150)' : ''}</p>
          <div className="list">{shown.slice(0, 150).map((r) => <ReportRow key={r.id} r={r} campusName={nameOf(r.campusId)} canEdit={profile.role === 'admin' || (profile.role === 'instructor' && r.createdBy === profile.uid)} onDone={() => void reload()} />)}</div>
          {shown.length === 0 && <p className="muted">No reports yet.</p>}
        </>}
      </div>
    </>
  );
}
