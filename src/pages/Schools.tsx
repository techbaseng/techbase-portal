import { useState, type FormEvent } from 'react';
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { audit } from '../audit';
import { useOrg } from '../data';
import { Msg, useAction } from '../ui';
import type { Campus, Profile, School } from '../types';

function AddCampus({ school, profile, onDone }: { school: School; profile: Profile; onDone: () => void }) {
  const [name, setName] = useState(''); const [address, setAddress] = useState('');
  const a = useAction();
  function submit(e: FormEvent) {
    e.preventDefault();
    void a.run(async () => {
      const ref = doc(collection(db, 'campuses'));
      const b = writeBatch(db);
      b.set(ref, { schoolId: school.id, name: name.trim(), address: address.trim(), active: true, createdAt: serverTimestamp() });
      audit(b, profile, 'campus.create', 'campus', ref.id, `Added campus ${name.trim()} to ${school.name}`);
      await b.commit(); setName(''); setAddress(''); onDone();
    });
  }
  return (
    <form onSubmit={submit} className="row mt">
      <input className="grow" aria-label="Campus name" placeholder="New campus name, e.g. Ikola" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
      <input className="grow" aria-label="Campus address" placeholder="Address (optional)" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={240} />
      <button disabled={a.busy}>Add campus</button>
      {a.error && <Msg kind="err">{a.error}</Msg>}
    </form>
  );
}

function CampusRow({ c, school, profile, onDone }: { c: Campus; school: School; profile: Profile; onDone: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(c.name); const [address, setAddress] = useState(c.address ?? '');
  const a = useAction();
  const save = (patch: Partial<Campus>, summary: string) => a.run(async () => {
    const b = writeBatch(db);
    b.update(doc(db, 'campuses', c.id), patch);
    audit(b, profile, 'campus.update', 'campus', c.id, summary);
    await b.commit(); setEditing(false); onDone();
  });
  return (
    <div>
      {editing ? (
        <>
          <input className="grow" aria-label="Campus name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
          <input className="grow" aria-label="Campus address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={240} />
          <button className="small" disabled={a.busy || !name.trim()} onClick={() => void save({ name: name.trim(), address: address.trim() }, `Edited campus ${name.trim()} (${school.name})`)}>Save</button>
          <button className="ghost small" onClick={() => setEditing(false)}>Cancel</button>
        </>
      ) : (
        <>
          <div className="t"><b>{c.name}</b>{c.address && <small>{c.address}</small>}</div>
          {!c.active && <span className="tag off">Switched off</span>}
          <button className="ghost small" onClick={() => setEditing(true)}>Edit</button>
          <button className="ghost small" disabled={a.busy} onClick={() => void save({ active: !c.active }, `${c.active ? 'Switched off' : 'Switched on'} campus ${c.name} (${school.name})`)}>{c.active ? 'Switch off' : 'Switch on'}</button>
        </>
      )}
      {a.error && <Msg kind="err">{a.error}</Msg>}
    </div>
  );
}

function SchoolCard({ s, campuses, profile, onDone }: { s: School; campuses: Campus[]; profile: Profile; onDone: () => void }) {
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ name: s.name, shortName: s.shortName ?? '', address: s.address ?? '', contactName: s.contactName ?? '', contactPhone: s.contactPhone ?? '' });
  const a = useAction();
  const save = (patch: Record<string, unknown>, summary: string) => a.run(async () => {
    const b = writeBatch(db);
    b.update(doc(db, 'schools', s.id), patch);
    audit(b, profile, 'school.update', 'school', s.id, summary);
    await b.commit(); setEditing(false); onDone();
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="card">
      {editing ? (
        <>
          <label htmlFor={'sn' + s.id}>School name</label><input id={'sn' + s.id} value={f.name} onChange={set('name')} maxLength={120} />
          <label>Short name</label><input value={f.shortName} onChange={set('shortName')} maxLength={30} />
          <label>Address</label><input value={f.address} onChange={set('address')} maxLength={240} />
          <label>Contact person</label><input value={f.contactName} onChange={set('contactName')} maxLength={120} />
          <label>Contact phone</label><input value={f.contactPhone} onChange={set('contactPhone')} maxLength={30} inputMode="tel" />
          <div className="row mt">
            <button disabled={a.busy || !f.name.trim()} onClick={() => void save({ name: f.name.trim(), shortName: f.shortName.trim(), address: f.address.trim(), contactName: f.contactName.trim(), contactPhone: f.contactPhone.trim() }, `Edited school ${f.name.trim()}`)}>Save</button>
            <button className="ghost" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          <div className="row"><h2 className="grow" style={{ margin: 0 }}>{s.name}</h2>{!s.active && <span className="tag off">Switched off</span>}</div>
          <p className="muted">{[s.address, s.contactName, s.contactPhone].filter(Boolean).join(' · ') || 'No contact details yet.'}</p>
          <div className="row">
            <button className="ghost small" onClick={() => setEditing(true)}>Edit school</button>
            <button className="ghost small" disabled={a.busy} onClick={() => void save({ active: !s.active }, `${s.active ? 'Switched off' : 'Switched on'} school ${s.name}`)}>{s.active ? 'Switch off' : 'Switch on'}</button>
          </div>
        </>
      )}
      {a.error && <Msg kind="err">{a.error}</Msg>}
      <h3 className="mt">Campuses</h3>
      <div className="list">{campuses.map((c) => <CampusRow key={c.id} c={c} school={s} profile={profile} onDone={onDone} />)}</div>
      {campuses.length === 0 && <p className="muted">No campuses yet.</p>}
      <AddCampus school={s} profile={profile} onDone={onDone} />
    </div>
  );
}

export default function Schools({ profile }: { profile: Profile }) {
  const { schools, campuses, loading, error, reload } = useOrg(profile);
  const [name, setName] = useState('');
  const a = useAction();
  function add(e: FormEvent) {
    e.preventDefault();
    void a.run(async () => {
      const ref = doc(collection(db, 'schools'));
      const b = writeBatch(db);
      b.set(ref, { name: name.trim(), active: true, createdAt: serverTimestamp() });
      audit(b, profile, 'school.create', 'school', ref.id, `Added school ${name.trim()}`);
      await b.commit(); setName(''); await reload(); return 'School added. Now add its campuses below.';
    });
  }
  return (
    <>
      <h1>Schools and campuses</h1>
      <form className="card" onSubmit={add}>
        <h2>Add a school</h2>
        <div className="row">
          <input className="grow" aria-label="School name" placeholder="e.g. Baptist Model High Schools" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
          <button disabled={a.busy}>Add school</button>
        </div>
        {a.error && <Msg kind="err">{a.error}</Msg>}{a.done && <Msg kind="ok">{a.done}</Msg>}
      </form>
      {error && <Msg kind="err">{error}</Msg>}
      {loading ? <p>Loading…</p> : schools.map((s) => (
        <SchoolCard key={s.id} s={s} campuses={campuses.filter((c) => c.schoolId === s.id)} profile={profile} onDone={() => void reload()} />
      ))}
      {!loading && schools.length === 0 && <p className="muted">No schools yet.</p>}
    </>
  );
}
