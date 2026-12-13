// Pre-Work by Attendance FMS + Summary per Vendor — aturan & hitungan murni (dipindah dari attendance-fms.js).
// Input: Raw Attendance dari FMS. Yang dicek hanya operator yang sudah Clock In; statusnya dari getPreWorkStatus()
// (sumber yang sama dengan modul Rest Time). Tidak ada DOM / variabel global di sini.
import { getWorkingDateStr, normalizeOpsId, pad2 } from './time.js';
import { PREWORK_MAX_AGE_HOURS, getPreWorkStatus, preWorkYMD } from './prework.js';

const ATTN_DEPTS = ['soc operator', 'eha operator', 'cache operator', 'soc pic'];
// Dept yang dihitung: SOC Operator, EHA Operator & SOC PIC persis, atau Cache Operator (nama dept yang mengandung "cache")
export function attnDeptAllowed(d) { d = String(d || '').trim().toLowerCase(); return ATTN_DEPTS.indexOf(d) >= 0 || d.indexOf('cache') >= 0; }

export const ATTN_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const ATTN_DAY = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
export const ATTN_LOG_MAX = 200;

const attnNorm = (h) => String(h == null ? '' : h).replace(/^\uFEFF/, '').trim().toLowerCase();

export function attnParseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Validasi tanggal: kalau "bulan" > 12 tapi "hari" <= 12 berarti urutannya kebalik (yyyy-dd-mm), ditukar otomatis
export function attnFixYmd(y, m, d) {
  if (+m > 12 && +d <= 12) { const t = m; m = d; d = t; }
  if (+m < 1 || +m > 12 || +d < 1 || +d > 31) return '';
  return y + '-' + m + '-' + d;
}

// Urutan tanggal format slash ("11/27/2026"): "mdy" (default export FMS) atau "dmy". Dideteksi per file dari kolom Clock In Date.
export function attnDetectDateOrder(values) {
  let a12 = 0, b12 = 0;
  values.forEach((v) => {
    const m = String(v || '').trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/); if (!m) return;
    if (+m[1] > 12) a12++; if (+m[2] > 12) b12++;
  });
  return a12 > b12 ? 'dmy' : 'mdy';
}

export function attnYmd(s, order) {
  s = String(s || '').trim(); if (!s) return '';
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return attnFixYmd(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? '20' + m[3] : m[3];
    const mo = order === 'dmy' ? m[2] : m[1], dy = order === 'dmy' ? m[1] : m[2];
    return attnFixYmd(y, mo.padStart(2, '0'), dy.padStart(2, '0'));
  }
  const d = new Date(s); return isNaN(d) ? '' : getWorkingDateStr(d);
}

export function attnShiftBucket(startTime) {
  const m = String(startTime || '').match(/(\d{1,2}):\d{2}/); if (!m) return '';
  const h = +m[1]; return h <= 7 ? '1' : (h <= 15 ? '2' : '3');
}

// Satu baris per OpsID per Clock In Date (ambil clock in paling awal). Baris tanpa Clock In dibuang.
export function attnBuildRows(rows) {
  if (!rows.length) return { error: 'File kosong.' };
  const head = rows[0].map(attnNorm), ix = (n) => head.indexOf(n);
  const iId = ix('staff id'), iName = ix('staff name'), iCd = ix('clock in date'), iCt = ix('clock in time');
  const missing = [['Staff ID', iId], ['Staff Name', iName], ['Clock In Date', iCd], ['Clock In Time', iCt]].filter((p) => p[1] < 0).map((p) => p[0]);
  if (missing.length) return { error: 'Kolom tidak ditemukan: ' + missing.join(', ') + '. Pastikan ini file Raw Attendance dari FMS.' };
  const iAg = ix('agency'), iShift = ix('shift name'), iStart = ix('start time'), iSt = ix('clock in status');
  let iDept = ix('event department'); if (iDept < 0) iDept = ix('profile department');
  const get = (r, i) => (i < 0 ? '' : String(r[i] == null ? '' : r[i]).trim());
  const order = attnDetectDateOrder(rows.slice(1).map((r) => get(r, iCd)));
  const map = {}; let skipped = 0, excluded = 0, totalRows = 0;
  rows.slice(1).forEach((r) => {
    const id = normalizeOpsId(get(r, iId)); if (!id) return;
    totalRows++;
    const cd = attnYmd(get(r, iCd), order), ct = get(r, iCt);
    if (!cd || !ct) { skipped++; return; }
    if (!attnDeptAllowed(get(r, iDept))) { excluded++; return; } // auto filter: hanya SOC Operator, EHA Operator, Cache Operator & SOC PIC
    const rec = { opsId: id, name: get(r, iName), agency: get(r, iAg), dept: get(r, iDept), start: get(r, iStart), shiftName: get(r, iShift), shift: attnShiftBucket(get(r, iStart)), date: cd, time: ct, status: get(r, iSt) };
    const key = id.toLowerCase() + '|' + cd;
    if (!map[key] || rec.time < map[key].time) map[key] = rec;
  });
  const list = Object.keys(map).map((k) => map[k]);
  const dates = list.map((r) => r.date).sort();
  return { list, skipped, excluded, totalRows, min: dates[0] || '', max: dates[dates.length - 1] || '' };
}

