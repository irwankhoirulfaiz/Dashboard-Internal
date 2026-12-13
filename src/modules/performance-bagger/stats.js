// Hitung statistik Top 20 (Hourly/Daily/Weekly/Monthly) — dipindah dari top20-stats.js, tanpa DOM.
import { targetOf } from './aggregates.js';

export const TOP_N = 20;
const p2 = (n) => String(n).padStart(2, '0');
export const parseD = (s) => { const p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); };
export function weekStart(s) {
  const d = parseD(s);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Senin
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
}

// tanggal di bulan aktif yang ada packed > 0, urut naik
export function activeDates(records) {
  return Object.keys(records).filter(function (d) {
    const day = records[d] || {};
    return Object.keys(day).some(function (o) { return (day[o].packed || 0) > 0; });
  }).sort();
}

// minggu (Senin–Minggu) dalam bulan aktif; n = minggu ke-berapa di kalender bulan itu
export function weeksOfMonth(records) {
  const g = {};
  activeDates(records).forEach(function (d) { const k = weekStart(d); (g[k] = g[k] || []).push(d); });
  return Object.keys(g).sort().map(function (k) {
    const first = g[k][0].slice(0, 7) + '-01';
    const n = Math.round((parseD(k) - parseD(weekStart(first))) / 604800000) + 1;
    return { key: k, n: n, dates: g[k] };
  });
}

export function calcFromDates(records, dates, agg) {
  const map = {};
  dates.forEach(function (d) {
    const day = records[d] || {};
    Object.keys(day).forEach(function (o) {
      const packed = day[o].packed || 0;
      if (packed <= 0) return;
      const info = agg[o] || { status: 'DW On Call' };
      map[o] = map[o] || { value: 0, target: 0 };
      map[o].value += packed;
      map[o].target += targetOf(info.status);
    });
  });
  return map;
}

export function calcHourly(data, from, to, agg) {
  const map = {};
  Object.keys(data || {}).forEach(function (o) {
    const hrs = data[o] || {};
    const info = agg[o] || { status: 'DW On Call' };
    const perHour = Math.round(targetOf(info.status) / 8);
    let value = 0, cnt = 0;
    // rentang jam inklusif: "h16".."h23" dibandingkan sebagai string (selalu 3 karakter)
    Object.keys(hrs).forEach(function (k) {
      if (k < from || k > to) return;
      const v = hrs[k] || 0;
      if (v > 0) { value += v; cnt++; }
    });
    if (value > 0) map[o] = { value: value, target: perHour * cnt, hours: hrs, perHour: perHour };
  });
  return map;
}

export function rank(map, agg) {
  const rows = Object.keys(map).filter(function (o) { return map[o].value > 0; }).map(function (o) {
    const info = agg[o] || { name: o, agency: '-', status: 'DW On Call' };
    const m = map[o];
    return { opsId: o, name: info.name, agency: info.agency, status: info.status, value: m.value, target: m.target,
      pct: m.target > 0 ? Math.round(m.value / m.target * 100) : 0, hours: m.hours || null, perHour: m.perHour || 0 };
  });
  rows.sort(function (a, b) { return b.value - a.value || String(a.name).localeCompare(String(b.name)); });
  return rows.slice(0, TOP_N);
}
