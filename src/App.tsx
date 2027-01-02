import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import { configured } from './firebase';
import { Brand, Msg, useAction } from './ui';
import { ROLE_LABEL } from './types';
import Dashboard from './pages/Dashboard';
import Schools from './pages/Schools';
import SchoolDetail from './pages/SchoolDetail';
import Staff from './pages/Staff';
import Activity from './pages/Activity';
import Students from './pages/Students';
import ImportStudents from './pages/ImportStudents';
import Attendance from './pages/Attendance';
import Reports from './pages/Reports';
import Fees from './pages/Fees';
import InvoiceView from './pages/InvoiceView';
import Setup from './pages/Setup';

function Landing() {
  const { user } = useAuth();
  return (
    <>
      <header className="top"><div className="wrap"><Brand /><span className="sp" />
        <Link className="btn" to={user ? '/app' : '/login'}>{user ? 'Open portal' : 'Sign in'}</Link></div></header>
      <main><div className="wrap">
        <section className="hero">
          <span className="eyebrow">For schools and instructors</span>
          <h1>Run your STEM classes in one place.</h1>
          <p>The Techbase portal helps schools, instructors and administrators keep student lists, attendance, training reports and fee records together, simply and safely.</p>
          <div className="row mt"><Link className="btn" to="/login">Sign in</Link></div>
          <p className="muted mt">Access is by invitation only. Ask Techbase Consultant Services if you need an account.</p>
        </section>
        <div className="grid">
          <div className="card"><h3>Schools and campuses</h3><p className="muted">Every school and campus Techbase serves, in one list.</p></div>
          <div className="card"><h3>The right access for everyone</h3><p className="muted">Principals, bursars and instructors see only their own school.</p></div>
          <div className="card"><h3>A clear record</h3><p className="muted">Every change by an administrator is written to an activity log.</p></div>
        </div>
      </div></main>
      <footer><div className="wrap">By Techbase Consultant Services · <a href="https://techbasengr.com.ng">techbasengr.com.ng</a></div></footer>
    </>
  );
}

function Login() {
  const { user, signIn, signUp, google, reset } = useAuth();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const a = useAction();
  if (user) return <Navigate to="/app" replace />;
  function submit(e: FormEvent) {
    e.preventDefault();
    void a.run(async () => {
      if (mode === 'in') await signIn(email, pw);
      else {
        if (pw.length < 8) throw Object.assign(new Error('pw'), { code: 'auth/weak-password' });
        await signUp(name, email, pw);
      }
    });
  }
  return (
    <>
      <header className="top"><div className="wrap"><Brand /></div></header>
      <main><div className="wrap"><div className="center card form-card">
        <h1>{mode === 'in' ? 'Sign in' : 'Create your account'}</h1>
        {!configured && <Msg kind="err">This portal is not connected to its database yet.</Msg>}
        <div className="tabs">
          <button type="button" className={mode === 'in' ? '' : 'ghost'} onClick={() => setMode('in')}>Sign in</button>
          <button type="button" className={mode === 'up' ? '' : 'ghost'} onClick={() => setMode('up')}>New account</button>
        </div>
        {mode === 'up' && <Msg kind="info">Use the same email address Techbase invited. You will need to confirm it by email.</Msg>}
        <form onSubmit={submit}>
          {mode === 'up' && <><label htmlFor="n">Full name</label><input id="n" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required minLength={2} /></>}
          <label htmlFor="e">Email</label><input id="e" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          <label htmlFor="p">Password</label><input id="p" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required minLength={mode === 'up' ? 8 : undefined} />
          {a.error && <Msg kind="err">{a.error}</Msg>}
          {a.done && <Msg kind="ok">{a.done}</Msg>}
          <div className="row mt"><button className="grow" disabled={a.busy}>{a.busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}</button></div>
        </form>
        <div className="row mt">
          <button type="button" className="ghost grow" disabled={a.busy} onClick={() => void a.run(google)}>Continue with Google</button>
        </div>
        {mode === 'in' && <p className="mt"><a href="#/login" onClick={(e) => { e.preventDefault(); if (!email) { a.setError('Type your email above first.'); return; } void a.run(async () => { await reset(email); return 'If that email has an account, a reset link is on its way.'; }); }}>Forgot your password?</a></p>}
      </div></div></main>
    </>
  );
}

function Screen({ children }: { children: ReactNode }) {
  const { logout, user } = useAuth();
  return (
    <>
      <header className="top"><div className="wrap"><Brand /><span className="sp" /><span className="who">{user?.email}</span>
        <button className="ghost small" onClick={() => void logout()}>Sign out</button></div></header>
      <main><div className="wrap"><div className="center card form-card">{children}</div></div></main>
    </>
  );
}

function Verify() {
  const { user, resendVerification, refresh, logout } = useAuth();
  const a = useAction();
  return (
    <Screen>
      <h1>Confirm your email</h1>
      <p>We sent a link to <b>{user?.email}</b>. Open it, then come back and press the button below.</p>
      {a.error && <Msg kind="err">{a.error}</Msg>}{a.done && <Msg kind="ok">{a.done}</Msg>}
      <div className="row">
        <button disabled={a.busy} onClick={() => void a.run(refresh)}>I have confirmed it</button>
        <button className="ghost" disabled={a.busy} onClick={() => void a.run(async () => { await resendVerification(); return 'Sent again. Check your inbox and spam folder.'; })}>Send the link again</button>
      </div>
      <p className="muted mt">Wrong email? <a href="#/" onClick={(e) => { e.preventDefault(); void logout(); }}>Sign out</a> and start again.</p>
    </Screen>
  );
}

