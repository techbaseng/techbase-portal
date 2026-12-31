import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  GoogleAuthProvider, createUserWithEmailAndPassword, onAuthStateChanged, sendEmailVerification,
  sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db } from './firebase';
import type { Profile, Role } from './types';

interface Ctx {
  user: User | null; profile: Profile | null; loading: boolean;
  inviteState: 'none' | 'found' | 'unknown';
  signIn(email: string, pw: string): Promise<void>;
  signUp(name: string, email: string, pw: string): Promise<void>;
  google(): Promise<void>;
  reset(email: string): Promise<void>;
  logout(): Promise<void>;
  resendVerification(): Promise<void>;
  refresh(): Promise<void>;
  claim(name: string): Promise<void>;
}
const AuthCtx = createContext<Ctx>(null as never);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [inviteState, setInviteState] = useState<Ctx['inviteState']>('unknown');

  async function load(u: User | null) {
    setUser(u);
    setProfile(null);
    setInviteState('unknown');
    if (!u) { setLoading(false); return; }
    try {
      const snap = await getDoc(doc(db, 'users', u.uid));
      if (snap.exists()) {
        const d = snap.data();
        setProfile({
          uid: u.uid, name: d.name, email: d.email, role: d.role as Role,
          schoolIds: d.schoolIds ?? [], campusIds: d.campusIds ?? [], active: d.active === true,
        });
      } else if (u.emailVerified && u.email) {
        const inv = await getDoc(doc(db, 'invites', u.email.toLowerCase()));
        setInviteState(inv.exists() ? 'found' : 'none');
      }
    } catch {
      /* permission errors simply leave the person without a profile */
    }
    setLoading(false);
  }

  useEffect(() => onAuthStateChanged(auth, (u) => { void load(u); }), []);

  const value: Ctx = {
    user, profile, loading, inviteState,
    async signIn(email, pw) { await signInWithEmailAndPassword(auth, email.trim(), pw); },
    async signUp(name, email, pw) {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), pw);
      sessionStorage.setItem('portal-name', name.trim());
      await sendEmailVerification(cred.user);
    },
    async google() { await signInWithPopup(auth, new GoogleAuthProvider()); },
    async reset(email) { await sendPasswordResetEmail(auth, email.trim()); },
    async logout() { await signOut(auth); },
    async resendVerification() { if (auth.currentUser) await sendEmailVerification(auth.currentUser); },
    async refresh() {
      if (!auth.currentUser) return;
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      await load(auth.currentUser);
    },
    async claim(name) {
      const u = auth.currentUser;
      if (!u || !u.email) return;
      const email = u.email.toLowerCase();
      const invRef = doc(db, 'invites', email);
      const inv = await getDoc(invRef);
      if (!inv.exists()) throw new Error('No invite found for this email.');
      const d = inv.data();
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', u.uid), {
        name: name.trim().slice(0, 120), email, role: d.role,
        schoolIds: d.schoolIds ?? [], campusIds: d.campusIds ?? [], active: true, createdAt: serverTimestamp(),
      });
      batch.delete(invRef);
      await batch.commit();
      await load(u);
    },
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
