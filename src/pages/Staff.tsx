import { useState, type FormEvent } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { audit } from '../audit';
import { useOrg, useStaff } from '../data';
import { Msg, useAction } from '../ui';
import { ROLES, ROLE_LABEL, type Campus, type Profile, type Role, type School } from '../types';

function toggle(list: string[], id: string) { return list.includes(id) ? list.filter((x) => x !== id) : [...list, id]; }

function AccessPicker({ role, schools, campuses, schoolIds, campusIds, onChange }: {
  role: Role; schools: School[]; campuses: Campus[]; schoolIds: string[]; campusIds: string[];
  onChange: (s: string[], c: string[]) => void;
}) {
  if (role === 'admin') return <p className="muted">Administrators can see every school.</p>;
  return (
    <>
      <label>Schools</label>
      <div className="checks">{schools.map((s) => (
        <label key={s.id}><input type="checkbox" checked={schoolIds.includes(s.id)}
          onChange={() => { const ns = toggle(schoolIds, s.id); onChange(ns, campusIds.filter((cid) => ns.includes(campuses.find((c) => c.id === cid)?.schoolId ?? ''))); }} />{s.name}</label>
      ))}{schools.length === 0 && <span className="muted">Add a school first.</span>}</div>
      {role !== 'student' && schoolIds.length > 0 && (
        <>
          <label>{role === 'instructor' ? 'Campuses they teach at' : 'Only these campuses (optional)'}</label>
          {role !== 'instructor' && <p className="muted" style={{ margin: '0 0 .4rem' }}>Leave none ticked to give access to the whole school. Tick campuses to limit this person to them, for example one principal for one campus.</p>}
          <div className="checks">{campuses.filter((c) => schoolIds.includes(c.schoolId)).map((c) => (
            <label key={c.id}><input type="checkbox" checked={campusIds.includes(c.id)} onChange={() => onChange(schoolIds, toggle(campusIds, c.id))} />{schools.find((s) => s.id === c.schoolId)?.name} – {c.name}</label>
          ))}</div>
        </>
      )}
    </>
  );
}

