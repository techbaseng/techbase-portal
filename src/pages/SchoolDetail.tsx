import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { audit } from '../audit';
import { useOrg } from '../data';
import { campusPeople, clearCampusPeople, joinWords, usesOf } from '../orgGuard';
import { Msg, useAction } from '../ui';
import { campusWord } from './Schools';
import type { Campus, Profile, School } from '../types';

const tel = (p: string) => 'tel:' + p.replace(/[^\d+]/g, '');

function Details({ c }: { c: { address?: string; contactName?: string; contactPhone?: string } }) {
  return (
    <dl className="kv">
      <div><dt>Address</dt><dd>{c.address || <i>Not added yet</i>}</dd></div>
      <div><dt>Contact person</dt><dd>{c.contactName || <i>Not added yet</i>}</dd></div>
      <div><dt>Phone</dt><dd>{c.contactPhone ? <a href={tel(c.contactPhone)}>{c.contactPhone}</a> : <i>Not added yet</i>}</dd></div>
    </dl>
  );
}

function Editing({ what, name }: { what: string; name: string }) {
  return <div className="editing"><span>Editing {what}</span><b>{name}</b></div>;
}

function Confirm({ text, yes, busy, onYes, onNo }: { text: string; yes: string; busy: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <div className="confirm" role="alertdialog">
      <p>{text}</p>
      <div className="btns"><button className="danger" disabled={busy} onClick={onYes}>{busy ? 'Deleting…' : yes}</button><button className="ghost" onClick={onNo}>Keep it</button></div>
    </div>
  );
}

function CampusCard({ c, school, profile, onDone }: { c: Campus; school: School; profile: Profile; onDone: () => void }) {
  const [mode, setMode] = useState<'view' | 'edit' | 'delete' | 'clear'>('view');
  const [counts, setCounts] = useState<{ students: number; attendance: number; reports: number } | null>(null);
  const [typed, setTyped] = useState('');
  const [cleared, setCleared] = useState('');
  const [f, setF] = useState({ name: c.name, address: c.address ?? '', contactName: c.contactName ?? '', contactPhone: c.contactPhone ?? '' });
  const a = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = (patch: Record<string, unknown>, summary: string) => a.run(async () => {
    const b = writeBatch(db);
    b.update(doc(db, 'campuses', c.id), patch);
    audit(b, profile, 'campus.update', 'campus', c.id, summary);
    await b.commit(); setMode('view'); onDone();
  });
  const remove = () => a.run(async () => {
    const used = await usesOf('campus', c.id);
    if (used.length) throw new Error(`${c.name} cannot be deleted because it still has ${joinWords(used)}. Switch it off instead, or remove those first.`);
    const b = writeBatch(db);
    b.delete(doc(db, 'campuses', c.id));
    audit(b, profile, 'campus.delete', 'campus', c.id, `Deleted campus ${c.name} (${school.name})`);
    await b.commit(); onDone();
  });
  const openClear = () => { setMode('clear'); setTyped(''); setCleared(''); setCounts(null); a.setError(''); void campusPeople(c.id).then(({ students, attendance, reports }) => setCounts({ students, attendance, reports })).catch(() => a.setError('Could not count the records. Try again.')); };
  const clear = () => a.run(async () => {
    const n = await clearCampusPeople(profile, c.id, c.name, school.name);
    setCleared(`Deleted ${n} records from ${c.name}.`); setMode('view'); onDone();
  });
  const id = 'c' + c.id;
  return (
    <article className="ccard">
      <header><h3>{c.name}</h3>{!c.active && <span className="tag off">Switched off</span>}</header>
      {mode === 'edit' ? (
        <>
          <Editing what="campus" name={c.name} />
          <label htmlFor={id + 'n'}>Campus name</label><input id={id + 'n'} value={f.name} onChange={set('name')} maxLength={120} />
          <label htmlFor={id + 'a'}>Address</label><input id={id + 'a'} value={f.address} onChange={set('address')} maxLength={240} placeholder="Street, town" />
          <label htmlFor={id + 'p'}>Contact person (principal, bursar or other)</label><input id={id + 'p'} value={f.contactName} onChange={set('contactName')} maxLength={120} placeholder="e.g. Mr Bello (Principal)" />
          <label htmlFor={id + 't'}>Contact phone</label><input id={id + 't'} value={f.contactPhone} onChange={set('contactPhone')} maxLength={30} inputMode="tel" placeholder="e.g. 0801 234 5678" />
          <div className="btns mt">
            <button disabled={a.busy || !f.name.trim()} onClick={() => void save({ name: f.name.trim(), address: f.address.trim(), contactName: f.contactName.trim(), contactPhone: f.contactPhone.trim() }, `Edited campus ${f.name.trim()} (${school.name})`)}>Save changes</button>
            <button className="ghost" onClick={() => { setMode('view'); a.setError(''); }}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          <Details c={c} />
          <div className="btns">
            <button className="ghost small" onClick={() => setMode('edit')}>Edit</button>
            <button className="ghost small" disabled={a.busy} onClick={() => void save({ active: !c.active }, `${c.active ? 'Switched off' : 'Switched on'} campus ${c.name} (${school.name})`)}>{c.active ? 'Switch off' : 'Switch on'}</button>
            <button className="ghost small danger-text" onClick={() => { setMode('delete'); a.setError(''); }}>Delete</button>
          </div>
          <div className="btns"><button className="ghost small danger-text" onClick={openClear}>Delete all students and records…</button></div>
          {cleared && <Msg kind="ok">{cleared}</Msg>}
        </>
      )}
      {mode === 'delete' && <Confirm text={`Delete the campus “${c.name}”? This cannot be undone. It only works if no students, staff or records are attached to it.`} yes="Yes, delete campus" busy={a.busy} onYes={() => void remove()} onNo={() => { setMode('view'); a.setError(''); }} />}
      {mode === 'clear' && (
        <div className="confirm" role="alertdialog">
          {counts === null ? <p>Counting…</p> : counts.students + counts.attendance + counts.reports === 0 ? <p>There are no students, attendance records or training reports in {c.name}.</p> : (
            <>
              <p><b>{counts.students}</b> students, <b>{counts.attendance}</b> attendance records and <b>{counts.reports}</b> training reports in {c.name} will be deleted for good. Fee invoices and payments are not touched.</p>
              <label htmlFor={id + 'x'}>Type the campus name to confirm: <b>{c.name}</b></label>
              <input id={id + 'x'} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
              <div className="btns"><button className="danger" disabled={a.busy || typed.trim().toLowerCase() !== c.name.trim().toLowerCase()} onClick={() => void clear()}>{a.busy ? 'Deleting…' : 'Delete everything'}</button></div>
            </>
          )}
          <div className="btns"><button className="ghost" onClick={() => { setMode('view'); a.setError(''); }}>Cancel</button></div>
        </div>
      )}
      {a.error && <Msg kind="err">{a.error}</Msg>}
    </article>
  );
}

