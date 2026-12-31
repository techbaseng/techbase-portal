import { Link } from 'react-router-dom';
import { useOrg } from '../data';
import { Msg } from '../ui';
import { ROLE_LABEL, type Profile } from '../types';

export default function Dashboard({ profile }: { profile: Profile }) {
  const { schools, campuses, loading, error } = useOrg(profile);
  const admin = profile.role === 'admin';
  const active = (x: { active: boolean }) => x.active;
  return (
    <>
      <h1>Hello, {profile.name.split(' ')[0]}</h1>
      <p className="muted">{ROLE_LABEL[profile.role]}{admin ? '' : schools.length ? ' · ' + schools.map((s) => s.name).join(', ') : ''}</p>
      {error && <Msg kind="err">{error}</Msg>}
      {loading ? <p>Loading…</p> : (
        <>
          <div className="grid">
            <div className="card"><div className="stat">{schools.filter(active).length}<small>{admin ? 'Active schools' : 'Your school'}</small></div></div>
            <div className="card"><div className="stat">{campuses.filter(active).length}<small>Active campuses</small></div></div>
          </div>
          {admin && schools.length === 0 && (
            <Msg kind="info">No schools yet. <Link to="/app/schools">Add the first school</Link> to get started.</Msg>
          )}
          {schools.map((s) => (
            <div className="card" key={s.id}>
              <div className="row"><h2 className="grow" style={{ margin: 0 }}>{s.name}</h2>{!s.active && <span className="tag off">Switched off</span>}</div>
              {s.address && <p className="muted">{s.address}</p>}
              <div className="list mt">
                {campuses.filter((c) => c.schoolId === s.id).map((c) => (
                  <div key={c.id}><div className="t"><b>{c.name}</b>{c.address && <small>{c.address}</small>}</div>{!c.active && <span className="tag off">Switched off</span>}</div>
                ))}
                {campuses.filter((c) => c.schoolId === s.id).length === 0 && <p className="muted" style={{ margin: 0 }}>No campuses yet.</p>}
              </div>
            </div>
          ))}
          {!admin && <Msg kind="info">Student lists, attendance, reports and fee records are coming in the next phases.</Msg>}
        </>
      )}
    </>
  );
}
