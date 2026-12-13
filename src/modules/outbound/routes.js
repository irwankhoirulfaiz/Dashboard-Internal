// Rute linehaul & aturan jam berangkat — dipindah dari linehaul-schedule.js. Tidak ada global: daftar rute dikelola oleh pemanggil.
import { linehaulSchedule } from './scheduleData.js';

export { linehaulSchedule };

export function getShiftFromTimeStr(timeStr) {
  if (!timeStr || timeStr === '-') return 'Shift 1';
  const parts = timeStr.split(':');
  const hour = parseInt(parts[0], 10);
  const minute = parseInt(parts[1], 10) || 0;
  const totalMinutes = hour * 60 + minute;
  const GRACE = 40;
  if (totalMinutes >= GRACE && totalMinutes < (8 * 60) + GRACE) return 'Shift 1';
  if (totalMinutes >= (8 * 60) + GRACE && totalMinutes < (16 * 60) + GRACE) return 'Shift 2';
  return 'Shift 3';
}

// Daftar rute bawaan = UNIQUE(dest) dari jadwal
export function buildFallbackRoutes() {
  return Array.from(new Set(linehaulSchedule.map((s) => s.dest))).map((label, idx) => {
    const hubs = Array.from(new Set(linehaulSchedule.filter((s) => s.dest === label).flatMap((s) => s.hubs)));
    return { id: idx + 1, label, hubs };
  });
}

// Variasi penulisan nama hub yang sudah dikenal (mis. "Danau Seluluk hub" vs "Hub"), dipakai saat membangun rute dari Sheet
const knownHubVariants = {};
linehaulSchedule.forEach((s) => s.hubs.forEach((h) => {
  const k = String(h).toLowerCase();
  (knownHubVariants[k] = knownHubVariants[k] || []).indexOf(h) < 0 && knownHubVariants[k].push(h);
}));

export function hubKey(s) { return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
export function routeHasHub(route, name) {
  if (!route.hubSet) route.hubSet = new Set(route.hubs.map(hubKey));
  return route.hubSet.has(hubKey(name));
}

// Daftar rute tabel Occupancy = UNIQUE(Route) dari Schedule Outbound. Null kalau tidak ada baris rute valid.
export function buildRoutesFromSchedule(rows) {
  const seen = new Set(), out = [];
  (rows || []).forEach((r) => {
    const raw = String(r.route || '').replace(/\s+/g, ' ').trim();
    const i = raw.indexOf('>');
    if (i < 0) return;
    const key = raw.toLowerCase();
    if (seen.has(key)) return; // 1 route cuma 1 baris walau slot-nya banyak
    seen.add(key);
    const hubs = [];
    raw.slice(i + 1).split(/\s*>\s*|\s+-\s+/).map((x) => x.trim()).filter(Boolean).forEach((h) => {
      [h].concat(knownHubVariants[hubKey(h)] || []).forEach((v) => { if (hubs.indexOf(v) < 0) hubs.push(v); });
    });
    out.push({ id: out.length + 1, label: raw, hubs });
  });
  return out.length ? out : null;
}

export function timeStrToMinutes(timeStr) {
  const parts = String(timeStr || '0:0').split(':');
  return (parseInt(parts[0], 10) || 0) * 60 + (parseInt(parts[1], 10) || 0);
}

export const hubDepartureMinutesMap = {};
linehaulSchedule.forEach((s) => {
  const mins = timeStrToMinutes(s.time);
  s.hubs.forEach((h) => { (hubDepartureMinutesMap[h] = hubDepartureMinutesMap[h] || []).push(mins); });
});
Object.keys(hubDepartureMinutesMap).forEach((h) => hubDepartureMinutesMap[h].sort((a, b) => a - b));

// Shift pengiriman = shift dari jam berangkat berikutnya setelah jam pack (kalau hub tidak punya jadwal -> shift pack)
export function getDeliveryShiftForItem(item) {
  if (!item.completeDateObj) return item.shift;
  const packMinutes = item.completeDateObj.getHours() * 60 + item.completeDateObj.getMinutes();
  const times = hubDepartureMinutesMap[item.receiverName];
  if (!times || times.length === 0) return item.shift;
  let nextMinutes = times.find((t) => t >= packMinutes);
  if (nextMinutes === undefined) nextMinutes = times[0];
  const hh = String(Math.floor(nextMinutes / 60)).padStart(2, '0');
  const mm = String(nextMinutes % 60).padStart(2, '0');
  return getShiftFromTimeStr(`${hh}:${mm}`);
}
