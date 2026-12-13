// Sinkron Firebase Outbound (dulu firebase-sync.js + log-update.js, SDK compat -> modular). Struktur data TIDAK diubah:
//   prDcOutboundMonitoring/latestImportMeta  { fileName, importedAt (ISO), importedBy }
//   prDcOutboundMonitoring/latestImportData  { dataGz }  (kolom per field, gzip, base64; lihat data.js)
//   prDcOutboundMonitoring/importLogs/<key>  { fileName, importedAt, importedBy }
import { get, getDatabase, onValue, push, ref, set, update } from 'firebase/database';
import { app } from '../../lib/firebase.js';
import { FB_OUTBOUND_ROOT, packForFirebase, unpackFromFirebase } from './data.js';

const db = () => getDatabase(app);
const R = (p) => ref(db(), FB_OUTBOUND_ROOT + '/' + p);

// Pengikut data import terakhir. Metadata dipantau terus (kecil); isi data (besar) hanya diunduh kalau importedAt berubah.
// `claim(importedAt)` dipanggil importer lokal supaya perangkat ini tidak mengunduh ulang data yang barusan dia kirim sendiri.
export function subscribeLatestImport({ onMeta, onRows, onError }) {
  let lastKnown = null;
  const unsub = onValue(R('latestImportMeta'), (snap) => {
    const meta = snap.val();
    if (!meta || !meta.importedAt) return;
    onMeta(meta);
    if (meta.importedAt === lastKnown) return;
    lastKnown = meta.importedAt;
    get(R('latestImportData')).then(async (dataSnap) => {
      const payload = dataSnap.val();
      if (!payload || !payload.dataGz) return;
      try { onRows(await unpackFromFirebase(payload.dataGz)); } catch (e) { console.error('Gagal decompress data import:', e); }
    }).catch((e) => console.error('Gagal baca data import dari Firebase:', e));
  }, (e) => { console.error('Gagal baca metadata import dari Firebase:', e); if (onError) onError(e); });
  return { unsub, claim: (importedAt) => { lastKnown = importedAt; } };
}

// Kirim hasil import ke Firebase (data dulu, baru metadata, lalu satu baris log). Mengembalikan meta yang tertulis.
export async function pushImport(rows, fileName, email, claim) {
  const dataGz = await packForFirebase(rows);
  const meta = { fileName, importedAt: new Date().toISOString(), importedBy: email || 'unknown' };
  await set(R('latestImportData'), { dataGz });
  if (claim) claim(meta.importedAt);
  await set(R('latestImportMeta'), meta);
  set(push(R('importLogs')), meta).catch((e) => console.error('Gagal catat log update:', e));
  return meta;
}

// Daftar riwayat import (terbaru dulu)
export function subscribeLogs(cb) {
  return onValue(R('importLogs'), (snap) => {
    const val = snap.val() || {};
    cb(Object.keys(val).map((k) => Object.assign({}, val[k], { _key: k })).sort((a, b) => new Date(b.importedAt) - new Date(a.importedAt)));
  }, (e) => console.error('Gagal baca log update dari Firebase:', e));
}

// Hapus satu log. Kalau itu import yang sedang aktif, data & metadata aktif ikut dihapus. Mengembalikan true kalau itu import aktif.
export async function deleteLog(log) {
  const snap = await get(R('latestImportMeta'));
  const active = snap.val();
  const isActive = !!active && active.fileName === log.fileName && active.importedAt === log.importedAt;
  const updates = {};
  updates[FB_OUTBOUND_ROOT + '/importLogs/' + log._key] = null;
  if (isActive) { updates[FB_OUTBOUND_ROOT + '/latestImportMeta'] = null; updates[FB_OUTBOUND_ROOT + '/latestImportData'] = null; }
  await update(ref(db()), updates);
  return isActive;
}
