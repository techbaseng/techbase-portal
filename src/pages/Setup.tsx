import { useEffect, useState, type FormEvent } from 'react';
import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { audit } from '../audit';
import { useOrg, useTerms } from '../data';
import { Msg, useAction } from '../ui';
import type { Billing, Profile, School, Term } from '../types';

const TERM_NAME = ['', '1st term', '2nd term', '3rd term'];

function TermRow({ t, profile, onDone }: { t: Term; profile: Profile; onDone: () => void }) {
  const [weeks, setWeeks] = useState(String(t.weeks)); const [start, setStart] = useState(t.startsOn ?? ''); const [end, setEnd] = useState(t.endsOn ?? '');
  const a = useAction();
  return (
    <div style={{ display: 'block' }}>
      <div className="row"><div className="t grow"><b>{t.label}</b></div></div>
      <div className="row mt">
        <div><label>Weeks</label><input type="number" min={1} max={20} value={weeks} onChange={(e) => setWeeks(e.target.value)} style={{ width: 90 }} /></div>
        <div><label>Starts</label><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div><label>Ends</label><input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
        <button className="small" style={{ alignSelf: 'flex-end' }} disabled={a.busy} onClick={() => void a.run(async () => {
          const b = writeBatch(db);
          const patch: Record<string, unknown> = { weeks: Number(weeks) };
          if (start) patch.startsOn = start; if (end) patch.endsOn = end;
          b.update(doc(db, 'terms', t.id), patch);
          audit(b, profile, 'term.update', 'term', t.id, `Edited ${t.label}`);
          await b.commit(); onDone(); return 'Saved.';
        })}>Save</button>
      </div>
      {a.error && <Msg kind="err">{a.error}</Msg>}{a.done && <Msg kind="ok">{a.done}</Msg>}
    </div>
  );
}

function Terms({ profile }: { profile: Profile }) {
  const { terms, error, reload } = useTerms();
  const y = new Date().getFullYear();
  const [session, setSession] = useState(`${y}/${y + 1}`); const [term, setTerm] = useState(1); const [weeks, setWeeks] = useState('10');
  const a = useAction();
  function add(e: FormEvent) {
    e.preventDefault();
    void a.run(async () => {
      if (!/^\d{4}\/\d{4}$/.test(session)) throw new Error('Write the session like 2026/2027.');
      const id = session.replace('/', '-') + '-t' + term;
      if (terms.some((t) => t.id === id)) throw new Error('That term already exists.');
      const b = writeBatch(db);
      const label = `${session} · ${TERM_NAME[term]}`;
      b.set(doc(db, 'terms', id), { label, session, term, weeks: Number(weeks), createdAt: serverTimestamp() });
      audit(b, profile, 'term.create', 'term', id, `Added ${label}`);
      await b.commit(); await reload(); return 'Term added.';
    });
  }
  return (
    <div className="card">
      <h2>Terms</h2>
      {error && <Msg kind="err">{error}</Msg>}
      <form onSubmit={add} className="row">
        <div><label htmlFor="ts">Session</label><input id="ts" value={session} onChange={(e) => setSession(e.target.value)} style={{ width: 130 }} placeholder="2026/2027" /></div>
        <div><label htmlFor="tt">Term</label><select id="tt" value={term} onChange={(e) => setTerm(Number(e.target.value))}><option value={1}>1st term</option><option value={2}>2nd term</option><option value={3}>3rd term</option></select></div>
        <div><label htmlFor="tw">Weeks</label><input id="tw" type="number" min={1} max={20} value={weeks} onChange={(e) => setWeeks(e.target.value)} style={{ width: 90 }} /></div>
        <button style={{ alignSelf: 'flex-end' }} disabled={a.busy}>Add term</button>
      </form>
      {a.error && <Msg kind="err">{a.error}</Msg>}{a.done && <Msg kind="ok">{a.done}</Msg>}
      <div className="list mt">{terms.map((t) => <TermRow key={t.id} t={t} profile={profile} onDone={() => void reload()} />)}</div>
      {terms.length === 0 && <p className="muted">No terms yet. Add the current term to start taking attendance and raising invoices.</p>}
    </div>
  );
}

