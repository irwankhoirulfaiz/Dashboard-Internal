// Aturan siklus Rest Time (Check In -> Break Out -> Break In), anti double scan, dan penanda siklus bolong.
// Dipindah apa adanya dari cycle-logic.js. Perubahan satu-satunya: data masuk lewat parameter (bukan variabel global)
// dan "sekarang" bisa disuntik (now) supaya bisa diuji.
import { parseDateTime } from './time.js';

// Batas umur siklus (jam), DIHITUNG DARI CHECK IN siklus berjalan. Lewat batas ini (belum Break Out / belum Break In)
// -> siklus dianggap Expired, scan berikutnya kembali ke Check In baru.
export const REST_RESET_HOURS = 9;

// OpsID yang SAMA ditolak kalau di-scan lagi dalam jeda ini sejak scan terakhirnya (apa pun aksinya).
export const DOUBLE_SCAN_COOLDOWN_SEC = 120;

// recent = cache lokal { opsLower: { t: Date, type } } untuk scan yang baru dikirim tapi belum balik dari Firebase
export function getLastScanInfo(logs, recent, opsId) {
  const low = String(opsId).toLowerCase();
  let last = null;
  logs.forEach(function (l) {
    if (String(l.opsId).toLowerCase() !== low) return;
    const t = parseDateTime(l.timestamp);
    if (t && (!last || t > last.t)) last = { t: t, type: l.breakType };
  });
  const mem = recent && recent[low];
  if (mem && (!last || mem.t > last.t)) last = mem;
  return last;
}

// null kalau aman, atau { type, secAgo, waitSec } kalau terdeteksi double scan
export function detectDoubleScan(logs, recent, opsId, now = new Date()) {
  const last = getLastScanInfo(logs, recent, opsId);
  if (!last) return null;
  const secAgo = Math.round((now - last.t) / 1000);
  if (secAgo < 0 || secAgo >= DOUBLE_SCAN_COOLDOWN_SEC) return null;
  return { type: last.type, secAgo: secAgo, waitSec: DOUBLE_SCAN_COOLDOWN_SEC - secAgo };
}

// Status siklus DIHITUNG dari log yang ada (bukan dari angka cycleNum), jadi kalau Break Out / Break In di-rollback
// otomatis balik ke langkah yang belum ada:
//   Check In ada, Break Out belum                  -> Break Out (lewat 9 jam dari Check In = Expired -> Check In baru)
//   Check In ada, Break Out ada, Break In belum    -> Break In  (lewat 9 jam dari Check In = Expired -> Check In baru)
//   ketiganya ada                                  -> Check In baru (tanggal scan sekarang)
export function calculateNextState(logs, opsId, actualDateStr, now = new Date()) {
  const userLogs = logs.filter((log) => log.opsId.toLowerCase() === opsId.toLowerCase());
  userLogs.sort((a, b) => parseDateTime(a.timestamp) - parseDateTime(b.timestamp));
  const newCycle = { cycleNum: 1, action: 'Check In', logDate: actualDateStr };

  if (userLogs.length === 0) return newCycle;

  const lastLog = userLogs[userLogs.length - 1];

  // Siklus berjalan = log di tanggal terakhir, mulai dari Check In terakhir
  const dayLogs = userLogs.filter((l) => l.workingDate === lastLog.workingDate);
  let startIdx = -1;
  for (let k = dayLogs.length - 1; k >= 0; k--) { if (dayLogs[k].breakType === 'Check In') { startIdx = k; break; } }
  const hasCI = startIdx >= 0, cyc = hasCI ? dayLogs.slice(startIdx) : dayLogs;
  const has = (t) => cyc.some((l) => l.breakType === t);
  const hasBO = has('Break Out'), hasBI = has('Break In'), legacyDone = has('Selesai');

  // Umur siklus = sejak Check In siklus ini (bukan sejak scan terakhir). Lewat 9 jam = Expired.
  const hoursPassed = hasCI ? (now - parseDateTime(dayLogs[startIdx].timestamp)) / (1000 * 60 * 60) : 0;

  if (!hasCI || legacyDone || (hasBO && hasBI) || hoursPassed > REST_RESET_HOURS) return newCycle; // Check In baru = Next Date
  if (!hasBO) return { cycleNum: 2, action: 'Break Out', logDate: lastLog.workingDate };
  return { cycleNum: 3, action: 'Break In', logDate: lastLog.workingDate };
}

// ===== Penanda siklus tidak lengkap =====
// Siklus = satu Check In + Break Out / Break In sesudahnya (sampai Check In berikutnya). Dianggap BOLONG kalau
// Check In tapi tidak Break Out, atau Break Out tapi tidak Break In, DAN umurnya sudah lewat REST_RESET_HOURS (Expired).
export function buildCycleGapIndex(logs, now = Date.now()) {
  const byUser = {}, idx = {}, limit = REST_RESET_HOURS * 3600000;
  logs.forEach(function (l) {
    if (!l || !l.opsId) return;
    const k = String(l.opsId).toLowerCase();
    (byUser[k] = byUser[k] || []).push(l);
  });
  Object.keys(byUser).forEach(function (u) {
    const ls = byUser[u].map(function (l) { const d = parseDateTime(l.timestamp); return { l: l, t: d ? d.getTime() : NaN }; })
      .filter(function (x) { return !isNaN(x.t); }).sort(function (a, b) { return a.t - b.t; });
    const cycles = [];
    ls.forEach(function (x) { if (x.l.breakType === 'Check In') cycles.push({ ci: x.t, date: x.l.workingDate, bo: null, bi: null, done: false, gap: null }); });
    if (!cycles.length) return;
    ls.forEach(function (x) {
      const bt = x.l.breakType; if (bt === 'Check In') return;
      let c = null;
      for (let i = cycles.length - 1; i >= 0; i--) { if (cycles[i].ci <= x.t) { c = cycles[i]; break; } }
      if (!c) c = cycles.find(function (cy) { return cy.date === x.l.workingDate; }) || null; // jam Break Out / In diedit sampai sebelum Check In
      if (!c) return;
      if (bt === 'Break Out') { if (c.bo === null) c.bo = x.t; }
      else if (bt === 'Break In') { if (c.bi === null) c.bi = x.t; }
      else if (bt === 'Selesai') c.done = true;
    });
    cycles.forEach(function (c, i) {
      if (c.done || (c.bo !== null && c.bi !== null)) return;
      const next = cycles[i + 1], age = (next ? next.ci : now) - c.ci;
      if (age <= limit) return; // masih dalam batas 9 jam, belum Expired
      c.gap = c.bo === null ? 'noBO' : 'noBI'; c.ageH = age / 3600000; c.nextCi = next ? next.ci : null;
    });
    idx[u] = cycles;
  });
  return idx;
}

// Siklus bolong yang relevan untuk satu baris (OpsID + tanggal): siklus di tanggal itu + siklus tepat sebelumnya (kalau beda tanggal)
export function cycleGapsForRow(idx, opsId, dateStr) {
  const cycles = idx[String(opsId).toLowerCase()]; if (!cycles) return [];
  const first = cycles.findIndex(function (c) { return c.date === dateStr; }); if (first < 0) return [];
  const out = cycles.filter(function (c) { return c.date === dateStr && c.gap; }).map(function (c) { return { c: c, prev: false }; });
  const p = cycles[first - 1];
  if (p && p.gap && p.date !== dateStr) out.unshift({ c: p, prev: true });
  return out;
}