function AddCampus({ school, profile, onDone }: { school: School; profile: Profile; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', address: '', contactName: '', contactPhone: '' });
  const a = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  function submit(e: FormEvent) {
    e.preventDefault();
    void a.run(async () => {
      const ref = doc(collection(db, 'campuses'));
      const b = writeBatch(db);
      b.set(ref, { schoolId: school.id, name: f.name.trim(), address: f.address.trim(), contactName: f.contactName.trim(), contactPhone: f.contactPhone.trim(), active: true, createdAt: serverTimestamp() });
      audit(b, profile, 'campus.create', 'campus', ref.id, `Added campus ${f.name.trim()} to ${school.name}`);
      await b.commit(); setF({ name: '', address: '', contactName: '', contactPhone: '' }); setOpen(false); onDone();
    });
  }
  if (!open) return <button className="ghost" onClick={() => setOpen(true)}>+ Add a campus</button>;
  return (
    <form className="ccard" onSubmit={submit}>
      <header><h3>New campus for {school.name}</h3></header>
      <label htmlFor="nc-n">Campus name</label><input id="nc-n" value={f.name} onChange={set('name')} required maxLength={120} placeholder="e.g. Ikola" />
      <label htmlFor="nc-a">Address</label><input id="nc-a" value={f.address} onChange={set('address')} maxLength={240} placeholder="Street, town" />
      <label htmlFor="nc-c">Contact person (principal, bursar or other)</label><input id="nc-c" value={f.contactName} onChange={set('contactName')} maxLength={120} />
      <label htmlFor="nc-p">Contact phone</label><input id="nc-p" value={f.contactPhone} onChange={set('contactPhone')} maxLength={30} inputMode="tel" />
      {a.error && <Msg kind="err">{a.error}</Msg>}
      <div className="btns mt"><button disabled={a.busy || !f.name.trim()}>Add campus</button><button type="button" className="ghost" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}

function SchoolPanel({ s, campusCount, profile, onDone }: { s: School; campusCount: number; profile: Profile; onDone: () => void }) {
  const [mode, setMode] = useState<'view' | 'edit'>('view');
  const [f, setF] = useState({ name: s.name, shortName: s.shortName ?? '', address: s.address ?? '', contactName: s.contactName ?? '', contactPhone: s.contactPhone ?? '' });
  const a = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = (patch: Record<string, unknown>, summary: string) => a.run(async () => {
    const b = writeBatch(db);
    b.update(doc(db, 'schools', s.id), patch);
    audit(b, profile, 'school.update', 'school', s.id, summary);
    await b.commit(); setMode('view'); onDone();
  });
  return (
    <section className="card mt">
      <div className="row"><h2 className="grow" style={{ margin: 0 }}>School details</h2>{mode === 'view' && <button className="ghost small" onClick={() => setMode('edit')}>Edit</button>}</div>
      {mode === 'edit' ? (
        <>
          <Editing what="school" name={s.name} />
          <label htmlFor="sd-n">School name</label><input id="sd-n" value={f.name} onChange={set('name')} maxLength={120} />
          <label htmlFor="sd-s">Short name (optional)</label><input id="sd-s" value={f.shortName} onChange={set('shortName')} maxLength={30} placeholder="e.g. BMHS" />
          <label htmlFor="sd-a">Head office address</label><input id="sd-a" value={f.address} onChange={set('address')} maxLength={240} />
          <label htmlFor="sd-c">Head contact person</label><input id="sd-c" value={f.contactName} onChange={set('contactName')} maxLength={120} />
          <label htmlFor="sd-p">Head contact phone</label><input id="sd-p" value={f.contactPhone} onChange={set('contactPhone')} maxLength={30} inputMode="tel" />
          <div className="btns mt">
            <button disabled={a.busy || !f.name.trim()} onClick={() => void save({ name: f.name.trim(), shortName: f.shortName.trim(), address: f.address.trim(), contactName: f.contactName.trim(), contactPhone: f.contactPhone.trim() }, `Edited school ${f.name.trim()}`)}>Save changes</button>
            <button className="ghost" onClick={() => { setMode('view'); a.setError(''); }}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          {s.shortName && <p className="muted" style={{ margin: '.3rem 0 0' }}>Short name: {s.shortName}</p>}
          <Details c={s} />
          <div className="btns">
            <button className="ghost small" disabled={a.busy} onClick={() => void save({ active: !s.active }, `${s.active ? 'Switched off' : 'Switched on'} school ${s.name}`)}>{s.active ? 'Switch the whole school off' : 'Switch the school on'}</button>
          </div>
          {campusCount > 1 && <p className="muted">Each campus below has its own address, contact and phone.</p>}
        </>
      )}
      {a.error && <Msg kind="err">{a.error}</Msg>}
    </section>
  );
}

function DeleteSchool({ s, campuses, profile }: { s: School; campuses: Campus[]; profile: Profile }) {
  const nav = useNavigate();
  const [ask, setAsk] = useState(false);
  const a = useAction();
  const remove = () => a.run(async () => {
    const used = await usesOf('school', s.id);
    if (used.length) throw new Error(`${s.name} cannot be deleted because it still has ${joinWords(used)}. Switch it off instead, or remove those first.`);
    const b = writeBatch(db);
    campuses.forEach((c) => b.delete(doc(db, 'campuses', c.id)));
    b.delete(doc(db, 'schools', s.id));
    audit(b, profile, 'school.delete', 'school', s.id, `Deleted school ${s.name} and its ${campusWord(campuses.length)}`);
    await b.commit(); nav('/app/schools');
  });
  return (
    <section className="card danger-zone">
      <h2>Delete this school</h2>
      <p className="muted">Removes the school and its {campusWord(campuses.length)}. Only possible when no students, staff, attendance, reports or invoices are attached. If you only want it hidden, switch it off instead.</p>
      {!ask ? <button className="ghost danger-text" onClick={() => setAsk(true)}>Delete {s.name}</button>
        : <Confirm text={`Delete “${s.name}” and all its campuses? This cannot be undone.`} yes="Yes, delete school" busy={a.busy} onYes={() => void remove()} onNo={() => { setAsk(false); a.setError(''); }} />}
      {a.error && <Msg kind="err">{a.error}</Msg>}
    </section>
  );
}

export default function SchoolDetail({ profile }: { profile: Profile }) {
  const { id } = useParams();
  const { schools, campuses, loading, error, reload } = useOrg(profile);
  if (loading) return <p>Loading…</p>;
  const s = schools.find((x) => x.id === id);
  if (!s) return <><p><Link to="/app/schools">← All schools</Link></p>{error ? <Msg kind="err">{error}</Msg> : <Msg kind="info">That school was not found. It may have been deleted.</Msg>}</>;
  const cs = campuses.filter((c) => c.schoolId === s.id);
  const done = () => void reload();
  return (
    <>
      <p style={{ margin: '0 0 .5rem' }}><Link to="/app/schools">← All schools</Link></p>
      <div className="row"><h1 className="grow" style={{ margin: 0 }}>{s.name}</h1>{!s.active && <span className="tag off">Switched off</span>}<span className="tag">{campusWord(cs.length)}</span></div>
      <SchoolPanel key={s.id + JSON.stringify([s.name, s.shortName, s.address, s.contactName, s.contactPhone])} s={s} campusCount={cs.length} profile={profile} onDone={done} />
      <h2 className="mt">{cs.length === 1 ? 'Location' : 'Campuses'}</h2>
      {cs.length === 0 && <Msg kind="info">This school has no campus yet. Students, attendance and fees are attached to campuses, so add one below.</Msg>}
      <div className="cgrid">
        {cs.map((c) => <CampusCard key={c.id + JSON.stringify([c.name, c.address, c.contactName, c.contactPhone, c.active])} c={c} school={s} profile={profile} onDone={done} />)}
      </div>
      <div className="mt"><AddCampus school={s} profile={profile} onDone={done} /></div>
      <div className="mt"><DeleteSchool s={s} campuses={cs} profile={profile} /></div>
    </>
  );
}