function Fees({ schools, profile, onDone }: { schools: School[]; profile: Profile; onDone: () => void }) {
  return (
    <div className="card">
      <h2>Fee per student (per term)</h2>
      <p className="muted">Used when you raise an invoice. Each invoice keeps the rate it was raised at, so changing this never alters old invoices.</p>
      <div className="list">{schools.map((s) => <FeeRow key={s.id} s={s} profile={profile} onDone={onDone} />)}</div>
    </div>
  );
}
function FeeRow({ s, profile, onDone }: { s: School; profile: Profile; onDone: () => void }) {
  const [v, setV] = useState(String(s.feePerStudent ?? 8000));
  const a = useAction();
  return (
    <div>
      <div className="t"><b>{s.name}</b></div>
      <input aria-label={`Fee for ${s.name}`} type="number" min={0} step={100} value={v} onChange={(e) => setV(e.target.value)} style={{ width: 130 }} />
      <button className="small" disabled={a.busy} onClick={() => void a.run(async () => {
        const n = Number(v); if (!(n >= 0)) throw new Error('Enter a fee of 0 or more.');
        const b = writeBatch(db); b.update(doc(db, 'schools', s.id), { feePerStudent: n });
        audit(b, profile, 'school.fee', 'school', s.id, `Set fee for ${s.name} to ${n} per student`);
        await b.commit(); onDone(); return 'Saved.';
      })}>Save</button>
      {a.error && <Msg kind="err">{a.error}</Msg>}{a.done && <span className="tag good">{a.done}</span>}
    </div>
  );
}

function BillingForm() {
  const [f, setF] = useState<Billing>({ address: '', phones: '', email: '', accounts: [{ bank: '', number: '', name: 'Techbase Consultant Services' }] });
  const a = useAction();
  useEffect(() => { void getDoc(doc(db, 'settings', 'billing')).then((s) => { if (s.exists()) setF(s.data() as Billing); }).catch(() => undefined); }, []);
  const setAcc = (i: number, k: 'bank' | 'number' | 'name', v: string) => setF({ ...f, accounts: f.accounts.map((x, j) => (j === i ? { ...x, [k]: v } : x)) });
  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); void a.run(async () => {
      await setDoc(doc(db, 'settings', 'billing'), { address: f.address.trim(), phones: f.phones.trim(), email: f.email.trim(), accounts: f.accounts.filter((x) => x.number.trim()), updatedAt: serverTimestamp() });
      return 'Saved. New and existing invoices will show these details.';
    }); }}>
      <h2>Invoice details</h2>
      <p className="muted">Shown at the bottom of every invoice. Kept in your private database, not in the public code.</p>
      <label>Address</label><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} maxLength={240} />
      <label>Phone numbers</label><input value={f.phones} onChange={(e) => setF({ ...f, phones: e.target.value })} maxLength={120} />
      <label>Email</label><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} maxLength={120} />
      <h3 className="mt">Bank accounts</h3>
      {f.accounts.map((x, i) => (
        <div className="row" key={i}>
          <input className="grow" aria-label="Bank" placeholder="Bank (e.g. WEMA Bank)" value={x.bank} onChange={(e) => setAcc(i, 'bank', e.target.value)} maxLength={60} />
          <input className="grow" aria-label="Account number" placeholder="Account number" inputMode="numeric" value={x.number} onChange={(e) => setAcc(i, 'number', e.target.value)} maxLength={20} />
          <input className="grow" aria-label="Account name" placeholder="Account name" value={x.name} onChange={(e) => setAcc(i, 'name', e.target.value)} maxLength={80} />
        </div>
      ))}
      <div className="row mt">
        {f.accounts.length < 4 && <button type="button" className="ghost small" onClick={() => setF({ ...f, accounts: [...f.accounts, { bank: '', number: '', name: 'Techbase Consultant Services' }] })}>Add another account</button>}
        <button disabled={a.busy}>Save</button>
      </div>
      {a.error && <Msg kind="err">{a.error}</Msg>}{a.done && <Msg kind="ok">{a.done}</Msg>}
    </form>
  );
}

export default function Setup({ profile }: { profile: Profile }) {
  const org = useOrg(profile);
  return (
    <>
      <h1>Setup</h1>
      <Terms profile={profile} />
      <Fees schools={org.schools} profile={profile} onDone={() => void org.reload()} />
      <BillingForm />
    </>
  );
}
