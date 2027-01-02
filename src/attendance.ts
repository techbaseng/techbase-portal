import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from './firebase';
import { pad2 } from './fmt';
import type { Attendance } from './types';

export const attendanceId = (termId: string, campusId: string, className: string, week: number) =>
  `${termId}_${campusId}_${className.replace(' ', '')}_w${pad2(week)}`;

export async function loadAttendance(termId: string, campusId: string, className?: string): Promise<Attendance[]> {
  const base = [where('termId', '==', termId), where('campusId', '==', campusId)];
  const q = query(collection(db, 'attendance'), ...(className ? [...base, where('className', '==', className)] : base));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Attendance, 'id'>) }));
}

export function percent(present: number, recorded: number) { return recorded ? Math.round((present / recorded) * 100) : null; }
