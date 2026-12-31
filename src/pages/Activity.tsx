import { useAudit } from '../data';
import { Msg } from '../ui';

export default function Activity() {
  const { items, error } = useAudit();
  return (
    <>
      <h1>Activity log</h1>
      <p className="muted">The latest 100 changes made by administrators. Entries cannot be edited or deleted.</p>
      {error && <Msg kind="err">{error}</Msg>}
      <div className="card list">
        {items.map((i) => (
          <div key={i.id}><div className="t"><b>{i.summary}</b><small>{i.actorName ?? 'Administrator'} · {i.at ? i.at.toDate().toLocaleString() : 'just now'}</small></div><span className="tag">{i.action}</span></div>
        ))}
        {items.length === 0 && !error && <p className="muted" style={{ margin: 0 }}>Nothing yet.</p>}
      </div>
    </>
  );
}