// ----- penyimpanan: baris disimpan sebagai array pendek (urutan kolom ini) supaya ukuran kecil -----
export const attnRowToArr = (r) => [r.opsId, r.name, r.agency, r.dept, r.shiftName, r.shift, r.date, r.time, r.status, r.start];
export function attnRowFromArr(a) {
  const raw = a[6] || '', p = raw.split('-'); // bersihkan tanggal kebalik dari data lama di Firebase
  const date = p.length === 3 ? attnFixYmd(p[0], p[1], p[2]) : raw;
  return { opsId: a[0] || '', name: a[1] || '', agency: a[2] || '', dept: a[3] || '', shiftName: a[4] || '', shift: a[5] || '', date, time: a[7] || '', status: a[8] || '', start: a[9] || '' };
}

// Satu baris per OpsID + tanggal (ambil Clock In paling awal)
export function attnDedupeRows(list) {
  const map = {};
  list.forEach((r) => { const k = String(r.opsId).toLowerCase() + '|' + r.date; if (!map[k] || r.time < map[k].time) map[k] = r; });
  return Object.keys(map).map((k) => map[k]);
}

// Data bersih + meta dengan min/max dihitung ulang dari data yang sudah bersih
export function attnPrepare(list, meta) {
  const rows = attnDedupeRows(list.filter((r) => r.date));
  const dates = rows.map((r) => r.date).sort();
  return { rows, meta: Object.assign({}, meta, { min: dates[0] || '', max: dates[dates.length - 1] || '' }) };
}

export function attnInfoText(m) {
  return m.fileName + ' · ' + m.count + ' absen (' + m.min + ' s/d ' + m.max + ')' + (m.skipped ? ' · ' + m.skipped + ' baris tanpa Clock In diabaikan' : '')
    + (m.excluded ? ' · ' + m.excluded + ' absen dept lain diabaikan (hanya SOC Operator, EHA Operator, Cache Operator & SOC PIC)' : '')
    + (m.importedBy ? ' · diimport ' + m.importedBy + ' ' + m.importedAt : '');
}

// MODE TUMPUK: data lama dipertahankan. Kunci = OpsID + Clock In Date; kunci sama di file baru = baris lama diganti.
export function attnComputeMerge(existing, list) {
  const map = {}; let added = 0, updated = 0, changed = 0;
  existing.forEach((r) => { map[r.opsId.toLowerCase() + '|' + r.date] = r; });
  const hadOld = existing.length > 0, sig = (r) => attnRowToArr(r).join('\u0001');
  list.forEach((r) => {
    const k = r.opsId.toLowerCase() + '|' + r.date;
    if (map[k]) { updated++; if (sig(map[k]) !== sig(r)) changed++; } else added++;
    map[k] = r;
  });
  return { merged: Object.keys(map).map((k) => map[k]), added, updated, changed, hadOld };
}