function Claim() {
  const { user, claim } = useAuth();
  const [name, setName] = useState(user?.displayName || sessionStorage.getItem('portal-name') || '');
  const a = useAction();
  return (
    <Screen>
      <h1>Welcome to the portal</h1>
      <p>Your invitation was found. Confirm your name to finish setting up.</p>
      <form onSubmit={(e) => { e.preventDefault(); void a.run(() => claim(name)); }}>
        <label htmlFor="cn">Full name</label><input id="cn" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
        {a.error && <Msg kind="err">{a.error}</Msg>}
        <div className="row mt"><button disabled={a.busy}>Finish setup</button></div>
      </form>
    </Screen>
  );
}

function NoAccess({ title, text }: { title: string; text: string }) {
  const { logout, refresh } = useAuth();
  const a = useAction();
  return (
    <Screen><h1>{title}</h1><p>{text}</p>
      <div className="row"><button className="ghost" disabled={a.busy} onClick={() => void a.run(refresh)}>Check again</button>
        <button className="ghost" onClick={() => void logout()}>Sign out</button></div></Screen>
  );
}

function Shell() {
  const { user, profile, loading, inviteState, logout } = useAuth();
  if (loading) return <Screen><p>Loading…</p></Screen>;
  if (!user) return <Navigate to="/login" replace />;
  if (!user.emailVerified) return <Verify />;
  if (!profile) {
    if (inviteState === 'found') return <Claim />;
    return <NoAccess title="No invitation found" text={`There is no invitation for ${user.email}. Ask Techbase Consultant Services to invite this exact address, then press Check again.`} />;
  }
  if (!profile.active) return <NoAccess title="Account switched off" text="Your access has been switched off. Please contact Techbase Consultant Services." />;
  const admin = profile.role === 'admin';
  return (
    <>
      <header className="top"><div className="wrap">
        <Brand />
        <nav className="main" aria-label="Main">
          <NavLink to="/app" end className={({ isActive }) => (isActive ? 'on' : '')}>Home</NavLink>
          {admin && <NavLink to="/app/schools" className={({ isActive }) => (isActive ? 'on' : '')}>Schools</NavLink>}
          <NavLink to="/app/students" className={({ isActive }) => (isActive ? 'on' : '')}>Students</NavLink>
          <NavLink to="/app/attendance" className={({ isActive }) => (isActive ? 'on' : '')}>Attendance</NavLink>
          <NavLink to="/app/reports" className={({ isActive }) => (isActive ? 'on' : '')}>Reports</NavLink>
          {(admin || profile.role === 'principal' || profile.role === 'bursar') && <NavLink to="/app/fees" className={({ isActive }) => (isActive ? 'on' : '')}>Fees</NavLink>}
          {admin && <NavLink to="/app/staff" className={({ isActive }) => (isActive ? 'on' : '')}>Staff</NavLink>}
          {admin && <NavLink to="/app/setup" className={({ isActive }) => (isActive ? 'on' : '')}>Setup</NavLink>}
          {admin && <NavLink to="/app/activity" className={({ isActive }) => (isActive ? 'on' : '')}>Activity</NavLink>}
        </nav>
        <span className="sp" /><span className="who">{profile.name} · {ROLE_LABEL[profile.role]}</span>
        <button className="ghost small" onClick={() => void logout()}>Sign out</button>
      </div></header>
      <main><div className="wrap">
        <Routes>
          <Route index element={<Dashboard profile={profile} />} />
          <Route path="schools" element={admin ? <Schools profile={profile} /> : <Navigate to="/app" replace />} />
          <Route path="schools/:id" element={admin ? <SchoolDetail profile={profile} /> : <Navigate to="/app" replace />} />
          <Route path="students" element={<Students profile={profile} />} />
          <Route path="students/import" element={admin ? <ImportStudents profile={profile} /> : <Navigate to="/app/students" replace />} />
          <Route path="attendance" element={<Attendance profile={profile} />} />
          <Route path="reports" element={<Reports profile={profile} />} />
          <Route path="fees" element={admin || profile.role === 'principal' || profile.role === 'bursar' ? <Fees profile={profile} /> : <Navigate to="/app" replace />} />
          <Route path="fees/:id" element={admin || profile.role === 'principal' || profile.role === 'bursar' ? <InvoiceView profile={profile} /> : <Navigate to="/app" replace />} />
          <Route path="setup" element={admin ? <Setup profile={profile} /> : <Navigate to="/app" replace />} />
          <Route path="staff" element={admin ? <Staff profile={profile} /> : <Navigate to="/app" replace />} />
          <Route path="activity" element={admin ? <Activity /> : <Navigate to="/app" replace />} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
      </div></main>
    </>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/app/*" element={<Shell />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
