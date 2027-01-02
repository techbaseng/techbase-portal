import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { audit } from '../audit';
import { useOrg } from '../data';
import { loadStudents, reserveNumbers, studentNoFor } from '../students';
import { CLASS_LIST } from '../import/classes';
import { cleanName } from '../import/students';
import { Msg, useAction } from '../ui';
import type { Campus, Profile, Student } from '../types';

function Row({ s, campusName, admin, campuses, profile, onDone }: { s: Student; campusName: string; admin: boolean; campuses: Campus[]; profile: Profile; onDone: () => void }) {
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [f, setF] = useState({ firstName: s.firstName, lastName: s.lastName, className: s.className, campusId: s.campusId });
  const a = useAction();
  const save = (patch: Record<string, unknown>, summary: string) => a.run(async () => {
    const b = writeBatch(db);
    b.update(doc(db, 'students', s.studentNo), patch);
    audit(b, profile, 'student.update', 'student', s.studentNo, summary);
    await b.commit(); setEditing(false); onDone();
  });
  const full = `${s.lastName} ${s.firstName}`.trim();
  const remove = () => a.run(async () => {
    const b = writeBatch(db);
    b.delete(doc(db, 'students', s.studentNo));
    audit(b, profile, 'student.delete', 'student', s.studentNo, `Deleted student ${s.studentNo} (${full})`);
    await b.commit(); onDone();
  });
  if (editing) {
    return (
      <div style={{ display: 'block' }}>
        <div className="row">
          <input className="grow" aria-label="Surname" value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} />
          <input className="grow" aria-label="Other names" value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} />
          <select aria-label="Class" value={f.className} onChange={(e) => setF({ ...f, className: e.target.value })} style={{ width: 'auto' }}>{CLASS_LIST.map((c) => <option key={c}>{c}</option>)}</select>
          <select aria-label="Campus" value={f.campusId} onChange={(e) => setF({ ...f, campusId: e.target.value })} style={{ width: 'auto' }}>{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </div>
        <div className="row mt">
          <button className="small" disabled={a.busy || !f.lastName.trim()} onClick={() => void save({ lastName: cleanName(f.lastName), firstName: cleanName(f.firstName), className: f.className, campusId: f.campusId }, `Edited student ${s.studentNo}`)}>Save</button>
          <button className="ghost small" onClick={() => setEditing(false)}>Cancel</button>
        </div>
        {a.error && <Msg kind="err">{a.error}</Msg>}
      </div>
    );
  }
  return (
    <div>
      <div className="t"><b>{full}</b><small>{s.studentNo} · {s.className} · {campusName}</small></div>
      {s.status === 'left' && <span className="tag off">Left</span>}
      {admin && <button className="ghost small" onClick={() => setEditing(true)}>Edit</button>}
      {admin && <button className="ghost small" disabled={a.busy} onClick={() => void save({ status: s.status === 'active' ? 'left' : 'active' }, `Marked ${s.studentNo} as ${s.status === 'active' ? 'left' : 'active'}`)}>{s.status === 'active' ? 'Mark as left' : 'Mark as active'}</button>}
      {admin && <button className="ghost small danger-text" onClick={() => setAsking(true)}>Delete</button>}
      {asking && (
        <div className="confirm" role="alertdialog" style={{ flexBasis: '100%' }}>
          <p>Delete {full} ({s.studentNo}) for good? This cannot be undone. If the child just left, use “Mark as left” instead.</p>
          <div className="btns"><button className="danger" disabled={a.busy} onClick={() => void remove()}>{a.busy ? 'Deleting…' : 'Yes, delete student'}</button><button className="ghost" onClick={() => setAsking(false)}>Keep</button></div>
        </div>
      )}
      {a.error && <Msg kind="err">{a.error}</Msg>}
    </div>
  );
}

