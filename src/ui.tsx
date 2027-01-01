import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

export const Brand = () => <Link className="brand" to="/"><b>TECH</b>BASE <span className="muted" style={{ fontWeight: 600 }}>STEM Portal</span></Link>;

export function Msg({ kind, children }: { kind: 'err' | 'ok' | 'info'; children: ReactNode }) {
  return <div className={'msg ' + kind} role={kind === 'err' ? 'alert' : 'status'}>{children}</div>;
}

export function friendly(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-credential': 'That email or password is not right.',
    'auth/wrong-password': 'That email or password is not right.',
    'auth/user-not-found': 'That email or password is not right.',
    'auth/email-already-in-use': 'An account with this email already exists. Try signing in.',
    'auth/weak-password': 'Please use a password of at least 8 characters.',
    'auth/invalid-email': 'That email address does not look right.',
    'auth/too-many-requests': 'Too many tries. Please wait a few minutes and try again.',
    'auth/popup-closed-by-user': 'The Google window was closed before finishing.',
    'auth/network-request-failed': 'No internet connection. Please try again.',
    'need-school': 'Choose at least one school.',
    'permission-denied': 'You do not have permission to do that.',
  };
  if (!code && e instanceof Error && e.message && e.message.length < 200) return e.message;
  return map[code] ?? 'Something went wrong. Please try again.';
}

/** Runs an async action with a busy flag and an error message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  async function run(fn: () => Promise<string | void>) {
    setBusy(true); setError(''); setDone('');
    try { const r = await fn(); if (typeof r === 'string') setDone(r); } catch (e) { setError(friendly(e)); }
    setBusy(false);
  }
  return { busy, error, done, run, setError, setDone };
}
