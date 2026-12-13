// Schedule Outbound (Google Sheet "Schedule V.5"): baca CSV, ubah jadi baris jadwal, dan hitung "Next Slot & Next Depart".
// Dipindah dari schedule-outbound.js. Bagian murni (parse, jadwal aktif, next depart) tanpa DOM dan bisa dites;
// fetch ke Sheet ada di bawah (fetchScheduleRows) dan baru menyentuh `document` saat JSONP dipakai.

export const SCHED_SHEET_ID = '1vuJf4-_9sVpWI2WnokZxVCcOyIrnci-qQckxoabNQ8w';
export const SCHED_SHEET_NAME = 'Schedule V.5';
export const SCHED_SHEET_GID = '1130982389';
export const SCHED_BASE = 'https://docs.google.com/spreadsheets/d/' + SCHED_SHEET_ID;
export const SCHED_POLL_MS = 30 * 1000; // auto-refresh tiap 30 detik
// Index kolom (0-based): B=1, C=2, D=3, E=4, U=20, X=23, AC=28, AP=41
export const COL = { cot: 1, ind: 2, lh: 3, route: 4, slot: 20, unit: 23, etd: 28, days: 41 };

export function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur.length || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

// Baris mentah Sheet -> baris jadwal. Header = baris yang kolom D-nya "LH Scheme"; data mulai setelahnya.
export function parseScheduleRows(all) {
  let start = all.findIndex((r) => /lh\s*scheme/i.test(String(r[COL.lh] || '')));
  start = start >= 0 ? start + 1 : 2;
  const get = (r, i) => String(r[i] == null ? '' : r[i]).trim();
  return all.slice(start).map((r) => ({
    cot: get(r, COL.cot), ind: get(r, COL.ind), lh: get(r, COL.lh), route: get(r, COL.route), slot: get(r, COL.slot),
    unit: get(r, COL.unit), etd: get(r, COL.etd), days: get(r, COL.days),
  })).filter((r) => /\S\s*>\s*\S/.test(r.route)); // buang baris kosong & catatan (mis. "Live 13 Nov")
}

// Tanda perubahan isi jadwal (dipakai supaya tampilan tidak dirender ulang kalau Sheet tidak berubah)
export const scheduleSignature = (rows, now = new Date()) =>
  now.getDay() + '|' + JSON.stringify(rows.map((r) => [r.cot, r.ind, r.lh, r.route, r.slot, r.unit, r.etd, r.days]));

const DAY_MAP = [['sun', 'min'], ['mon', 'sen'], ['tue', 'sel'], ['wed', 'rab'], ['thu', 'kam'], ['fri', 'jum'], ['sat', 'sab']];
const DAILY_RE = /daily|everyday|setiap hari|all/;
const dayMatches = (s, date) => { const d = DAY_MAP[date.getDay()]; return s.split(/[,;/&\s]+/).some((tok) => tok && (tok.startsWith(d[0]) || tok.startsWith(d[1]))); };

// Filter "Aktif Hari Ini" di tabel jadwal: kolom hari kosong dianggap tidak aktif
export function isActiveToday(daysStr, now = new Date()) {
  const s = String(daysStr || '').toLowerCase();
  if (!s) return false;
  if (DAILY_RE.test(s)) return true;
  return dayMatches(s, now);
}
// Dipakai Next Depart: kolom hari kosong dianggap setiap hari
export function activeOnDate(daysStr, date) {
  const s = String(daysStr || '').toLowerCase().trim();
  if (!s || DAILY_RE.test(s)) return true;
  return dayMatches(s, date);
}

const nrm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const destOf = (route) => { const i = String(route || '').indexOf('>'); return nrm(i >= 0 ? String(route).slice(i + 1) : route); };
const hubsOfDest = (dest) => Array.from(new Set(dest.split(/\s*>\s*|\s+-\s+/).filter(Boolean)));
const parseEtd = (s) => { const m = String(s || '').match(/(\d{1,2})[:.](\d{2})/); return m ? [parseInt(m[1], 10), parseInt(m[2], 10)] : null; };