// OpsID di file yang belum terdaftar di master karyawan. loaded=false kalau master belum termuat.
export function attnMasterMissing(master, list) {
  const keys = Object.keys(master || {});
  if (!keys.length) return { loaded: false, missing: [] };
  const have = {}, seen = {}, missing = [];
  keys.forEach((k) => { have[k.toLowerCase()] = 1; });
  list.forEach((r) => { const k = r.opsId.toLowerCase(); if (!have[k] && !seen[k]) { seen[k] = 1; missing.push({ opsId: r.opsId, name: r.name }); } });
  return { loaded: true, missing };
}

const utc = (ymd) => { const p = ymd.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); };
const utcYmd = (d) => d.toISOString().slice(0, 10);
export { utc as attnUtc, utcYmd as attnUtcYmd };

export function attnPvDate(ymd) { const p = String(ymd || '').split('-'); return p.length === 3 ? (+p[2]) + ' ' + ATTN_MON[+p[1] - 1] + ' ' + p[0] : '-'; }
export function attnPvRange(a, b) {
  if (!a) return '-';
  if (a === b) return attnPvDate(a);
  return a.slice(0, 7) === b.slice(0, 7) ? (+a.slice(8)) + '–' + attnPvDate(b) : attnPvDate(a) + ' – ' + attnPvDate(b);
}
// Peringatan di preview: rentang file terpaut > 7 hari dari data yang sudah ada = kemungkinan salah file / salah bulan
export function attnPreviewWarnings(existing, res, mm) {
  const warns = [];
  if (existing.length) {
    const dates = existing.map((r) => r.date).sort(), exMin = dates[0], exMax = dates[dates.length - 1];
    const day = 86400000;
    const gap = res.min > exMax ? Math.round((utc(res.min) - utc(exMax)) / day) : (res.max < exMin ? Math.round((utc(exMin) - utc(res.max)) / day) : 0);
    if (gap > 7) warns.push('⚠️ Rentang file (' + attnPvRange(res.min, res.max) + ') terpaut ' + gap + ' hari dari data yang sudah ada (' + attnPvRange(exMin, exMax) + '). Pastikan ini file yang benar.');
  }
  if (!mm.loaded) warns.push('ℹ️ Data master karyawan belum termuat, jadi pengecekan OpsID belum bisa dilakukan.');
  return warns;
}

