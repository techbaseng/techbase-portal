import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { collection, doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { audit } from '../audit';
import { balanceOf, loadPayments, paidOf } from '../billing';
import { naira, niceDate, today } from '../fmt';
import { Msg, useAction } from '../ui';
import type { Billing, Invoice, Payment, Profile } from '../types';

const METHODS = ['Bank transfer', 'Cash', 'POS', 'Cheque', 'Other'];

export default function InvoiceView({ profile }: { profile: Profile }) {
  const { id = '' } = useParams();
  const [inv, setInv] = useState<Invoice | null>(null); const [pays, setPays] = useState<Payment[]>([]); const [bill, setBill] = useState<Billing | null>(null);
  const [names, setNames] = useState({ school: '', short: '', campus: '', term: '' }); const [error, setError] = useState('');
  const [amount, setAmount] = useState(''); const [paidOn, setPaidOn] = useState(today()); const [method, setMethod] = useState(METHODS[0]); const [ref, setRef] = useState('');
  const a = useAction(); const v = useAction();
  const admin = profile.role === 'admin';

  async function load() {
    try {
      const s = await getDoc(doc(db, 'invoices', id));
      if (!s.exists()) { setError('Invoice not found.'); return; }
      const i = { id: s.id, ...(s.data() as Omit<Invoice, 'id'>) } as Invoice; setInv(i);
      const [sc, ca, te, bi] = await Promise.all([getDoc(doc(db, 'schools', i.schoolId)), getDoc(doc(db, 'campuses', i.campusId)), getDoc(doc(db, 'terms', i.termId)), getDoc(doc(db, 'settings', 'billing'))]);
      setNames({ school: sc.data()?.name ?? '', short: sc.data()?.shortName ?? '', campus: ca.data()?.name ?? '', term: te.data()?.label ?? '' });
      if (bi.exists()) setBill(bi.data() as Billing);
      setPays(await loadPayments(profile, i.id, i.schoolId, i.campusId));
    } catch { setError('Could not load this invoice.'); }
  }
  useEffect(() => { void load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <Msg kind="err">{error}</Msg>;
  if (!inv) return <p>Loading…</p>;
  const paid = paidOf(pays, inv.id); const bal = balanceOf(inv, pays);
  const title = `${names.short || names.school} ${names.campus}`.trim().toUpperCase();
  const addPayment = (e: FormEvent) => {
    e.preventDefault();
    void a.run(async () => {
      const n = Number(amount); if (!(n > 0)) throw new Error('Enter the amount received.');
      const b = writeBatch(db); const ref2 = doc(collection(db, 'payments'));
      const data: Record<string, unknown> = { invoiceId: inv.id, schoolId: inv.schoolId, campusId: inv.campusId, amount: n, paidOn, method, voided: false, createdBy: profile.uid, createdAt: serverTimestamp() };
      if (ref.trim()) data.reference = ref.trim();
      b.set(ref2, data); audit(b, profile, 'payment.create', 'payment', ref2.id, `Recorded ${naira(n)} on invoice ${inv.invoiceNo}`);
      await b.commit(); setAmount(''); setRef(''); await load(); return 'Payment recorded.';
    });
  };
  return (
    <>
      <p className="noprint"><Link to="/app/fees">← Fees and invoices</Link></p>
      <div className="row noprint" style={{ marginBottom: 14 }}>
        <h1 className="grow" style={{ margin: 0 }}>Invoice {inv.invoiceNo}</h1>
        <button onClick={() => window.print()}>Print or save as PDF</button>
      </div>
      <article className="invoice" aria-label={`Invoice ${inv.invoiceNo}`}>
        <div className="ih">
          <div><h2>Techbase Consultant Services</h2><div style={{ fontSize: '.9rem', color: '#384358' }}>{bill?.address}</div></div>
          <img src="/img/logo-mark.webp" alt="Techbase logo" />
        </div>
        <div className="big">{title}{inv.status === 'cancelled' ? ' (CANCELLED)' : ''}</div>
        <div className="meta">
          <b>Invoice No:</b><span>{inv.invoiceNo}</span>
          <b>Date:</b><span>{niceDate(inv.issuedOn)}</span>
          <b>Bill to:</b><span>The Bursar<br />{names.school}, {names.campus}</span>
        </div>
        <table>
          <thead><tr><th>Item</th><th>Description</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
          <tbody>
            <tr><td>1.</td><td>{inv.studentCount} students for {names.term || 'the term'} ({naira(inv.rate)} each)</td><td>{naira(inv.amount)}</td></tr>
            {inv.broughtForward !== 0 && <tr><td>2.</td><td>Balance brought forward</td><td>{naira(inv.broughtForward)}</td></tr>}
            <tr><td>{inv.broughtForward !== 0 ? '3.' : '2.'}</td><td>Amount paid{pays.filter((p) => !p.voided).length ? ` (${pays.filter((p) => !p.voided).map((p) => niceDate(p.paidOn)).join(', ')})` : ''}</td><td>− {naira(paid)}</td></tr>
          </tbody>
        </table>
        {inv.note && <p style={{ fontSize: '.92rem' }}>{inv.note}</p>}
        <div className="total"><span>Total Balance</span><span>{naira(bal)}</span></div>
        {bill && bill.accounts.length > 0 && (
          <div className="bank">{bill.accounts.map((x, i) => <div key={i} style={{ marginBottom: 8 }}><b>Bank:</b> {x.bank} · <b>Account name:</b> {x.name} · <b>Account number:</b> {x.number}</div>)}</div>
        )}
        {bill && <p style={{ marginTop: 24, fontSize: '.85rem', color: '#384358', textAlign: 'center' }}>If you have any question please contact {bill.email}{bill.phones ? ` or call ${bill.phones}` : ''}</p>}
      </article>

      <div className="noprint mt">
        <div className="card"><h2>Payments</h2>
          <div className="list">
            {pays.map((p) => (
              <div key={p.id}><div className="t"><b style={p.voided ? { textDecoration: 'line-through' } : undefined}>{naira(p.amount)}</b><small>{niceDate(p.paidOn)} · {p.method}{p.reference ? ' · ' + p.reference : ''}{p.voided ? ' · voided: ' + (p.voidReason ?? '') : ''}</small></div>
                {admin && !p.voided && <button className="ghost small" disabled={v.busy} onClick={() => {
                  const why = window.prompt('Why is this payment being voided? (for example: entered twice)'); if (!why || !why.trim()) return;
                  void v.run(async () => { const b = writeBatch(db); b.update(doc(db, 'payments', p.id), { voided: true, voidReason: why.trim().slice(0, 200) }); audit(b, profile, 'payment.void', 'payment', p.id, `Voided ${naira(p.amount)} on invoice ${inv.invoiceNo}`); await b.commit(); await load(); });
                }}>Void</button>}</div>
            ))}
            {pays.length === 0 && <p className="muted" style={{ margin: 0 }}>No payments recorded.</p>}
          </div>
          {v.error && <Msg kind="err">{v.error}</Msg>}
        </div>
        {admin && inv.status === 'open' && (
          <form className="card" onSubmit={addPayment}>
            <h2>Record a payment</h2>
            <div className="row">
              <div><label htmlFor="pa">Amount (₦)</label><input id="pa" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} required style={{ width: 160 }} /></div>
              <div><label htmlFor="pd">Date received</label><input id="pd" type="date" value={paidOn} max={today()} onChange={(e) => setPaidOn(e.target.value)} required /></div>
              <div><label htmlFor="pm">Method</label><select id="pm" value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></div>
              <div className="grow"><label htmlFor="pr">Reference (optional)</label><input id="pr" value={ref} onChange={(e) => setRef(e.target.value)} maxLength={80} /></div>
            </div>
            {a.error && <Msg kind="err">{a.error}</Msg>}{a.done && <Msg kind="ok">{a.done}</Msg>}
            <div className="row mt"><button disabled={a.busy}>Save payment</button>
              <button type="button" className="ghost danger" disabled={a.busy || paid > 0} title={paid > 0 ? 'Void the payments first' : ''} onClick={() => {
                if (!window.confirm('Cancel this invoice? Its figures stay on record but it no longer counts as owed.')) return;
                void a.run(async () => { const b = writeBatch(db); b.update(doc(db, 'invoices', inv.id), { status: 'cancelled' }); audit(b, profile, 'invoice.cancel', 'invoice', inv.id, `Cancelled invoice ${inv.invoiceNo}`); await b.commit(); await load(); });
              }}>Cancel invoice</button></div>
          </form>
        )}
      </div>
    </>
  );
}
