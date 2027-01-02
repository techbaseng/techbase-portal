import { collection, getDocs, limit, query, where, writeBatch, type DocumentReference } from 'firebase/firestore';
import { db } from './firebase';
import { audit } from './audit';
import type { Profile } from './types';

const BY_FIELD: [string, string][] = [
  ['students', 'students'], ['attendance', 'attendance records'], ['reports', 'training reports'],
  ['invoices', 'invoices'], ['payments', 'payments'],
];
const BY_LIST: [string, string][] = [['users', 'staff accounts'], ['invites', 'waiting invites']];

/**
 * Lists what is still attached to a school or a campus. A school or campus can only be deleted when
 * this comes back empty; otherwise the admin is told to switch it off instead.
 */
export async function usesOf(kind: 'school' | 'campus', id: string): Promise<string[]> {
  const field = kind === 'school' ? 'schoolId' : 'campusId';
  const list = kind === 'school' ? 'schoolIds' : 'campusIds';
  const found: string[] = [];
  for (const [col, label] of BY_FIELD) {
    const sn = await getDocs(query(collection(db, col), where(field, '==', id), limit(1)));
    if (sn.docs.length > 0) found.push(label);
  }
  for (const [col, label] of BY_LIST) {
    const sn = await getDocs(query(collection(db, col), where(list, 'array-contains', id), limit(1)));
    if (sn.docs.length > 0) found.push(label);
  }
  return found;
}

export const joinWords = (xs: string[]) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);

export interface CampusPeople { students: number; attendance: number; reports: number; refs: DocumentReference[] }

/** Counts the students, attendance records and training reports of one campus. */
export async function campusPeople(campusId: string): Promise<CampusPeople> {
  const get = async (col: string) => (await getDocs(query(collection(db, col), where('campusId', '==', campusId)))).docs;
  const [st, at, rp] = await Promise.all([get('students'), get('attendance'), get('reports')]);
  return { students: st.length, attendance: at.length, reports: rp.length, refs: [...st, ...at, ...rp].map((d) => d.ref) };
}

/** Deletes a campus's students, attendance and reports (admin only), in small saves, each with an activity entry. */
export async function clearCampusPeople(profile: Profile, campusId: string, campusName: string, schoolName: string): Promise<number> {
  const { refs } = await campusPeople(campusId);
  const CHUNK = 200;
  for (let i = 0; i < refs.length; i += CHUNK) {
    const b = writeBatch(db);
    refs.slice(i, i + CHUNK).forEach((r) => b.delete(r));
    audit(b, profile, 'campus.clear', 'campus', campusId, `Deleted ${Math.min(CHUNK, refs.length - i)} student, attendance and report records of ${campusName} (${schoolName})`);
    await b.commit();
  }
  return refs.length;
}
