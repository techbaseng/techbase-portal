// In-memory stand-in for firebase/firestore, used only by the UI test build (no rules are enforced here).
type Data = Record<string, any>;
const store = new Map<string, Data>();
(globalThis as any).__store = store;
for (const [k, v] of Object.entries((globalThis as any).__seed ?? {})) store.set(k, v as Data);
const ts = () => ({ __ts: true, toDate: () => new Date() });
export const serverTimestamp = () => ({ __sentinel: true });
const resolve = (v: any): any => {
  if (v && v.__sentinel) return ts();
  if (Array.isArray(v)) return v.map(resolve);
  if (v && typeof v === 'object' && !v.__ts && !(v instanceof Date)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x)]));
  return v;
};
const clone = (v: any): any => (v && v.__ts ? v : Array.isArray(v) ? v.map(clone) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v);
let n = 0;
export const getFirestore = () => ({});
export const collection = (_db: any, ...p: string[]) => ({ kind: 'col', path: p.join('/') });
export const doc = (a: any, ...p: string[]) => {
  if (a?.kind === 'col' && p.length === 0) { const id = 'auto' + ++n + Math.random().toString(36).slice(2, 7); return { kind: 'doc', path: a.path + '/' + id, id }; }
  const path = a?.kind === 'col' ? a.path + '/' + p.join('/') : p.join('/');
  return { kind: 'doc', path, id: path.split('/').pop()! };
};
const snap = (path: string) => { const d = store.get(path); return { id: path.split('/').pop()!, exists: () => !!d, data: () => (d ? clone(d) : undefined), ref: { path } }; };
export const getDoc = async (r: any) => snap(r.path);
export const where = (f: string, op: string, v: any) => ({ t: 'where', f, op, v });
export const orderBy = (f: string, dir = 'asc') => ({ t: 'order', f, dir });
export const limit = (n2: number) => ({ t: 'limit', n: n2 });
export const query = (c: any, ...cs: any[]) => ({ ...c, cs });
export const getDocs = async (q: any) => {
  const prefix = q.path + '/';
  let rows = [...store.entries()].filter(([k]) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/'));
  for (const c of q.cs ?? []) if (c.t === 'where') rows = rows.filter(([, d]) => (c.op === '==' ? d[c.f] === c.v : c.op === 'in' ? c.v.includes(d[c.f]) : c.op === 'array-contains' ? (d[c.f] ?? []).includes(c.v) : true));
  const ord = (q.cs ?? []).find((c: any) => c.t === 'order');
  if (ord) rows.sort((a, b) => String(a[1][ord.f]?.toDate?.() ?? a[1][ord.f]).localeCompare(String(b[1][ord.f]?.toDate?.() ?? b[1][ord.f])) * (ord.dir === 'desc' ? -1 : 1));
  const lim = (q.cs ?? []).find((c: any) => c.t === 'limit'); if (lim) rows = rows.slice(0, lim.n);
  const docs = rows.map(([k]) => snap(k));
  return { docs, forEach: (f: any) => docs.forEach(f), size: docs.length, empty: docs.length === 0 };
};
export const setDoc = async (r: any, d: Data) => { store.set(r.path, resolve(d)); };
export const updateDoc = async (r: any, d: Data) => { if (!store.has(r.path)) throw new Error('missing ' + r.path); store.set(r.path, { ...store.get(r.path), ...resolve(d) }); };
export const deleteDoc = async (r: any) => { store.delete(r.path); };
export const writeBatch = () => {
  const ops: (() => void)[] = [];
  const b: any = {
    set: (r: any, d: Data) => { ops.push(() => store.set(r.path, resolve(d))); return b; },
    update: (r: any, d: Data) => { ops.push(() => { if (!store.has(r.path)) throw new Error('missing ' + r.path); store.set(r.path, { ...store.get(r.path), ...resolve(d) }); }); return b; },
    delete: (r: any) => { ops.push(() => store.delete(r.path)); return b; },
    commit: async () => { ops.forEach((o) => o()); },
  };
  return b;
};
export const runTransaction = async (_db: any, fn: (tx: any) => Promise<any>) => {
  const ops: (() => void)[] = [];
  const tx = { get: async (r: any) => snap(r.path), set: (r: any, d: Data) => ops.push(() => store.set(r.path, resolve(d))), update: (r: any, d: Data) => ops.push(() => store.set(r.path, { ...store.get(r.path), ...resolve(d) })) };
  const out = await fn(tx); ops.forEach((o) => o()); return out;
};
export type WriteBatch = ReturnType<typeof writeBatch>;