function AddStudent({ schoolId, campuses, profile, onDone }: { schoolId: string; campuses: Campus[]; profile: Profile; onDone: () => void }) {
  const [last, setLast] = useState(''); const [first, setFirst] = useState('');
  const [cls, setCls] = useState<string>(CLASS_LIST[6]); const [campus, setCampus] = useState(campuses[0]?.id ?? '');
  const a = useAction();
  useEffect(() => { if (!campuses.some((c) => c.id === campus)) setCampus(campuses[0]?.id ?? ''); }, [campuses, campus]);
  function submit(e: FormEvent) {
    e.preventDefault();
    void a.run(async () => {
      const start = await reserveNumbers(1);
      const no = studentNoFor(start);
      const b = writeBatch(db);
      b.set(doc(db, 'students', no), { studentNo: no, schoolId, campusId: campus, firstName: cleanName(first), lastName: cleanName(last), className: cls, status: 'active', source: 'manual', createdAt: serverTimestamp() });
      audit(b, profile, 'student.create', 'student', no, `Added student ${no}`);
      await b.commit(); setLast(''); setFirst(''); onDone();
      return `Added ${no}.`;
    });
  }
  return (
    <form className="card" onSubmit={submit}>
      <h2>Add one student</h2>
      <div className="row">
        <input className="grow" aria-label="Surname" placeholder="Surname" value={last} onChange={(e) => setLast(e.target.value)} required maxLength={80} />
        <input className="grow" aria-label="Other names" placeholder="Other names" value={first} onChange={(e) => setFirst(e.target.value)} maxLength={120} />
      </div>
      <div className="row mt">
        <select aria-label="Class" value={cls} onChange={(e) => setCls(e.target.value)} style={{ width: 'auto' }}>{CLASS_LIST.map((c) => <option key={c}>{c}</option>)}</select>
        <select aria-label="Campus" value={campus} onChange={(e) => setCampus(e.target.value)} style={{ width: 'auto' }}>{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <button disabled={a.busy || !campus}>Add student</button>
      </div>
      {a.error && <Msg kind="err">{a.error}</Msg>}{a.done && <Msg kind="ok">{a.done}</Msg>}
    </form>
  );
}

export default function Students({ profile }: { profile: Profile }) {
  const org = useOrg(profile);
  const admin = profile.role === 'admin';
  const [schoolId, setSchoolId] = useState('');
  const [list, setList] = useState<Student[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [campus, setCampus] = useState(''); const [cls, setCls] = useState(''); const [status, setStatus] = useState('active'); const [q, setQ] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  useEffect(() => { if (!schoolId && org.schools.length) setSchoolId(org.schools[0].id); }, [org.schools, schoolId]);
  const reload = async () => {
    if (!schoolId) return;
    setLoading(true); setError('');
    try { setList(await loadStudents(profile, schoolId)); } catch { setError('Could not load students.'); }
    setLoading(false);
  };
  useEffect(() => { setCampus(''); void reload(); }, [schoolId]); // eslint-disable-line react-hooks/exhaustive-deps

  const campuses = org.campuses.filter((c) => c.schoolId === schoolId);
  const nameOf = (id: string) => campuses.find((c) => c.id === id)?.name ?? '?';
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return list.filter((s) => (!campus || s.campusId === campus) && (!cls || s.className === cls) && (!status || s.status === status)
      && (!t || (s.firstName + ' ' + s.lastName + ' ' + s.studentNo).toLowerCase().includes(t)));
  }, [list, campus, cls, status, q]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    list.filter((s) => s.status === 'active' && (!campus || s.campusId === campus)).forEach((s) => m.set(s.className, (m.get(s.className) ?? 0) + 1));
    return CLASS_LIST.filter((c) => m.has(c)).map((c) => [c, m.get(c)!] as const);
  }, [list, campus]);
  const activeTotal = counts.reduce((n, [, v]) => n + v, 0);

  return (
    <>
      <div className="row"><h1 className="grow" style={{ margin: 0 }}>Students</h1>
        {admin && <Link className="btn" to="/app/students/import">Import from Excel</Link>}
        {admin && <button className="ghost" onClick={() => setShowAdd(!showAdd)}>{showAdd ? 'Close' : 'Add one student'}</button>}</div>
      {org.error && <Msg kind="err">{org.error}</Msg>}
      {admin && showAdd && schoolId && <div className="mt"><AddStudent schoolId={schoolId} campuses={campuses.filter((c) => c.active)} profile={profile} onDone={() => void reload()} /></div>}
      <div className="card mt">
        <div className="row">
          {org.schools.length > 1 && <select aria-label="School" className="grow" value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>{org.schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
          <select aria-label="Campus" className="grow" value={campus} onChange={(e) => setCampus(e.target.value)}><option value="">All campuses</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select aria-label="Class" className="grow" value={cls} onChange={(e) => setCls(e.target.value)}><option value="">All classes</option>{CLASS_LIST.map((c) => <option key={c}>{c}</option>)}</select>
          <select aria-label="Status" className="grow" value={status} onChange={(e) => setStatus(e.target.value)}><option value="active">Active</option><option value="left">Left</option><option value="">All</option></select>
        </div>
        <label htmlFor="sq">Search by name or number</label>
        <input id="sq" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {counts.length > 0 && <div className="card"><div className="stat">{activeTotal}<small>Active students{campus ? ' at ' + nameOf(campus) : ''}</small></div>
        <div className="row mt">{counts.map(([c, n]) => <span className="tag" key={c}>{c}: {n}</span>)}</div></div>}
      {error && <Msg kind="err">{error}</Msg>}
      <div className="card">
        {loading ? <p>Loading…</p> : (
          <>
            <p className="muted" style={{ marginTop: 0 }}>Showing {Math.min(shown.length, 200)} of {shown.length}{shown.length > 200 ? '. Use the filters or search to narrow down.' : ''}</p>
            <div className="list">{shown.slice(0, 200).map((s) => <Row key={s.studentNo} s={s} campusName={nameOf(s.campusId)} admin={admin} campuses={campuses} profile={profile} onDone={() => void reload()} />)}</div>
            {shown.length === 0 && <p className="muted">No students match.{admin && list.length === 0 ? ' Use "Import from Excel" to add your first class list.' : ''}</p>}
          </>
        )}
      </div>
    </>
  );
}
