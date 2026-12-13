// Penyimpanan Pre-Work by Attendance FMS: Firebase prDcMonitoring/attendanceFms + cache IndexedDB + deteksi versi.
// Dipindah dari attendance-fms.js (struktur data & aturan tidak diubah).
//  - Yang dipantau real-time hanya dua field kecil (rev & importedAt, beberapa byte). Isi lengkap (±15 ribu baris + importLog)
//    baru diunduh kalau versinya beda dari salinan di browser ini; kalau sama langsung dipakai dari cache (0 download data).
//  - Data utama (meta + rows) ditulis per-field (update, bukan set) supaya importLog tidak ikut terhapus; log ditulis TERPISAH,
//    jadi kalau Security Rules menolak importLog, import data tetap berhasil.
import { get, getDatabase, onValue, push, ref, update } from 'firebase/database';
import { app } from '../../lib/firebase.js';
import { FB_ROOT } from './db.js';
import { ATTN_LOG_MAX, attnRowToArr } from './attendance.js';

export const ATTN_CACHE_SCHEMA = 1;
const db = () => getDatabase(app);
const base = () => FB_ROOT + '/attendanceFms';
const R = (p) => ref(db(), base() + (p ? '/' + p : ''));
export const attnVerOf = (rev, at) => (rev || '') + '|' + (at || '');
const cacheKey = () => 'attn:' + FB_ROOT;

function idb() {
  return new Promise((res) => {
    try {
      if (!window.indexedDB) return res(null);
      const rq = indexedDB.open('pkyDcCache', 1);
      rq.onupgradeneeded = () => { rq.result.createObjectStore('kv'); };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = rq.onblocked = () => res(null);
    } catch (e) { res(null); }
    return undefined;
  });
}
export function cacheGet() {
  return idb().then((d) => {
    if (!d) return null;
    return new Promise((res) => {
      try { const q = d.transaction('kv').objectStore('kv').get(cacheKey()); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (e) { res(null); }
    });
  });
}
export function cachePut(obj) {
  return idb().then((d) => {
    if (!d) return undefined;
    return new Promise((res) => {
      try { const tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').put(obj, cacheKey()); tx.oncomplete = tx.onerror = tx.onabort = () => res(); } catch (e) { res(); }
    });
  }).catch(() => {});
}

export const metaOf = (v) => ({ fileName: v.fileName || '', count: v.count || 0, min: v.min || '', max: v.max || '', skipped: v.skipped || 0, excluded: v.excluded || 0, importedBy: v.importedBy || '', importedAt: v.importedAt || '' });
export const logOf = (v) => Object.keys(v.importLog || {}).map((k) => Object.assign({ key: k }, v.importLog[k])).sort((a, b) => (b.ts || 0) - (a.ts || 0));

// Pantau versi (rev & importedAt). Mengembalikan fungsi unsubscribe.
export function subscribeVersion(onPart) {
  const a = onValue(R('rev'), (s) => onPart('rev', s.val()));
  const b = onValue(R('importedAt'), (s) => onPart('at', s.val()));
  return () => { a(); b(); };
}

// Unduh penuh; null kalau belum ada data
export function fetchAll() {
  return get(R('')).then((snap) => {
    const v = snap.val();
    if (!v || !v.rows) return null;
    return { rowsArr: Object.keys(v.rows).map((k) => v.rows[k]), meta: metaOf(v), log: logOf(v), ver: attnVerOf(v.rev, v.importedAt) };
  });
}

// Simpan data gabungan. Mengembalikan { rev, ver, rowsArr } segera dan dua promise: `data` (tulis data utama) dan `log` (tulis riwayat, setelah data).
export function saveAll(list, meta, logEntry, currentLog) {
  const rev = Date.now(), rowsArr = list.map(attnRowToArr), ver = attnVerOf(rev, meta.importedAt);
  const up = {};
  Object.keys(meta).forEach((k) => { up[base() + '/' + k] = meta[k]; });
  up[base() + '/rows'] = rowsArr; up[base() + '/rev'] = rev;
  const data = update(ref(db()), up);
  const log = () => {
    if (!logEntry) return Promise.resolve(currentLog);
    const lu = {}, key = push(R('importLog')).key;
    lu[base() + '/importLog/' + key] = logEntry;
    const over = currentLog.length + 1 - ATTN_LOG_MAX; // buang entri paling lama kalau melebihi batas
    if (over > 0) currentLog.slice(-over).forEach((e) => { lu[base() + '/importLog/' + e.key] = null; });
    return update(ref(db()), lu).then(() => {
      const keep = over > 0 ? currentLog.slice(0, currentLog.length - over) : currentLog.slice();
      return [Object.assign({ key }, logEntry)].concat(keep);
    });
  };
  return { rev, ver, rowsArr, data, log };
}
