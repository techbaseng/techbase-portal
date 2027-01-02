import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { audit } from '../audit';
import { useOrg } from '../data';
import { Msg, useAction } from '../ui';
import type { Profile } from '../types';

export const campusWord = (n: number) => (n === 1 ? '1 location' : `${n} campuses`);

function AddSchool({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', kind: 'one' as 'one' | 'many', address: '', contactName: '', contactPhone: '' });
  const a = useAction();
  const set = (k: 'name' | 'address' | 'contactName' | 'contactPhone') => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  function submit(e: FormEvent) {
    e.preventDefault();
    void a.run(async () => {
      const name = f.name.trim();
      const sRef = doc(collection(db, 'schools'));
      const b = writeBatch(db);
      const school: Record<string, unknown> = { name, active: true, createdAt: serverTimestamp() };
      if (f.kind === 'one') {
        // A school with a single location gets its one campus straight away, so students can be added at once.
        Object.assign(school, { address: f.address.trim(), contactName: f.contactName.trim(), contactPhone: f.contactPhone.trim() });
        const cRef = doc(collection(db, 'campuses'));
        b.set(sRef, school);
        b.set(cRef, { schoolId: sRef.id, name, address: f.address.trim(), contactName: f.contactName.trim(), contactPhone: f.contactPhone.trim(), active: true, createdAt: serverTimestamp() });
        audit(b, profile, 'school.create', 'school', sRef.id, `Added school ${name} with one location`);
      } else {
        b.set(sRef, school);
        audit(b, profile, 'school.create', 'school', sRef.id, `Added school ${name} (several campuses)`);
      }
      await b.commit();
      nav('/app/schools/' + sRef.id);
    });
  }
  return (
    <form className="card" onSubmit={submit}>
      <h2>Add a school</h2>
      <label htmlFor="as-name">School name</label>
      <input id="as-name" placeholder="e.g. Titilope Nursery and Primary School" value={f.name} onChange={set('name')} required maxLength={120} />
      <fieldset className="choice">
        <legend>Where does it teach?</legend>
        <label className={f.kind === 'one' ? 'on' : ''}><input type="radio" name="kind" checked={f.kind === 'one'} onChange={() => setF({ ...f, kind: 'one' })} />
          <span><b>One location</b><small>A single school site with its own students.</small></span></label>
        <label className={f.kind === 'many' ? 'on' : ''}><input type="radio" name="kind" checked={f.kind === 'many'} onChange={() => setF({ ...f, kind: 'many' })} />
          <span><b>Several campuses</b><small>Like Baptist Model High Schools: each campus has its own address, contact, students and staff.</small></span></label>
      </fieldset>
      {f.kind === 'one' ? (
        <>
          <label htmlFor="as-addr">Address</label>
          <input id="as-addr" value={f.address} onChange={set('address')} maxLength={240} placeholder="Street, town" />
          <label htmlFor="as-cn">Contact person</label>
          <input id="as-cn" value={f.contactName} onChange={set('contactName')} maxLength={120} placeholder="e.g. Mrs Adeyemi (Head teacher)" />
          <label htmlFor="as-cp">Contact phone</label>
          <input id="as-cp" value={f.contactPhone} onChange={set('contactPhone')} maxLength={30} inputMode="tel" placeholder="e.g. 0801 234 5678" />
        </>
      ) : <p className="muted">You will add the campuses on the next screen.</p>}
      {a.error && <Msg kind="err">{a.error}</Msg>}
      <div className="btns mt"><button disabled={a.busy || !f.name.trim()}>{a.busy ? 'Saving…' : 'Add school'}</button><button type="button" className="ghost" onClick={onClose}>Cancel</button></div>
    </form>
  );
}

export default function Schools({ profile }: { profile: Profile }) {
  const { schools, campuses, loading, error } = useOrg(profile);
  const [adding, setAdding] = useState(false);
  return (
    <>
      <div className="row"><h1 className="grow" style={{ margin: 0 }}>Schools</h1>{!adding && <button onClick={() => setAdding(true)}>Add a school</button>}</div>
      <p className="muted">Open a school to see and edit its campuses, contacts and addresses. Students, staff, attendance and fees all belong to a campus.</p>
      {adding && <AddSchool profile={profile} onClose={() => setAdding(false)} />}
      {error && <Msg kind="err">{error}</Msg>}
      {loading ? <p>Loading…</p> : (
        <div className="sgrid">
          {schools.map((s) => {
            const cs = campuses.filter((c) => c.schoolId === s.id);
            return (
              <Link key={s.id} to={'/app/schools/' + s.id} className="scard">
                <div className="row"><h2 className="grow">{s.name}</h2>{!s.active && <span className="tag off">Switched off</span>}</div>
                <div className="chips"><span className="tag">{campusWord(cs.length)}</span></div>
                <ul className="mini">{cs.slice(0, 4).map((c) => <li key={c.id}>{c.name}{!c.active && ' (off)'}</li>)}{cs.length > 4 && <li>and {cs.length - 4} more</li>}</ul>
                {cs.length === 0 && <p className="muted">No campus yet. Open to add one.</p>}
                <span className="more">Open school →</span>
              </Link>
            );
          })}
        </div>
      )}
      {!loading && schools.length === 0 && <p className="muted">No schools yet. Tap “Add a school” to start.</p>}
    </>
  );
}
