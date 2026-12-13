// Riwayat snapshot tiap import (localStorage) buat pembanding "vs import sebelumnya" dan grafik tren — dari drilldown-and-history.js.
import { formatDateTime } from './data.js';

export const LS_HISTORY_KEY = 'pkr_outbound_history_snapshots';
export const MAX_HISTORY_SNAPSHOTS = 30;

export function buildSnapshot(rows, maxStaging, now = new Date()) {
  const byDest = {};
  rows.forEach((item) => {
    const o = byDest[item.receiverName] || (byDest[item.receiverName] = { total: 0, d0: 0, d1: 0, d2: 0, d3: 0, d4: 0, d5: 0, d6: 0, dMore: 0 });
    o.total++;
    const d = item.agingDays;
    if (d === 0) o.d0++; else if (d === 1) o.d1++; else if (d === 2) o.d2++; else if (d === 3) o.d3++; else if (d === 4) o.d4++; else if (d === 5) o.d5++; else if (d === 6) o.d6++; else if (d > 6) o.dMore++;
  });
  const dcTotal = rows.length, dcCritical = rows.filter((i) => i.agingDays > 4).length;
  return { ts: now.getTime(), dateLabel: formatDateTime(now), byDest, dcTotal, dcCritical, dcCapPct: maxStaging > 0 ? (dcTotal / maxStaging) * 100 : 0 };
}
export function appendSnapshot(history, snap) {
  const h = history.concat(snap);
  return h.length > MAX_HISTORY_SNAPSHOTS ? h.slice(h.length - MAX_HISTORY_SNAPSHOTS) : h;
}
export function readHistory(storage) {
  try { const raw = storage.getItem(LS_HISTORY_KEY); return raw ? JSON.parse(raw) : []; } catch { return []; }
}
export function writeHistory(storage, history) {
  try { storage.setItem(LS_HISTORY_KEY, JSON.stringify(history)); } catch (e) { console.warn('Gagal menyimpan history snapshot ke localStorage:', e); }
}
export const getSeries = (history, limit) => history.filter((s) => typeof s.dcTotal === 'number').slice(-limit);
export function prevSnapshot(history) {
  const series = getSeries(history, 2);
  return series.length >= 2 ? series[series.length - 2] : null;
}

// Selisih vs import sebelumnya: goodDirection 'down' (turun = bagus), 'up', atau 'neutral'
export function deltaInfo(delta, goodDirection) {
  if (delta === 0) return { kind: 'stable', delta: 0, cls: 'text-slate-400 dark:text-slate-500' };
  const inc = delta > 0;
  let cls = 'text-slate-500 dark:text-slate-400';
  if (goodDirection !== 'neutral') cls = (goodDirection === 'down' ? !inc : inc) ? 'text-emerald-500' : 'text-rose-500';
  return { kind: inc ? 'up' : 'down', delta, cls };
}

// Riwayat satu destination (modal detail): snapshot terakhir yang memuat hub itu, `limit` terbaru
export function getDestinationHistory(history, receiverName, limit) {
  return history.filter((s) => s.byDest && s.byDest[receiverName]).slice(-limit).map((s) => Object.assign({ dateLabel: s.dateLabel }, s.byDest[receiverName]));
}
