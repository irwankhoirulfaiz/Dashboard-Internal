// Adaptor tipis: antarmuka berantai gaya SDK compat lama (db.ref(p).orderByChild(..).once("value")) di atas Firebase modular.
// Dipakai kode data Odyssey yang dikonversi dari skrip lama supaya logikanya tidak perlu diubah (dijaga tes paritas).
import { endAt, get, getDatabase, limitToLast, orderByChild, orderByKey, push, query, ref, runTransaction, set, startAt, update } from 'firebase/database';
import { app, auth } from '../../../lib/firebase.js';

class Ref {
  constructor(db, path, q) { this.db = db; this.path = path; this.q = q || []; }
  _r() { return this.path ? ref(this.db, this.path) : ref(this.db); }
  _with(c) { return new Ref(this.db, this.path, this.q.concat(c)); }
  orderByChild(k) { return this._with(orderByChild(k)); }
  orderByKey() { return this._with(orderByKey()); }
  startAt(v) { return this._with(startAt(v)); }
  endAt(v) { return this._with(endAt(v)); }
  limitToLast(n) { return this._with(limitToLast(n)); }
  once() { return get(this.q.length ? query(this._r(), ...this.q) : this._r()); }
  set(v) { return set(this._r(), v); }
  update(v) { return update(this._r(), v); }
  push() { const r = push(this._r()); return { key: r.key, set: (v) => set(r, v) }; }
  transaction(fn) { return runTransaction(this._r(), fn); }
}

export const rtdb = () => { const db = getDatabase(app); return { ref: (p) => new Ref(db, p || '') }; };
export const currentUser = () => auth.currentUser;