function Invite({ profile, schools, campuses, onDone }: { profile: Profile; schools: School[]; campuses: Campus[]; onDone: () => void }) {
  const [email, setEmail] = useState(''); const [role, setRole] = useState<Role>('instructor');
  const [schoolIds, setSchoolIds] = useState<string[]>([]); const [campusIds, setCampusIds] = useState<string[]>([]);
  const a = useAction();
  function submit(e: FormEvent) {
    e.preventDefault();
    const id = email.trim().toLowerCase();
    void a.run(async () => {
      if (role !== 'admin' && schoolIds.length === 0) throw Object.assign(new Error('x'), { code: 'need-school' });
      const b = writeBatch(db);
      b.set(doc(db, 'invites', id), { role, schoolIds: role === 'admin' ? [] : schoolIds, campusIds: role === 'admin' ? [] : campusIds, createdAt: serverTimestamp(), createdBy: profile.uid });
      audit(b, profile, 'invite.create', 'invite', id, `Invited ${id} as ${ROLE_LABEL[role]}`);
      await b.commit(); setEmail(''); setSchoolIds([]); setCampusIds([]); onDone();
      return `Invite saved. Ask ${id} to open the portal and create an account with that exact email.`;
    });
  }
  return (
    <form className="card" onSubmit={submit}>
      <h2>Invite someone</h2>
      <label htmlFor="ie">Their email address</label>
      <input id="ie" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <label htmlFor="ir">Role</label>
      <select id="ir" value={role} onChange={(e) => { setRole(e.target.value as Role); setCampusIds([]); }}>
        {ROLES.filter((r) => r !== 'student').map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
      </select>
      <AccessPicker role={role} schools={schools} campuses={campuses} schoolIds={schoolIds} campusIds={campusIds} onChange={(s, c) => { setSchoolIds(s); setCampusIds(c); }} />
      {a.error && <Msg kind="err">{a.error}</Msg>}
      {a.done && <Msg kind="ok">{a.done}</Msg>}
      <div className="row mt"><button disabled={a.busy}>Save invite</button></div>
    </form>
  );
}

function PersonRow({ u, me, schools, campuses, onDone }: { u: Profile; me: Profile; schools: School[]; campuses: Campus[]; onDone: () => void }) {
  const [editing, setEditing] = useState(false);
  const [role, setRole] = useState<Role>(u.role);
  const [schoolIds, setSchoolIds] = useState(u.schoolIds); const [campusIds, setCampusIds] = useState(u.campusIds);
  const a = useAction();
  const self = u.uid === me.uid;
  const save = (patch: Record<string, unknown>, summary: string) => a.run(async () => {
    const b = writeBatch(db);
    b.update(doc(db, 'users', u.uid), patch);
    audit(b, me, 'user.update', 'user', u.uid, summary);
    await b.commit(); setEditing(false); onDone();
  });
  const names = [...u.schoolIds.map((id) => schools.find((s) => s.id === id)?.name ?? '?'),
    ...u.campusIds.map((id) => campuses.find((c) => c.id === id)?.name ?? '?')].join(', ');
  return (
    <div style={{ display: 'block' }}>
      <div className="row">
        <div className="t grow"><b>{u.name}</b>{self && ' (you)'}<small>{u.email} · {ROLE_LABEL[u.role]}{names && ' · ' + names}</small></div>
        {!u.active && <span className="tag off">Switched off</span>}
        {!self && <button className="ghost small" onClick={() => setEditing(!editing)}>{editing ? 'Close' : 'Change access'}</button>}
        {!self && <button className="ghost small" disabled={a.busy} onClick={() => void save({ active: !u.active }, `${u.active ? 'Switched off' : 'Switched on'} ${u.name}`)}>{u.active ? 'Switch off' : 'Switch on'}</button>}
      </div>
      {editing && (
        <div className="mt">
          <label>Role</label>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
          <AccessPicker role={role} schools={schools} campuses={campuses} schoolIds={schoolIds} campusIds={campusIds} onChange={(s, c) => { setSchoolIds(s); setCampusIds(c); }} />
          <div className="row mt"><button disabled={a.busy} onClick={() => void save({ role, schoolIds: role === 'admin' ? [] : schoolIds, campusIds: role === 'admin' ? [] : campusIds }, `Changed access for ${u.name} to ${ROLE_LABEL[role]}`)}>Save access</button></div>
        </div>
      )}
      {a.error && <Msg kind="err">{a.error}</Msg>}
    </div>
  );
}

export default function Staff({ profile }: { profile: Profile }) {
  const org = useOrg(profile);
  const { users, invites, error, reload } = useStaff();
  const a = useAction();
  const revoke = (id: string) => a.run(async () => {
    const b = writeBatch(db);
    b.delete(doc(db, 'invites', id));
    audit(b, profile, 'invite.revoke', 'invite', id, `Cancelled invite for ${id}`);
    await b.commit(); await reload();
  });
  return (
    <>
      <h1>Staff</h1>
      <Invite profile={profile} schools={org.schools} campuses={org.campuses} onDone={() => void reload()} />
      {error && <Msg kind="err">{error}</Msg>}
      {a.error && <Msg kind="err">{a.error}</Msg>}
      {invites.length > 0 && (
        <div className="card"><h2>Waiting to join</h2><div className="list">
          {invites.map((i) => (
            <div key={i.id}><div className="t"><b>{i.id}</b><small>{ROLE_LABEL[i.role]}</small></div>
              <button className="ghost small" disabled={a.busy} onClick={() => void revoke(i.id)}>Cancel invite</button></div>
          ))}</div></div>
      )}
      <div className="card"><h2>People with access</h2><div className="list">
        {users.map((u) => <PersonRow key={u.uid} u={u} me={profile} schools={org.schools} campuses={org.campuses} onDone={() => void reload()} />)}
      </div></div>
    </>
  );
}
