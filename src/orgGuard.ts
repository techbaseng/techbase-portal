import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from './firebase';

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
