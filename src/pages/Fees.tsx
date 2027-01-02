import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { doc, getDoc, runTransaction, serverTimestamp, setDoc, collection } from 'firebase/firestore';
import { db } from '../firebase';
import { useOrg, useTerms } from '../data';
import { balanceOf, invoiceNoFor, latestOpenPerCampus, loadInvoices, loadPayments, paidOf } from '../billing';
import { naira, niceDate, today } from '../fmt';
import { loadStudents } from '../students';
import { Msg, useAction } from '../ui';
import type { Invoice, Payment, Profile } from '../types';

function NewInvoice({ profile, invoices, payments, onDone }: { profile: Profile; invoices: Invoice[]; payments: Payment[]; onDone: () => void }) {
  const org = useOrg(profile); const { terms } = useTerms();
  const [schoolId, setSchoolId] = useState(''); const [campusId, setCampusId] = useState(''); const [termId, setTermId] = useState('');
  const [issued, setIssued] = useState(today()); const [count, setCount] = useState('0'); const [rate, setRate] = useState('8000'); const [bf, setBf] = useState('0'); const [note, setNote] = useState('');
  const [needStart, setNeedStart] = useState(false); const [start, setStart] = useState('2010');
  const a = useAction();
  useEffect(() => { if (!termId && terms[0]) setTermId(terms[0].id); }, [terms, termId]);
  useEffect(() => { getDoc(doc(db, 'counters', 'invoices')).then((s) => setNeedStart(!s.exists())).catch(() => undefined); }, []);
  const campuses = org.campuses.filter((c) => c.schoolId === schoolId && c.active);
  useEffect(() => {
    const s = org.schools.find((x) => x.id === schoolId); setRate(String(s?.feePerStudent ?? 8000)); setCampusId('');
  }, [schoolId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!campusId) return;
    const prev = latestOpenPerCampus(invoices).find((i) => i.campusId === campusId);
    setBf(String(prev ? Math.max(0, balanceOf(prev, payments)) : 0));
    loadStudents(profile, schoolId).then((all) => setCount(String(all.filter((s) => s.campusId === campusId && s.status === 'active').length))).catch(() => undefined);
  }, [campusId]); // eslint-disable-line react-hooks/exhaustive-deps

  function submit(e: FormEvent) {
    e.preventDefault();
    void a.run(async () => {
      const n = Number(count); const r = Number(rate); const b = Number(bf);
      if (!Number.isInteger(n) || n < 0) throw new Error('Number of students must be a whole number.');
      if (!(r >= 0)) throw new Error('Enter the fee per student.');
      if (!Number.isFinite(b)) throw new Error('Enter the balance brought forward (0 if none).');
      const counter = doc(db, 'counters', 'invoices');
      if (needStart) { const st = Number(start); if (!Number.isInteger(st) || st < 1) throw new Error('Enter the first invoice number.'); await setDoc(counter, { next: st }); setNeedStart(false); }
      let made = '';
      await runTransaction(db, async (tx) => {
        const cur = await tx.get(counter); const no = (cur.data()?.next as number) ?? 1; made = invoiceNoFor(no);
        tx.update(counter, { next: no + 1 });
        const data: Record<string, unknown> = { invoiceNo: made, schoolId, campusId, termId, issuedOn: issued, studentCount: n, rate: r, broughtForward: b, amount: n * r, status: 'open', createdBy: profile.uid, createdAt: serverTimestamp() };
        if (note.trim()) data.note = note.trim();
        tx.set(doc(db, 'invoices', made), data);
        tx.set(doc(collection(db, 'auditLogs')), { actorUid: profile.uid, actorName: profile.name, action: 'invoice.create', targetType: 'invoice', targetId: made, summary: `Raised invoice ${made}: ${n} students × ${r}`, at: serverTimestamp() });
      });
      onDone(); return `Invoice ${made} created.`;
    });
  }
  return (
    <form className="card" onSubmit={submit}>
      <h2>Raise an invoice</h2>
      <div className="row">
        <div className="grow"><label htmlFor="is">School</label><select id="is" value={schoolId} onChange={(e) => setSchoolId(e.target.value)} required><option value="">Choose…</option>{org.schools.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div className="grow"><label htmlFor="ic">Campus</label><select id="ic" value={campusId} onChange={(e) => setCampusId(e.target.value)} required disabled={!schoolId}><option value="">Choose…</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="grow"><label htmlFor="it">Term</label><select id="it" value={termId} onChange={(e) => setTermId(e.target.value)} required>{terms.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></div>
      </div>
      <div className="row">
        <div><label htmlFor="ii">Date</label><input id="ii" type="date" value={issued} onChange={(e) => setIssued(e.target.value)} required /></div>
        <div><label htmlFor="in">Students</label><input id="in" type="number" min={0} value={count} onChange={(e) => setCount(e.target.value)} style={{ width: 110 }} required /></div>
        <div><label htmlFor="ir">Fee each (₦)</label><input id="ir" type="number" min={0} step={100} value={rate} onChange={(e) => setRate(e.target.value)} style={{ width: 130 }} required /></div>
        <div><label htmlFor="ib">Balance brought forward (₦)</label><input id="ib" type="number" step={1} value={bf} onChange={(e) => setBf(e.target.value)} style={{ width: 190 }} required /></div>
      </div>
      <p className="muted">Students is filled in from the active students at that campus. You can change it. Balance brought forward is the unpaid amount on the campus's latest invoice.</p>
      {needStart && <div><label htmlFor="is2">First invoice number (your last one was 00002009, so use 2010)</label><input id="is2" type="number" min={1} value={start} onChange={(e) => setStart(e.target.value)} style={{ width: 160 }} /></div>}
      <label htmlFor="inote">Note on the invoice (optional)</label><input id="inote" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      <p><b>Amount for this term: {naira((Number(count) || 0) * (Number(rate) || 0))}</b> · Total due: <b>{naira((Number(count) || 0) * (Number(rate) || 0) + (Number(bf) || 0))}</b></p>
      {a.error && <Msg kind="err">{a.error}</Msg>}{a.done && <Msg kind="ok">{a.done}</Msg>}
      <div className="row mt"><button disabled={a.busy || terms.length === 0}>{a.busy ? 'Saving…' : 'Create invoice'}</button></div>
      {terms.length === 0 && <Msg kind="info">Add a term on the Setup page first.</Msg>}
    </form>
  );
}

export default function Fees({ profile }: { profile: Profile }) {
  const org = useOrg(profile); const { terms } = useTerms();
  const [invoices, setInvoices] = useState<Invoice[]>([]); const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [show, setShow] = useState(false);
  const [schoolId, setSchoolId] = useState('');
  const admin = profile.role === 'admin';
  async function reload() {
    setLoading(true);
    try { const [i, p] = await Promise.all([loadInvoices(profile), loadPayments(profile)]); setInvoices(i); setPayments(p); setError(''); } catch { setError('Could not load invoices.'); }
    setLoading(false);
  }
  useEffect(() => { void reload(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => invoices.filter((i) => !schoolId || i.schoolId === schoolId), [invoices, schoolId]);
  const owed = latestOpenPerCampus(shown).reduce((n, i) => n + Math.max(0, balanceOf(i, payments)), 0);
  const received = payments.filter((p) => !p.voided && (!schoolId || p.schoolId === schoolId)).reduce((n, p) => n + p.amount, 0);
  const campusName = (id: string) => org.campuses.find((c) => c.id === id)?.name ?? '?';
  const termName = (id: string) => terms.find((t) => t.id === id)?.label ?? id;
  return (
    <>
      <div className="row"><h1 className="grow" style={{ margin: 0 }}>Fees and invoices</h1>{admin && <button onClick={() => setShow(!show)}>{show ? 'Close' : 'Raise an invoice'}</button>}</div>
      <p className="muted">Records only. Payments are entered by Techbase after they reach the bank account.</p>
      {admin && show && <NewInvoice profile={profile} invoices={invoices} payments={payments} onDone={() => void reload()} />}
      {(org.schools.length > 1) && <div className="card"><select aria-label="School" value={schoolId} onChange={(e) => setSchoolId(e.target.value)}><option value="">All schools</option>{org.schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>}
      <div className="grid">
        <div className="card"><div className="stat">{naira(owed)}<small>Still to be paid (latest invoice per campus)</small></div></div>
        <div className="card"><div className="stat">{naira(received)}<small>Payments received</small></div></div>
      </div>
      {error && <Msg kind="err">{error}</Msg>}
      <div className="card">
        {loading ? <p>Loading…</p> : (
          <div className="list">{shown.map((i) => {
            const bal = balanceOf(i, payments);
            return (
              <div key={i.id}>
                <div className="t"><b><Link to={`/app/fees/${i.id}`}>Invoice {i.invoiceNo}</Link> · {campusName(i.campusId)}</b><small>{termName(i.termId)} · {niceDate(i.issuedOn)} · {i.studentCount} students × {naira(i.rate)}</small></div>
                {i.status === 'cancelled' ? <span className="tag off">Cancelled</span> : <span className={'tag ' + (bal <= 0 ? 'good' : 'bad')}>{bal <= 0 ? 'Paid' : naira(bal) + ' due'}</span>}
                <span className="muted">Paid {naira(paidOf(payments, i.id))}</span>
              </div>
            );
          })}{shown.length === 0 && <p className="muted" style={{ margin: 0 }}>No invoices yet.</p>}</div>
        )}
      </div>
    </>
  );
}
