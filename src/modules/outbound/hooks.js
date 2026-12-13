// Hook Outbound: jam berjalan, dan pengambilan Schedule Outbound dari Google Sheet (polling 30 detik).
import { useCallback, useEffect, useRef, useState } from 'react';
import { SCHED_POLL_MS, fetchScheduleRows, scheduleSignature } from './schedule.js';

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), intervalMs); return () => clearInterval(id); }, [intervalMs]);
  return now;
}

// rows: baris jadwal; error: pesan gagal (kalau sudah pernah berhasil, rows terakhir tetap dipakai); lastSync: waktu sukses terakhir.
// Tampilan hanya diperbarui kalau isi jadwal berubah (atau refresh manual), sama seperti versi lama.
export function useSchedule() {
  const [state, setState] = useState({ rows: [], loaded: false, loading: false, error: null, lastSync: null });
  const sigRef = useRef(null), loadingRef = useRef(false), lastAtRef = useRef(0);

  const load = useCallback(async (manual) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setState((s) => ({ ...s, loading: true }));
    try {
      const rows = await fetchScheduleRows();
      const sig = scheduleSignature(rows);
      const changed = sig !== sigRef.current || manual === true;
      sigRef.current = sig;
      lastAtRef.current = Date.now();
      setState((s) => ({ rows: changed ? rows : s.rows, loaded: true, loading: false, error: null, lastSync: new Date() }));
    } catch (e) {
      console.error('Gagal load Schedule Outbound:', e);
      setState((s) => ({ ...s, loading: false, error: e.message || String(e) }));
    } finally { loadingRef.current = false; }
  }, []);

  useEffect(() => {
    load(true);
    const poll = setInterval(() => { if (!document.hidden) load(false); }, SCHED_POLL_MS);
    const onVisible = () => { if (!document.hidden && Date.now() - lastAtRef.current > 10 * 1000) load(false); };
    const onOnline = () => load(false);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => { clearInterval(poll); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('online', onOnline); };
  }, [load]);

  return { ...state, refresh: () => load(true) };
}