// ===== Pre-Work per baris absen =====
// Pre-Work biasanya diisi ~1 jam sebelum shift mulai, jadi untuk shift lewat tengah malam tanggalnya bisa hari sebelumnya.
// Cari isian Pre-Work yang timestamp-nya jatuh di jendela [Start - 3 jam, Start + 2 jam]; kalau tidak ada, pakai tanggal (Start - 1 jam).
export function attnPwDate(r, index) {
  const s = r.start ? new Date(r.start.replace(' ', 'T')) : null;
  if (!s || isNaN(s)) return r.date;
  const byDate = index[r.opsId.toLowerCase()] || {}, lo = s.getTime() - 3 * 3600000, hi = s.getTime() + 2 * 3600000;
  let hit = null;
  Object.keys(byDate).forEach((d) => { byDate[d].forEach((e) => { if (e.ts >= lo && e.ts <= hi && (!hit || e.ts > hit.ts)) hit = { d, ts: e.ts }; }); });
  return hit ? hit.d : preWorkYMD(new Date(s.getTime() - 3600000));
}
// Waktu Clock In FMS (ms) = "Clock In Date" + "Clock In Time" (BUKAN r.start, itu jam mulai shift)
export function attnClockInMs(r) {
  const m = String(r.time || '').match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!r.date || !m) return null;
  const d = new Date(r.date + 'T' + m[1].padStart(2, '0') + ':' + m[2] + ':' + (m[3] || '00'));
  return isNaN(d) ? null : d.getTime();
}
// Clock In FMS kadang hanya "08:17" (tanpa detik). Kalau begitu Clock In dianggap di akhir menit itu (08:17:59),
// supaya submit Pre-Work di menit yang sama tidak salah dibilang telat.
export function attnClockInHasSeconds(r) { return /^\d{1,2}:\d{2}:\d{2}/.test(String(r.time || '')); }
// Aturan: Pre-Work harus disubmit SEBELUM Clock In.
//  - submit lebih dari 3 jam sebelum Clock In = EXPIRED
//  - submit SETELAH Clock In (jam Submit Pre-Work > jam Clock In) = TELAT_SUBMIT
// UNFIT tetap diprioritaskan (tidak diubah jadi Expired / Telat Submit).
export function attnPwFor(r, pwState) {
  const pwDate = attnPwDate(r, pwState.index);
  let pw = getPreWorkStatus(pwState, r.opsId, pwDate);
  const ci = attnClockInMs(r);
  if (ci !== null && pw.ts && pw.code !== 'UNFIT') {
    const ciEnd = ci + (attnClockInHasSeconds(r) ? 0 : 59999);
    if ((ci - pw.ts) > PREWORK_MAX_AGE_HOURS * 3600000) pw = { code: 'EXPIRED', status: pw.status, ts: pw.ts };
    else if (pw.ts > ciEnd) pw = { code: 'TELAT_SUBMIT', status: 'Telat Submit', ts: pw.ts }; // status ikut diganti: UI yang belum kenal kode ini jatuh ke teks status
  }
  return { pwDate, pw };
}
export function attnGroupOf(code) {
  if (code === 'FIT' || code === 'UNFIT' || code === 'EMPTY' || code === 'OTHER') return 'sudah';
  return (code === 'BELUM_SUBMIT' || code === 'EXPIRED' || code === 'TELAT_SUBMIT') ? 'belum' : 'na';
}
export function attnSubmitParts(ts, refDate) {
  if (!ts) return null;
  const d = new Date(ts);
  const jam = pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  const tgl = pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
  return { jam, tgl, beda: preWorkYMD(d) !== refDate, ddmm: pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) };
}
export function attnSubmitText(ts) {
  if (!ts) return '';
  const p = attnSubmitParts(ts, '');
  return p.tgl + ' ' + p.jam;
}
export function attnStatusLabel(pw) {
  switch (pw.code) {
    case 'FIT': return 'FIT'; case 'UNFIT': return 'UNFIT'; case 'BELUM_SUBMIT': return 'Belum Submit'; case 'EXPIRED': return 'Expired'; case 'TELAT_SUBMIT': return 'Telat Submit';
    case 'EMPTY': return 'Status Kosong'; case 'OTHER': return pw.status;
    default: return 'N/A';
  }
}

const toMin = (t) => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})/); return m ? (+m[1]) * 60 + (+m[2]) : null; };
// f = { start, end, timeFrom, timeTo, dept, status, search }
export function attnVisibleRows(rows, f, pwState, now = new Date()) {
  let start = f.start, end = f.end || start;
  if (!start) start = end = getWorkingDateStr(now);
  if (end < start) { const x = start; start = end; end = x; }
  const mFrom = toMin(f.timeFrom), mTo = toMin(f.timeTo);
  const q = String(f.search || '').toLowerCase().trim();
  const base = [];
  rows.forEach((r) => {
    if (r.date < start || r.date > end) return;
    if (mFrom !== null || mTo !== null) {
      const t = toMin(r.time); if (t === null) return;
      if (mFrom !== null && mTo !== null) { if (!(mFrom <= mTo ? (t >= mFrom && t <= mTo) : (t >= mFrom || t <= mTo))) return; }
      else if (mFrom !== null) { if (t < mFrom) return; }
      else if (t > mTo) return;
    }
    if (f.dept !== 'All' && r.dept !== f.dept) return;
    if (q && r.opsId.toLowerCase().indexOf(q) < 0 && r.name.toLowerCase().indexOf(q) < 0) return;
    const x = attnPwFor(r, pwState);
    base.push({ r, pw: x.pw, pwDate: x.pwDate, group: attnGroupOf(x.pw.code) });
  });
  const shown = base.filter((x) => f.status === 'All' || f.status === x.group || (f.status === 'unfit' && x.pw.code === 'UNFIT'));
  // Urut berdasarkan Clock In: terbaru (jam paling akhir) di atas
  const timeKey = (r) => { const t = String(r.time || '').split(':'); return r.date + ' ' + (t[0] || '0').padStart(2, '0') + ':' + (t[1] || '0').padStart(2, '0') + ':' + (t[2] || '0').padStart(2, '0'); };
  shown.sort((a, b) => timeKey(b.r).localeCompare(timeKey(a.r)));
  return { base, shown };
}

