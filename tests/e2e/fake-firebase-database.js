// Pengganti 'firebase/database' KHUSUS tes e2e (dipakai lewat `vite build --mode e2e`): RTDB mini di memori.
// Data awal diisi lewat window.__FAKE_RTDB_SEED__, state bisa dibaca tes lewat window.__FAKE_RTDB__.
const seed = (typeof window !== 'undefined' && window.__FAKE_RTDB_SEED__) || {};
let tree = JSON.parse(JSON.stringify(seed));
const listeners = [];
let counter = 0;
if (typeof window !== 'undefined') window.__FAKE_RTDB__ = { get tree() { return tree; }, set tree(v) { tree = v; notify(); } };

const parts = (p) => String(p).split('/').filter(Boolean);
function getAt(path) { let n = tree; for (const k of parts(path)) { if (n == null || typeof n !== 'object') return null; n = n[k]; } return n === undefined ? null : n; }
function setAt(path, val) {
  const ks = parts(path);
  if (!ks.length) { tree = val || {}; return; }
  let n = tree;
  for (let i = 0; i < ks.length - 1; i++) { if (n[ks[i]] == null || typeof n[ks[i]] !== 'object') n[ks[i]] = {}; n = n[ks[i]]; }
  if (val === null || val === undefined) delete n[ks[ks.length - 1]]; else n[ks[ks.length - 1]] = val;
}
function prune(o) {
  if (o && typeof o === 'object') { Object.keys(o).forEach((k) => { prune(o[k]); if (o[k] && typeof o[k] === 'object' && !Object.keys(o[k]).length) delete o[k]; }); }
}
const clone = (v) => (v == null ? null : JSON.parse(JSON.stringify(v)));
function notify() { listeners.slice().forEach((l) => l()); }

export const getDatabase = () => ({ fake: true });
export const ref = (db, path = '') => ({ path: parts(path).join('/'), key: parts(path).pop() || null });
export const orderByKey = () => ({ t: 'key' });
export const startAt = (v) => ({ t: 'start', v });
export const endAt = (v) => ({ t: 'end', v });
export const limitToLast = (n) => ({ t: 'last', v: n });
export const orderByChild = (p) => ({ t: 'child', v: p });
export const equalTo = (v) => ({ t: 'equal', v });
export const query = (r, ...cs) => ({ ref: r, cs });

function evalQuery(q) {
  const r = q.ref || q;
  let v = getAt(r.path);
  const cs = q.cs || [];
  if (cs.length && v && typeof v === 'object') {
    const order = cs.find((c) => c.t === 'child');
    const keyOf = (k) => (order ? order.v.split('/').reduce((n, p) => (n == null ? n : n[p]), v[k]) : k);
    let keys = Object.keys(v).sort((a, b) => { const ka = keyOf(a), kb = keyOf(b); return ka === kb ? (a < b ? -1 : 1) : (ka < kb ? -1 : 1); });
    cs.forEach((c) => {
      if (c.t === 'start') keys = keys.filter((k) => keyOf(k) >= c.v);
      if (c.t === 'end') keys = keys.filter((k) => keyOf(k) <= c.v);
      if (c.t === 'equal') keys = keys.filter((k) => keyOf(k) === c.v);
      if (c.t === 'last') keys = keys.slice(-c.v);
    });
    const o = {}; keys.forEach((k) => { o[k] = v[k]; }); v = o;
  }
  const out = clone(v);
  const snapKey = (r.path || '').split('/').pop() || null;
  const snap = {
    key: snapKey,
    val: () => (out && typeof out === 'object' && !Object.keys(out).length ? null : out),
    exists: () => out != null,
    // Seperti DataSnapshot.forEach asli: anak berurutan, callback yang mengembalikan true menghentikan iterasi
    forEach(cb) { const o = out && typeof out === 'object' ? out : {}; for (const k of Object.keys(o)) { const c = { key: k, val: () => clone(o[k]), exists: () => o[k] != null }; if (cb(c) === true) return true; } return false; },
  };
  return snap;
}

export function onValue(q, cb) {
  if ((q.ref || q).path === '.info/connected') { setTimeout(() => cb({ val: () => true }), 0); return () => {}; }
  const run = () => cb(evalQuery(q));
  listeners.push(run);
  setTimeout(run, 0);
  return () => { const i = listeners.indexOf(run); if (i >= 0) listeners.splice(i, 1); };
}
export const serverTimestamp = () => Date.now(); // SDK asli: placeholder yang diisi server; di sini cukup jam lokal
export const get = (q) => Promise.resolve(evalQuery(q));
export const set = (r, val) => { setAt(r.path, clone(val)); prune(tree); notify(); return Promise.resolve(); };
export const remove = (r) => set(r, null);
export function update(r, updates) {
  Object.keys(updates).forEach((p) => setAt([r.path, p].filter(Boolean).join('/'), clone(updates[p])));
  prune(tree); notify();
  return Promise.resolve();
}
export function push(r, val) {
  const key = '-N' + String(Date.now()).padStart(14, '0') + String(++counter).padStart(4, '0');
  const child = ref(null, r.path + '/' + key);
  const p = val === undefined ? Promise.resolve(child) : set(child, val).then(() => child);
  return Object.assign(p, child);
}

export function runTransaction(r, fn) {
  const next = fn(clone(getAt(r.path)));
  if (next === undefined) return Promise.resolve({ committed: false });
  setAt(r.path, clone(next)); prune(tree); notify();
  return Promise.resolve({ committed: true, snapshot: { val: () => clone(next) } });
}
