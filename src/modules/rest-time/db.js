// Akses Firebase RTDB Rest Time (SDK modular; dulu firebase compat `fbDb`). Struktur data TIDAK diubah:
// prDcMonitoring/{master, logs, assetLogs, pdaStationMap}.
// Catatan: modal "Hubungkan ke Database Online" (config Firebase per device) tidak dibawa; aplikasi memakai
// koneksi Firebase bersama yang sama dengan login.
import { equalTo, get, getDatabase, onValue, orderByChild, push, query, ref, remove, set, startAt, update } from 'firebase/database';
import { app } from '../../lib/firebase.js';
import { DEFAULT_PDA_STATION_MAP } from './pdaData.js';
import { getWorkingDateStr } from './time.js';

export const FB_ROOT = 'prDcMonitoring';
// Hanya log beberapa hari terakhir yang di-stream real-time (hemat bandwidth); tanggal lebih lama diambil sekali saat difilter.
export const LOGS_WINDOW_DAYS = 3;

const db = () => getDatabase(app);
const R = (p) => ref(db(), FB_ROOT + '/' + p);

export function getLogsWindowStartDate(now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() - LOGS_WINDOW_DAYS);
  return getWorkingDateStr(d);
}

export const subscribeConn = (cb) => onValue(ref(db(), '.info/connected'), (s) => cb(s.val() === true));
export const subscribeMaster = (cb) => onValue(R('master'), (s) => cb(s.val() || {}));

export function subscribePdaMap(cb) {
  // Kalau node belum ada, isi dengan daftar bawaan (sama seperti versi lama)
  get(R('pdaStationMap')).then((s) => { if (!s.exists()) set(R('pdaStationMap'), DEFAULT_PDA_STATION_MAP).catch(() => {}); }).catch(() => {});
  return onValue(R('pdaStationMap'), (s) => cb(s.val() || Object.assign({}, DEFAULT_PDA_STATION_MAP)));
}

const toList = (val) => Object.keys(val || {}).map((k) => Object.assign({}, val[k], { _key: k }));

// kind: 'logs' | 'assetLogs'
export function subscribeLogs(kind, startDate, cb) {
  return onValue(query(R(kind), orderByChild('workingDate'), startAt(startDate)), (s) => cb(toList(s.val())));
}
export const fetchLogsForDate = (dateStr) => get(query(R('logs'), orderByChild('workingDate'), equalTo(dateStr))).then((s) => toList(s.val()));

export const newKey = (kind) => push(R(kind)).key;
export const multiUpdate = (updates) => update(ref(db()), updates);
export const setLog = (key, payload) => set(R('logs/' + key), payload);
export const patchLog = (key, patch) => update(R('logs/' + key), patch);
export const removeLog = (key) => remove(R('logs/' + key));
export const setPdaStation = (sn, station) => set(R('pdaStationMap/' + sn), station);
export const removePdaStation = (sn) => remove(R('pdaStationMap/' + sn));
