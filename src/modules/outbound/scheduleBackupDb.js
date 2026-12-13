// Backup Schedule Outbound ke Firebase (dulu schedule-backup.js, SDK compat -> modular). Struktur data TIDAK diubah:
//   prDcOutboundMonitoring/scheduleBackup/current    { hash, versionId, updatedAt, count }
//   prDcOutboundMonitoring/scheduleBackup/versions/<vid>  { createdAt, count, hash, rows:[{i,l,r,s,u,e,d}] }
//   prDcOutboundMonitoring/scheduleBackup/changelog/<pushId>  { at, dateKey, by, versionId, kind, summary, changes?, prevVersionId? }
import { get, getDatabase, limitToLast, onValue, orderByKey, push, query, ref, runTransaction, set } from 'firebase/database';
import { app } from '../../lib/firebase.js';
import { FB_OUTBOUND_ROOT } from './data.js';
import { dateKey, diffRows, hashRows, prepareRows, shouldGuard, summarize, toArr, exportRows } from './scheduleBackup.js';

export const BACKUP_BASE = FB_OUTBOUND_ROOT + '/scheduleBackup';
const R = (p) => ref(getDatabase(app), BACKUP_BASE + '/' + p);
const CHANGELOG_LIMIT = 100;

// Simpan jadwal sekarang kalau beda dari versi tersimpan, lalu catat perubahannya di changelog.
// Hasil: { status: 'empty'|'same'|'guard'|'lost'|'baseline'|'nochange'|'change', entry?, guard?: { oldN, newN } }
export async function commitSchedule(rawRows, { force = false, by = 'user' } = {}) {
  const rows = prepareRows(rawRows);
  if (!rows.length) return { status: 'empty' };
  const hash = hashRows(rows);
  const cur = (await get(R('current'))).val();
  if (cur && cur.hash === hash) return { status: 'same' };
  if (!force && shouldGuard(cur, rows.length)) return { status: 'guard', guard: { oldN: cur.count, newN: rows.length } };

  const now = Date.now(), vid = 'v' + now;
  await set(R('versions/' + vid), { createdAt: now, count: rows.length, hash, rows });
  let oldVal = null;
  // Transaksi supaya kalau dua device mendeteksi perubahan yang sama bersamaan, cuma satu yang mencatat
  const res = await runTransaction(R('current'), (c) => {
    if (c && c.hash === hash) return undefined; // sudah disimpan device lain
    oldVal = c;
    return { hash, versionId: vid, updatedAt: now, count: rows.length };
  });
  if (!res.committed) return { status: 'lost' };

  const entry = { at: now, dateKey: dateKey(now), by, versionId: vid };
  if (!oldVal) {
    entry.kind = 'baseline';
    entry.summary = { added: 0, removed: 0, changed: 0, total: rows.length };
  } else {
    const oldRows = toArr(((await get(R('versions/' + oldVal.versionId))).val() || {}).rows);
    const changes = diffRows(oldRows, rows);
    if (!changes.length) return { status: 'nochange' };
    entry.kind = 'change';
    entry.prevVersionId = oldVal.versionId;
    entry.summary = summarize(changes, rows.length);
    entry.changes = changes;
  }
  await set(push(R('changelog')), entry);
  return { status: entry.kind, entry };
}

// 100 perubahan terakhir, urut lama -> baru. Mengembalikan fungsi berhenti.
export function subscribeChangelog(cb, onError) {
  return onValue(query(R('changelog'), orderByKey(), limitToLast(CHANGELOG_LIMIT)), (snap) => {
    const arr = [];
    snap.forEach((ch) => { arr.push(Object.assign({}, ch.val(), { _k: ch.key })); });
    cb(arr);
  }, onError);
}

export async function fetchVersionRows(vid) {
  return toArr(((await get(R('versions/' + vid))).val() || {}).rows);
}

// Unduh satu versi jadi Excel. Mengembalikan false kalau versinya tidak ada.
export async function downloadVersion(vid, label) {
  const v = (await get(R('versions/' + vid))).val();
  if (!v || !v.rows) return false;
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.json_to_sheet(exportRows(v.rows)), wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Schedule');
  XLSX.writeFile(wb, 'Schedule_Outbound_' + label + '.xlsx');
  return true;
}
