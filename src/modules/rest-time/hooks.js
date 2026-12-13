import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_PDA_STATION_MAP } from './pdaData.js';
import { PREWORK_REFRESH_MS, loadPreWork, quickRefreshPreWork } from './prework.js';
import { parseDateTime, getWorkingDateStr } from './time.js';
import * as db from './db.js';
import { attnPrepare, attnRowFromArr } from './attendance.js';
import * as fms from './fmsStore.js';

const byTime = (a, b) => parseDateTime(a.timestamp) - parseDateTime(b.timestamp);

// Sinkron real-time: master karyawan, peta PDA->station, log Rest & Asset (jendela 3 hari + tanggal lama sesuai filter).
export function useRestData() {
  const [conn, setConn] = useState('connecting');
  const [master, setMaster] = useState({});
  const [pdaStationMap, setPda] = useState(() => Object.assign({}, DEFAULT_PDA_STATION_MAP));
  const [windowStart, setWindowStart] = useState(() => db.getLogsWindowStartDate());
  const [winLogs, setWinLogs] = useState([]);
  const [extraLogs, setExtraLogs] = useState([]);
  const [assetLogs, setAssetLogs] = useState([]);
  const asked = useRef(new Set());

  useEffect(() => db.subscribeConn((on) => setConn(on ? 'online' : 'offline')), []);
  useEffect(() => db.subscribeMaster(setMaster), []);
  useEffect(() => db.subscribePdaMap(setPda), []);
  useEffect(() => db.subscribeLogs('logs', windowStart, setWinLogs), [windowStart]);
  useEffect(() => db.subscribeLogs('assetLogs', windowStart, (l) => setAssetLogs(l.slice().sort(byTime))), [windowStart]);

  // Ganti hari -> jendela 3 hari ikut bergeser
  useEffect(() => {
    const id = setInterval(() => { const ws = db.getLogsWindowStartDate(); setWindowStart((cur) => (cur === ws ? cur : ws)); }, 30000);
    return () => clearInterval(id);
  }, []);

  const logs = useMemo(() => winLogs.concat(extraLogs).sort(byTime), [winLogs, extraLogs]);

  // Tanggal di luar jendela real-time: ambil sekali per tanggal (dipanggil saat filter tanggal diubah)
  const ensureRange = useCallback((start, end) => {
    const ws = db.getLogsWindowStartDate();
    const c = new Date(start + 'T00:00:00'), e = new Date(end + 'T00:00:00');
    for (; c <= e; c.setDate(c.getDate() + 1)) {
      const d = getWorkingDateStr(c);
      if (d >= ws || asked.current.has(d)) continue;
      asked.current.add(d);
      db.fetchLogsForDate(d).then((list) => { if (list.length) setExtraLogs((prev) => prev.concat(list)); }).catch(() => asked.current.delete(d));
    }
  }, []);

  return { conn, master, pdaStationMap, logs, assetLogs, ensureRange };
}

