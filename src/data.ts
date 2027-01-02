import { useCallback, useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { db } from './firebase';
import type { AuditEntry, Campus, Invite, Profile, School, Term } from './types';

/** Loads the schools and campuses this person is allowed to see. */
export function useOrg(profile: Profile) {
  const [schools, setSchools] = useState<School[]>([]);
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      let s: School[] = [];
      let c: Campus[] = [];
      if (profile.role === 'admin') {
        s = (await getDocs(collection(db, 'schools'))).docs.map((d) => ({ id: d.id, ...(d.data() as Omit<School, 'id'>) }));
        c = (await getDocs(collection(db, 'campuses'))).docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Campus, 'id'>) }));
      } else {
        for (const id of profile.schoolIds) {
          const sd = await getDoc(doc(db, 'schools', id));
          if (sd.exists()) s.push({ id: sd.id, ...(sd.data() as Omit<School, 'id'>) });
          const cd = await getDocs(query(collection(db, 'campuses'), where('schoolId', '==', id)));
          cd.forEach((d) => c.push({ id: d.id, ...(d.data() as Omit<Campus, 'id'>) }));
        }
      }
      s.sort((a, b) => a.name.localeCompare(b.name));
      c.sort((a, b) => a.name.localeCompare(b.name));
      setSchools(s); setCampuses(c); setError('');
    } catch {
      setError('Could not load schools. Check your connection and try again.');
    }
    setLoading(false);
  }, [profile.role, profile.schoolIds.join(',')]);
  useEffect(() => { void reload(); }, [reload]);
  return { schools, campuses, loading, error, reload };
}

export function useStaff() {
  const [users, setUsers] = useState<Profile[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      const u = await getDocs(collection(db, 'users'));
      setUsers(u.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<Profile, 'uid'>) })).sort((a, b) => a.name.localeCompare(b.name)));
      const i = await getDocs(collection(db, 'invites'));
      setInvites(i.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invite, 'id'>) })));
      setError('');
    } catch { setError('Could not load staff.'); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { users, invites, error, reload };
}

export function useAudit() {
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    getDocs(query(collection(db, 'auditLogs'), orderBy('at', 'desc'), limit(100)))
      .then((s) => setItems(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditEntry, 'id'>) }))))
      .catch(() => setError('Could not load the activity log.'));
  }, []);
  return { items, error };
}

export function useTerms() {
  const [terms, setTerms] = useState<Term[]>([]);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      const s = await getDocs(collection(db, 'terms'));
      setTerms(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Term, 'id'>) })).sort((a, b) => (b.session + b.term).localeCompare(a.session + a.term)));
      setError('');
    } catch { setError('Could not load terms.'); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { terms, error, reload };
}