// ETD Origin terdekat (>= jam device) untuk satu rute, sampai 7 hari ke depan. Baris dengan indikator "Off" dilewati.
// Hasil: { slot, cot, etd:'HH:MM', mins (menit dari sekarang), off (berapa hari lagi) } atau null.
export function nextDeparture(rows, label, hubs, now = new Date()) {
  const lab = nrm(label);
  const hubSet = new Set((hubs || []).map(nrm));
  let cand = rows.filter((r) => nrm(r.route) === lab || destOf(r.route) === lab);
  if (!cand.length) cand = rows.filter((r) => { const h = hubsOfDest(destOf(r.route)); return h.length === hubSet.size && h.every((x) => hubSet.has(x)); });
  cand = cand.filter((r) => !/^off$/i.test(String(r.ind || '').trim()) && parseEtd(r.etd));
  if (!cand.length) return null;
  for (let off = 0; off <= 7; off++) {
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off);
    let best = null;
    cand.forEach((r) => {
      if (!activeOnDate(r.days, base)) return;
      const hm = parseEtd(r.etd);
      const t = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hm[0], hm[1]);
      if (t < now) return;
      if (!best || t < best.t) best = { t, r };
    });
    if (best) {
      const hm = parseEtd(best.r.etd);
      return { slot: best.r.slot, cot: best.r.cot || '', etd: String(hm[0]).padStart(2, '0') + ':' + String(hm[1]).padStart(2, '0'), mins: Math.round((best.t - now) / 60000), off };
    }
  }
  return null;
}

// Info siap tampil dari hasil nextDeparture: hitung mundur, urgent (<=30 menit hari ini), soon (<=60 menit), awalan hari
export function departInfo(nx) {
  if (!nx) return null;
  const h = Math.floor(nx.mins / 60), m = nx.mins % 60;
  return {
    nx, cd: h > 0 ? h + 'j ' + m + 'm' : m + 'm',
    urgent: nx.off === 0 && nx.mins <= 30, soon: nx.off === 0 && nx.mins <= 60,
    dayPrefix: nx.off === 1 ? 'Besok · ' : nx.off > 1 ? '+' + nx.off + ' hari · ' : '',
    golden: /golden/i.test(nx.cot || ''),
  };
}

// ----- ambil data dari Sheet (CSV gviz -> CSV export -> JSONP) -----
async function fetchRowsCsv() {
  const urls = [SCHED_BASE + '/gviz/tq?tqx=out:csv&gid=' + SCHED_SHEET_GID, SCHED_BASE + '/export?format=csv&gid=' + SCHED_SHEET_GID];
  let lastErr;
  for (const u of urls) {
    try {
      const res = await fetch(u + '&_=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const text = await res.text();
      if (/^\s*<(!doctype|html)/i.test(text)) throw new Error('Sheet belum public');
      return parseCSV(text);
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

// JSONP lewat <script> (tidak kena CORS). Dicoba hanya kalau CSV gagal.
function fetchRowsJsonp() {
  return new Promise((resolve, reject) => {
    const cb = '__schedCb' + Date.now();
    const sc = document.createElement('script');
    const timer = setTimeout(() => { cleanup(); reject(new Error('JSONP timeout')); }, 15000);
    function cleanup() { clearTimeout(timer); try { delete window[cb]; } catch { window[cb] = undefined; } sc.remove(); }
    window[cb] = (resp) => {
      cleanup();
      if (!resp || resp.status === 'error' || !resp.table) { reject(new Error('JSONP error: ' + JSON.stringify((resp && resp.errors) || resp))); return; }
      resolve(resp.table.rows.map((r) => (r.c || []).map((c) => (c ? (c.f != null ? c.f : (c.v != null ? c.v : '')) : ''))));
    };
    sc.onerror = () => { cleanup(); reject(new Error('JSONP diblokir')); };
    sc.src = SCHED_BASE + '/gviz/tq?tqx=out:json;responseHandler:' + cb + '&headers=0&gid=' + SCHED_SHEET_GID;
    document.head.appendChild(sc);
  });
}

// Mengembalikan baris jadwal, atau melempar Error berisi alasan kedua percobaan.
export async function fetchScheduleRows() {
  const errs = [];
  let all = null;
  try { all = await fetchRowsCsv(); } catch (e) { errs.push('CSV: ' + e.message); }
  if (!all) { try { all = await fetchRowsJsonp(); } catch (e) { errs.push('JSONP: ' + e.message); } }
  if (!all) throw new Error(errs.join(' | '));
  return parseScheduleRows(all);
}