// Pre-Work Status dari Google Sheet: muat penuh, lalu perbarui tiap 60 detik. pwRef = salinan terbaru (aman dibaca dari callback).
export function usePreWork() {
  const [pw, setPw] = useState({ state: 'loading', index: {}, nameIndex: {} });
  const pwRef = useRef(pw);
  pwRef.current = pw;
  const lastAttempt = useRef(0);
  const refreshing = useRef(false);

  const load = useCallback(async () => {
    lastAttempt.current = Date.now();
    const { pre } = await loadPreWork();
    setPw((prev) => (pre ? { state: 'ready', index: pre.idx, nameIndex: pre.nameIdx } : (prev.state === 'ready' ? prev : { ...prev, state: 'error' })));
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, PREWORK_REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  // Tarik ulang CEPAT (2 hari terakhir) sebelum memblokir Check In
  const quickRefresh = useCallback(async () => {
    lastAttempt.current = Date.now();
    const cur = pwRef.current;
    if (cur.state !== 'ready') { await load(); return; }
    const merged = await quickRefreshPreWork(cur);
    if (merged) setPw((p) => ({ ...p, ...merged, state: 'ready' })); else await load();
  }, [load]);

  return { pw, pwRef, lastAttempt, refreshing, quickRefresh };
}

// Detik berjalan untuk jam; tick30 naik tiap 30 detik (render ulang tabel, sama seperti versi lama)
export function useTickers() {
  const [now, setNow] = useState(() => new Date());
  const [tick30, setTick30] = useState(0);
  useEffect(() => {
    const id = setInterval(() => { const d = new Date(); setNow(d); if (d.getSeconds() % 30 === 0) setTick30((n) => n + 1); }, 1000);
    return () => clearInterval(id);
  }, []);
  return { now, tick30 };
}

// ===== Pre-Work by Attendance FMS: data + cache + versi =====

// enabled = tab FMS/Summary sudah pernah dibuka (baru saat itu listener dipasang, supaya page load Rest Time tidak ikut narik datanya)
export function useAttendance(enabled, showToast) {
  const [st, setSt] = useState({ rows: [], meta: null, legacyMeta: null, loaded: false, importLog: [], stamp: 0 });
  const R = useRef({ ver: null, parts: { rev: undefined, at: undefined }, timer: null, fetching: false, recheck: false, log: [] });
  const toast = useRef(showToast); toast.current = showToast;

  const useRaw = useCallback((rowsArr, meta, log, forceDates) => {
    const p = attnPrepare(rowsArr.map(attnRowFromArr), meta);
    R.current.log = log || [];
    setSt((s) => ({ rows: p.rows, meta: p.meta, legacyMeta: meta, loaded: true, importLog: log || [], stamp: forceDates ? s.stamp + 1 : s.stamp }));
  }, []);

  const fetchAllNow = useCallback(() => {
    const r = R.current;
    if (r.fetching) { r.recheck = true; return; }
    r.fetching = true;
    fms.fetchAll().then((d) => {
      if (!d) return undefined;
      r.ver = d.ver;
      useRaw(d.rowsArr, d.meta, d.log, false);
      return fms.cachePut({ schema: fms.ATTN_CACHE_SCHEMA, ver: d.ver, rows: d.rowsArr, meta: d.meta, importLog: d.log });
    }).catch((err) => { console.error(err); toast.current('⚠️ Gagal memuat data attendance dari Firebase.', 'err'); })
      .then(() => { r.fetching = false; if (r.recheck) { r.recheck = false; check(); } });
    // eslint-disable-next-line no-use-before-define
  }, [useRaw]);
  const check = useCallback(() => {
    const r = R.current, p = r.parts;
    if (p.rev === undefined || p.at === undefined) return;
    const ver = fms.attnVerOf(p.rev, p.at);
    if (ver === '|' || ver === r.ver) return; // belum ada data / versi sama dengan cache
    fetchAllNow();
  }, [fetchAllNow]);

  useEffect(() => {
    if (!enabled) return undefined;
    let unsub = null, dead = false;
    fms.cacheGet().then((c) => {
      if (dead) return;
      if (c && c.schema === fms.ATTN_CACHE_SCHEMA && c.rows && c.meta) { R.current.ver = c.ver; useRaw(c.rows, c.meta, c.importLog, false); }
      unsub = fms.subscribeVersion((part, val) => {
        R.current.parts[part] = val == null ? '' : val; // "" = field belum ada (data lama sebelum ada rev)
        clearTimeout(R.current.timer); R.current.timer = setTimeout(check, 200); // gabung event rev & importedAt yang datang berurutan
      });
    });
    return () => { dead = true; if (unsub) unsub(); clearTimeout(R.current.timer); };
  }, [enabled, useRaw, check]);

  // Terapkan lokal dulu (langsung tampil), lalu tulis ke Firebase. Dipanggil dari preview "Simpan".
  const save = useCallback((list, meta, logEntry) => {
    useRaw(list.map((r) => [r.opsId, r.name, r.agency, r.dept, r.shiftName, r.shift, r.date, r.time, r.status, r.start]), meta, R.current.log, true);
    const w = fms.saveAll(list, meta, logEntry, R.current.log);
    R.current.ver = w.ver; // ditandai SEBELUM menulis selesai: event lokal Firebase jangan memicu unduh ulang data yang baru kita kirim sendiri
    return w.data.then(() => {
      toast.current('✅ ' + list.length + ' data absen FMS disimpan ke Firebase.', 'ok');
      const putCache = () => fms.cachePut({ schema: fms.ATTN_CACHE_SCHEMA, ver: w.ver, rows: w.rowsArr, meta, importLog: R.current.log });
      return w.log().then((newLog) => { R.current.log = newLog; setSt((s) => ({ ...s, importLog: newLog })); })
        .catch((err) => { console.error(err); toast.current('⚠️ Data tersimpan, tapi Update Log gagal dicatat. Cek Security Rules path attendanceFms/importLog.', 'info'); })
        .then(putCache);
    }).catch((err) => { console.error(err); toast.current('❌ Gagal simpan ke Firebase. Cek Security Rules untuk path attendanceFms.', 'err'); });
  }, [useRaw]);

  return { ...st, save };
}
