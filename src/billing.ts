import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from './firebase';
import type { Invoice, Payment, Profile } from './types';

export async function loadInvoices(profile: Profile): Promise<Invoice[]> {
  const col = collection(db, 'invoices');
  const snaps = profile.role === 'admin' ? [await getDocs(col)] : await Promise.all(profile.schoolIds.map((s) => getDocs(query(col, where('schoolId', '==', s)))));
  const out: Invoice[] = [];
  snaps.forEach((sn) => sn.forEach((d) => out.push({ id: d.id, ...(d.data() as Omit<Invoice, 'id'>) })));
  return out.sort((a, b) => b.invoiceNo.localeCompare(a.invoiceNo));
}
export async function loadPayments(profile: Profile, invoiceId?: string, schoolId?: string): Promise<Payment[]> {
  const col = collection(db, 'payments');
  let snaps;
  if (invoiceId && schoolId) snaps = [await getDocs(query(col, where('schoolId', '==', schoolId), where('invoiceId', '==', invoiceId)))];
  else snaps = profile.role === 'admin' ? [await getDocs(col)] : await Promise.all(profile.schoolIds.map((s) => getDocs(query(col, where('schoolId', '==', s)))));
  const out: Payment[] = [];
  snaps.forEach((sn) => sn.forEach((d) => out.push({ id: d.id, ...(d.data() as Omit<Payment, 'id'>) })));
  return out.sort((a, b) => a.paidOn.localeCompare(b.paidOn));
}
export const paidOf = (ps: Payment[], invoiceId: string) => ps.filter((p) => p.invoiceId === invoiceId && !p.voided).reduce((n, p) => n + p.amount, 0);
export const balanceOf = (inv: Invoice, ps: Payment[]) => inv.broughtForward + inv.amount - paidOf(ps, inv.id);
/** Each invoice already includes the balance brought forward, so only the newest open invoice of a campus counts as owed. */
export function latestOpenPerCampus(invs: Invoice[]): Invoice[] {
  const m = new Map<string, Invoice>();
  invs.filter((i) => i.status === 'open').forEach((i) => { const k = i.campusId; const cur = m.get(k); if (!cur || i.invoiceNo > cur.invoiceNo) m.set(k, i); });
  return [...m.values()];
}
export const invoiceNoFor = (n: number) => String(n).padStart(8, '0');
