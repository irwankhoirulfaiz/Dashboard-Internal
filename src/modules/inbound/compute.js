// Logika hitung Inbound (dulu bercampur dengan render string HTML di inbound-summary.js).
// Fungsinya murni: terima baris sheet + filter, kembalikan data siap tampil.
import { C, avg, normShift, normStatus, pDT, pMin, pNum, rowDate, vendorOf, ymd } from './sheet.js';

export const EMPTY_FILTERS = { from: '', to: '', search: '', vendor: '', shift: '', type: '', status: '' };

export function defaultPeriod() {
  const now = new Date();
  return {
    from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)),
    to: ymd(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };
}

export function uniqVals(rows, fn) {
  const m = {};
  rows.forEach((r) => { const v = fn(r); if (v) m[v] = 1; });
  return Object.keys(m).sort();
}

function matches(r, f, from, to, q, skipVendor) {
  const d = rowDate(r);
  if (from && (!d || d < from)) return false;
  if (to && (!d || d > to)) return false;
  if (!skipVendor && f.vendor && vendorOf(r) !== f.vendor) return false;
  if (f.shift && normShift(r[C.shift]) !== f.shift) return false;
  if (f.type && (r[C.type] || '').trim() !== f.type) return false;
  if (q) {
    const hay = [r[C.lt], r[C.route], r[C.nopol], r[C.driver], r[C.vendor]].join(' ').toLowerCase();
    if (hay.indexOf(q) === -1) return false;
  }
  return true;
}

function bounds(f) {
  return {
    from: f.from ? new Date(f.from + 'T00:00:00') : null,
    to: f.to ? new Date(f.to + 'T23:59:59') : null,
    q: f.search.trim().toLowerCase(),
  };
}

// base = semua filter KECUALI status (dipakai kartu & rekap vendor biar tetap utuh); filtered = base + status
export function applyFilter(rows, f) {
  const { from, to, q } = bounds(f);
  const base = rows.filter((r) => matches(r, f, from, to, q, false));
  const filtered = f.status ? base.filter((r) => normStatus(r[C.status]) === f.status) : base;
  return { base, filtered };
}

// Dasar untuk modal export: semua filter halaman KECUALI vendor & status
export function exportBaseRows(rows, f) {
  const { from, to, q } = bounds(f);
  return rows.filter((r) => matches(r, f, from, to, q, true));
}

export function computeKpi(base, status) {
  const cnt = { Early: 0, Ontime: 0, Late: 0 };
  let toQty = 0, parcel = 0, done = 0;
  const fin = [];
  base.forEach((r) => {
    const s = normStatus(r[C.status]); if (s) cnt[s]++;
    toQty += pNum(r[C.to]); parcel += pNum(r[C.parcel]);
    const m = pMin(r[C.durFinish]);
    if (m != null) { done++; fin.push(m); }
  });
  const judged = cnt.Early + cnt.Ontime + cnt.Late;
  return { cnt, toQty, parcel, done, fin, judged, total: base.length, status };
}

export function computeVendor(base) {
  const map = {};
  base.forEach((r) => {
    const v = vendorOf(r);
    const o = map[v] || (map[v] = { n: 0, Early: 0, Ontime: 0, Late: 0 });
    o.n++; const s = normStatus(r[C.status]); if (s) o[s]++;
  });
  const list = Object.keys(map).sort((a, b) => map[b].n - map[a].n);
  const tot = { n: 0, Early: 0, Ontime: 0, Late: 0 };
  list.forEach((v) => { const o = map[v]; tot.n += o.n; tot.Early += o.Early; tot.Ontime += o.Ontime; tot.Late += o.Late; });
  return { list: list.map((v) => ({ name: v, o: map[v] })), tot };
}

function durBuckets(r, o) {
  const u = pMin(r[C.durUnload]), f = pMin(r[C.durFinishUnload]), a = pMin(r[C.durFinish]);
  if (u != null) o.u.push(u);
  if (f != null) o.f.push(f);
  if (a != null) o.a.push(a);
}

export function computeShift(filtered) {
  const map = {};
  filtered.forEach((r) => {
    const k = normShift(r[C.shift]);
    const o = map[k] || (map[k] = { n: 0, u: [], f: [], a: [] });
    o.n++; durBuckets(r, o);
  });
  return Object.keys(map).sort().map((k) => ({ k, o: map[k] }));
}

export function computeLead(filtered, idx) {
  const map = {};
  filtered.forEach((r) => {
    const k = (r[idx] || '').trim() || '-';
    const o = map[k] || (map[k] = { n: 0, late: 0, u: [], f: [], a: [] });
    o.n++; if (normStatus(r[C.status]) === 'Late') o.late++;
    durBuckets(r, o);
  });
  return Object.keys(map).sort((a, b) => map[b].n - map[a].n).map((k) => ({ k, o: map[k] }));
}

export function computeAttention(filtered) {
  const late = [];
  filtered.forEach((r) => {
    if (normStatus(r[C.status]) !== 'Late') return;
    const sta = pDT(r[12]), ata = pDT(r[C.ata]);
    let delay = sta && ata ? (ata - sta) / 60000 : null;
    if (delay != null && (delay <= 0 || delay > 7 * 1440)) delay = null; // STA ngaco (mis. jadwal udara) -> gak dihitung
    late.push({ r, delay });
  });
  late.sort((a, b) => (b.delay == null ? -1 : b.delay) - (a.delay == null ? -1 : a.delay));
  const slow = [];
  filtered.forEach((r) => { const a = pMin(r[C.durFinish]); if (a != null && a > 100) slow.push({ r, a }); });
  slow.sort((x, y) => y.a - x.a);
  return { late, slow };
}

export function computeTrend(filtered) {
  const map = {};
  filtered.forEach((r) => {
    const d = rowDate(r); if (!d) return;
    const k = ymd(d);
    const o = map[k] || (map[k] = { Early: 0, Ontime: 0, Late: 0, n: 0, parcel: 0 });
    o.n++; o.parcel += pNum(r[C.parcel]);
    const s2 = normStatus(r[C.status]); if (s2) o[s2]++;
  });
  const keys = Object.keys(map).sort();
  if (!keys.length) return { keys, map, maxN: 0, maxP: 1 };
  return {
    keys,
    map,
    maxN: Math.max.apply(null, keys.map((k) => map[k].n)),
    maxP: Math.max.apply(null, keys.map((k) => map[k].parcel)) || 1,
  };
}

// Rata-rata trip per jam ATA; baris tanpa jam ATA tidak ikut (jamnya tidak diketahui)
export function computeHourly(filtered) {
  const hrTrip = new Array(24).fill(0), daysHr = {};
  let withDate = 0, noTime = 0;
  filtered.forEach((r) => {
    if (!rowDate(r)) return;
    withDate++;
    const t = pDT(r[C.ata]);
    if (!t) { noTime++; return; }
    hrTrip[t.getHours()]++; daysHr[ymd(t)] = 1;
  });
  if (!withDate || withDate === noTime) return { empty: true };
  const nDays = Math.max(1, Object.keys(daysHr).length);
  const avgTripHr = hrTrip.map((v) => v / nDays);
  const ovTripHr = hrTrip.reduce((x, y) => x + y, 0) / nDays / 24;
  const pk = avgTripHr.indexOf(Math.max.apply(null, avgTripHr));
  return { empty: false, hrTrip, nDays, noTime, avgTripHr, ovTripHr, pk };
}

export { avg };