// ===== Summary Achievement per Vendor =====
export const ATTN_SUM_GREEN = 95, ATTN_SUM_YELLOW = 80; // ambang warna (%)
export const ATTN_SUM_MODES = [['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']];
export function attnPeriodKey(ymd, mode) {
  if (mode === 'monthly') return ymd.slice(0, 7);
  if (mode === 'weekly') { const d = utc(ymd); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return utcYmd(d); } // Senin minggu tsb
  return ymd;
}
export function attnPeriodBounds(key, mode) {
  if (mode === 'monthly') { const y = +key.slice(0, 4), m = +key.slice(5, 7); return [key + '-01', utcYmd(new Date(Date.UTC(y, m, 0)))]; }
  if (mode === 'weekly') { const d = utc(key); d.setUTCDate(d.getUTCDate() + 6); return [key, utcYmd(d)]; }
  return [key, key];
}
export function attnPeriodLabel(key, mode) {
  if (mode === 'monthly') return ATTN_MON[+key.slice(5, 7) - 1] + ' ' + key.slice(0, 4);
  const d = utc(key);
  if (mode === 'daily') return ATTN_DAY[d.getUTCDay()] + ', ' + pad2(d.getUTCDate()) + ' ' + ATTN_MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  const e = utc(key); e.setUTCDate(e.getUTCDate() + 6);
  const th = utc(key); th.setUTCDate(th.getUTCDate() + 3); // minggu ISO ditentukan hari Kamis
  const wk = Math.ceil(((th - Date.UTC(th.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
  return 'W' + wk + ' · ' + pad2(d.getUTCDate()) + ' ' + ATTN_MON[d.getUTCMonth()] + ' – ' + pad2(e.getUTCDate()) + ' ' + ATTN_MON[e.getUTCMonth()] + ' ' + e.getUTCFullYear();
}
const ATTN_SUM_MIN_DAYS = { daily: 1, weekly: 7, monthly: 28 };
// Weekly baru tampil kalau rentang >= 7 hari, Monthly kalau >= 28 hari (Daily selalu tampil)
export function attnSumVisible(mode, b) {
  if (!b.start) return mode === 'daily';
  const span = Math.round((utc(b.end) - utc(b.start)) / 86400000) + 1;
  return span >= ATTN_SUM_MIN_DAYS[mode];
}
export const attnSumClass = (pct) => (pct >= ATTN_SUM_GREEN ? 'sum-g' : (pct >= ATTN_SUM_YELLOW ? 'sum-y' : 'sum-r'));
export const attnSumPct = (c) => (c && c.t ? (c.s / c.t) * 100 : null);

// f = { start, end, dept }
export function attnSumBase(rows, f, pwState) {
  let start = f.start, end = f.end || start;
  if (!start) start = end;
  if (end < start) { const x = start; start = end; end = x; }
  const base = [];
  if (start) rows.forEach((r) => {
    if (r.date < start || r.date > end) return;
    if (f.dept !== 'All' && r.dept !== f.dept) return;
    const x = attnPwFor(r, pwState);
    base.push({ r, pw: x.pw, pwDate: x.pwDate, group: attnGroupOf(x.pw.code) });
  });
  return { base, start, end };
}

export function attnSummaryData(mode, b) {
  const per = {}, vSet = {}, grand = {}, grandAll = { t: 0, s: 0, b: 0, u: 0 };
  const tally = (c, x) => { c.t++; if (x.group === 'sudah') c.s++; else if (x.group === 'belum') c.b++; if (x.pw.code === 'UNFIT') c.u++; };
  b.base.forEach((x) => {
    const ag = String(x.r.agency || '').trim() || '(Tanpa Agency)', k = attnPeriodKey(x.r.date, mode);
    vSet[ag] = (vSet[ag] || 0) + 1;
    const o = per[k] || (per[k] = { cells: {}, tot: { t: 0, s: 0, b: 0, u: 0 } });
    tally(o.cells[ag] || (o.cells[ag] = { t: 0, s: 0, b: 0, u: 0 }), x);
    tally(o.tot, x);
    tally(grand[ag] || (grand[ag] = { t: 0, s: 0, b: 0, u: 0 }), x);
    tally(grandAll, x);
  });
  const vendors = Object.keys(vSet).sort((a, c) => vSet[c] - vSet[a] || a.localeCompare(c));
  const periods = Object.keys(per).sort().reverse().map((k) => { // terbaru di atas
    const bd = attnPeriodBounds(k, mode);
    return { key: k, label: attnPeriodLabel(k, mode), partial: bd[0] < b.start || bd[1] > b.end, cells: per[k].cells, tot: per[k].tot };
  });
  return { periods, vendors, grand, grandAll };
}

export const attnSumVendorOf = (r) => String(r.agency || '').trim() || '(Tanpa Agency)';
export function attnDrillItems(b, mode, key, vendor) {
  return b.base.filter((x) => (key === '*' || attnPeriodKey(x.r.date, mode) === key) && (vendor === '*' || attnSumVendorOf(x.r) === vendor))
    .sort((a, c) => { // Belum submit dulu, lalu urut tanggal & nama
      const ga = a.group === 'sudah' ? 1 : 0, gc = c.group === 'sudah' ? 1 : 0;
      return ga - gc || a.r.date.localeCompare(c.r.date) || String(a.r.name).localeCompare(String(c.r.name));
    });
}
export function attnDrillFilterItems(items, filter) {
  return items.filter((x) => {
    if (filter === 'all') return true;
    if (filter === 'unfit') return x.pw.code === 'UNFIT';
    return filter === 'sudah' ? x.group === 'sudah' : x.group !== 'sudah';
  });
}

// ===== CSV =====
const q = (s) => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"';
export function attnCsv(shown) {
  const lines = [['Date', 'OpsID', 'Name', 'Agency', 'Departement', 'Shift', 'Clock In FMS', 'Status Absen', 'Pre-Work Status', 'Jam Submit Pre-Work'].map(q).join(',')];
  shown.forEach((x) => { const r = x.r; lines.push([r.date, r.opsId, r.name, r.agency, r.dept, r.shiftName, r.time, r.status, attnStatusLabel(x.pw), attnSubmitText(x.pw.ts)].map(q).join(',')); });
  return '\uFEFF' + lines.join('\r\n');
}
export function attnSumCsv(b) {
  const lines = [['Level', 'Periode', 'Vendor', 'Total Clock In', 'Sudah Isi', 'Belum Isi', 'Un-Fit', 'Achievement (%)'].map(q).join(',')];
  ATTN_SUM_MODES.forEach((m) => {
    if (!attnSumVisible(m[0], b)) return;
    const d = attnSummaryData(m[0], b);
    const push = (label, vendor, c) => { if (c && c.t) lines.push([m[1], label, vendor, c.t, c.s, c.b, c.u, attnSumPct(c).toFixed(1)].map(q).join(',')); };
    d.periods.forEach((p) => { d.vendors.forEach((a) => push(p.label, a, p.cells[a])); push(p.label, 'TOTAL', p.tot); });
    d.vendors.forEach((a) => push('TOTAL (rentang tanggal)', a, d.grand[a])); push('TOTAL (rentang tanggal)', 'TOTAL', d.grandAll);
  });
  return '\uFEFF' + lines.join('\r\n');
}
export function attnDrillCsv(list) {
  const lines = [['Date', 'OpsID', 'Name', 'Agency', 'Departement', 'Shift', 'Clock In FMS', 'Status Absen', 'Pre-Work Status', 'Jam Submit Pre-Work'].map(q).join(',')];
  list.forEach((x) => { const r = x.r; lines.push([r.date, r.opsId, r.name, r.agency, r.dept, r.shiftName, String(r.time || '').slice(0, 5), r.status, attnStatusLabel(x.pw), attnSubmitText(x.pw.ts)].map(q).join(',')); });
  return '\uFEFF' + lines.join('\r\n');
}
