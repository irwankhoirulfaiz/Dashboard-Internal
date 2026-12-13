// Akses Firebase Realtime Database untuk Performance Bagger (SDK modular; dulu firebase compat `fbDb`).
import { get, getDatabase, limitToLast, endAt, onValue, orderByKey, push, query, ref, remove, set, startAt, update } from 'firebase/database';
import { app } from '../../lib/firebase.js';
import { FB_PB_ROOT } from './roster.js';

const db = () => getDatabase(app);
export const R = (path) => ref(db(), FB_PB_ROOT + '/' + path);

// Listener bulan berjalan: dailyRecords dengan key tanggal di antara start..end. Mengembalikan fungsi unsubscribe.
export function subscribeMonth(range, onData, onError) {
  const q = query(R('dailyRecords'), orderByKey(), startAt(range.start), endAt(range.end));
  return onValue(q, (snap) => onData(snap.val() || {}), onError);
}

export function subscribeImportLogs(limit, onData, onError) {
  const q = query(R('importLogs'), orderByKey(), limitToLast(limit));
  return onValue(q, (snap) => {
    const val = snap.val() || {};
    const list = Object.keys(val).map((k) => Object.assign({}, val[k], { _key: k }));
    list.sort((a, b) => new Date(b.importedAt) - new Date(a.importedAt));
    onData(list);
  }, onError);
}

export const getVal = (path) => get(R(path)).then((s) => s.val());
export const getHourlyCoverageOfMonth = (monthStr) =>
  get(query(R('hourlyCoverage'), orderByKey(), startAt(monthStr + '-01'), endAt(monthStr + '-31'))).then((s) => s.val() || {});

// updates: { 'relatif/ke/FB_PB_ROOT': nilai }  (key diawali root, sama seperti versi lama)
export const multiUpdate = (updates) => update(ref(db()), updates);

export function writeImportLog(entry) {
  return set(push(R('importLogs')), entry);
}

export const saveDailyStatus = (dateStr, opsId, text) => set(R('dailyRecords/' + dateStr + '/' + opsId + '/statusInfo'), text);
export const deleteImportLog = (key) => remove(R('importLogs/' + key));
export const writeResetLog = (entry) => push(R('resetLogs'), entry);
export { FB_PB_ROOT };
