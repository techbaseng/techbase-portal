import { collection, doc, getDoc, getDocs, query, runTransaction, setDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import type { Profile, Student } from './types';

export const studentNoFor = (n: number) => 'TB-' + String(n).padStart(6, '0');

/** Hands out `count` consecutive student numbers (max 600 at a time) and returns the first. */
export async function reserveNumbers(count: number): Promise<number> {
  if (count < 1 || count > 600) throw new Error('Reserve between 1 and 600 numbers at a time.');
  const ref = doc(db, 'counters', 'students');
  const snap = await getDoc(ref);
  if (!snap.exists()) await setDoc(ref, { next: 1 });
  return runTransaction(db, async (tx) => {
    const cur = await tx.get(ref);
    const start = (cur.data()?.next as number) ?? 1;
    tx.update(ref, { next: start + count });
    return start;
  });
}

/** Students this person may see for one school (instructors: only their own campuses). */
export async function loadStudents(profile: Profile, schoolId: string): Promise<Student[]> {
  const col = collection(db, 'students');
  const snaps = profile.role === 'instructor'
    ? await Promise.all(profile.campusIds.map((c) => getDocs(query(col, where('campusId', '==', c)))))
    : [await getDocs(query(col, where('schoolId', '==', schoolId)))];
  const out: Student[] = [];
  for (const sn of snaps) sn.forEach((d) => { const x = d.data() as Student; if (x.schoolId === schoolId) out.push({ ...x, studentNo: d.id }); });
  return out.sort((a, b) => (a.lastName + a.firstName).localeCompare(b.lastName + b.firstName));
}
