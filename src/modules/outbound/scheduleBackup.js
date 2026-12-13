// Backup & riwayat perubahan Schedule Outbound — bagian MURNI (tanpa Firebase/DOM), dipindah dari schedule-backup.js lama.
// Dipakai scheduleBackupDb.js (simpan ke Firebase) dan ScheduleHistory.jsx (tampilan perbandingan Before vs After).

export const TZ = 'Asia/Jakarta';
export const DAY_ORDER = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const LABEL = { i: 'Sch Indicator', l: 'LH Scheme', r: 'Route', s: 'Slot', u: 'Unit Type', e: 'ETD Origin', d: 'Active Day' };
export const CMP_FIELDS = ['i', 'l', 'u', 'e', 'd']; // kolom yang dibandingkan (route + slot jadi kunci)
// Kalau jumlah baris turun di bawah separuh dari yang tersimpan, anggap Sheet lagi diedit/error dan jangan disimpan otomatis
export const GUARD_MIN_COUNT = 10;
export const GUARD_RATIO = 0.5;

const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const normTime = (v) => { const m = /^(\d{1,2}):(\d{2})/.exec(v); return m ? m[1].padStart(2, '0') + ':' + m[2] : v; };

// "Mon, Sun,Tue" -> "Sun,Mon,Tue" (urut kalender, supaya urutan penulisan di Sheet tidak dianggap perubahan)
export function normDays(v) {
  const parts = clean(v).split(/\s*[,;]\s*/).filter(Boolean);
  const idx = (x) => { const k = DAY_ORDER.findIndex((d) => x.toLowerCase().startsWith(d.toLowerCase())); return k < 0 ? 99 : k; };
  return parts.sort((a, b) => idx(a) - idx(b)).join(',');
}

// Baris jadwal (schedule.js) -> baris ringkas untuk disimpan { i, l, r, s, u, e, d }
export const normRow = (r) => ({ i: clean(r.ind), l: clean(r.lh), r: clean(r.route), s: clean(r.slot), u: clean(r.unit), e: normTime(clean(r.etd)), d: normDays(r.days) });
export const keyOf = (r) => r.r + '|' + r.s + '|' + r.d;
export const sortRows = (rows) => rows.slice().sort((a, b) => (keyOf(a) + a.l + a.u).localeCompare(keyOf(b) + b.l + b.u));
// Hasil siap simpan: dinormalisasi + diurutkan, jadi hash-nya stabil walau urutan baris di Sheet berubah
export const prepareRows = (rawRows) => sortRows(rawRows.map(normRow));

// Hash FNV-1a 32-bit + panjang string. Cukup buat deteksi "isinya sama"; bukan untuk keamanan.
export function hashRows(rows) {
  const str = JSON.stringify(rows);
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16) + '-' + str.length;
}

// Firebase mengembalikan array pendek sebagai array, tapi bisa jadi objek kalau ada lubang
export const toArr = (v) => (Array.isArray(v) ? v.filter(Boolean) : (v ? Object.values(v) : []));

// Waktu tampil selalu WIB (Asia/Jakarta), tidak tergantung zona waktu device
export const dateKey = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
export const timeLabel = (ms) => new Intl.DateTimeFormat('id-ID', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms)).replace('.', ':');
export const dateLabel = (ms) => new Date(ms).toLocaleDateString('id-ID', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const daysShow = (d) => (d && d.split(',').length === 7 ? 'Setiap Hari' : d);

// Perubahan antar dua versi. Kunci = route|slot|hari. Sisa yang route+slot-nya sama tapi harinya beda dipasangkan jadi "changed".
export function diffRows(oldRows, newRows) {
  const index = (rows) => { const m = new Map(), cnt = {}; rows.forEach((r) => { const k = keyOf(r); cnt[k] = (cnt[k] || 0) + 1; m.set(k + '#' + cnt[k], r); }); return m; };
  const om = index(oldRows), nm = index(newRows);
  const changes = [], removed = [], added = [];
  om.forEach((o, k) => {
    const n = nm.get(k);
    if (!n) { removed.push(o); return; }
    const f = CMP_FIELDS.filter((x) => o[x] !== n[x]);
    if (f.length) changes.push({ type: 'changed', route: n.r, slot: n.s, fields: f, before: o, after: n });
  });
  nm.forEach((n, k) => { if (!om.has(k)) added.push(n); });
  const used = new Set();
  removed.forEach((o) => {
    const j = added.findIndex((n, idx) => !used.has(idx) && n.r === o.r && n.s === o.s);
    if (j >= 0) {
      used.add(j);
      const n = added[j];
      changes.push({ type: 'changed', route: n.r, slot: n.s, fields: CMP_FIELDS.filter((x) => o[x] !== n[x]), before: o, after: n });
    } else changes.push({ type: 'removed', route: o.r, slot: o.s, before: o });
  });
  added.forEach((n, idx) => { if (!used.has(idx)) changes.push({ type: 'added', route: n.r, slot: n.s, after: n }); });
  changes.sort((a, b) => (a.route + '|' + a.slot).localeCompare(b.route + '|' + b.slot, undefined, { numeric: true }));
  return changes;
}

export function summarize(changes, total) {
  return {
    added: changes.filter((c) => c.type === 'added').length,
    removed: changes.filter((c) => c.type === 'removed').length,
    changed: changes.filter((c) => c.type === 'changed').length,
    total,
  };
}

// Sejajarkan jadwal SATU rute sebelum vs sesudah (kunci slot|hari; sisa dipasangkan lewat slot yang sama).
// Hasil: [{ st: 'same'|'changed'|'added'|'removed', b: baris lama|null, a: baris baru|null }]
export function alignRoute(oldR, newR) {
  const idx = (rows) => { const m = new Map(), c = {}; rows.forEach((r) => { const k = r.s + '|' + r.d; c[k] = (c[k] || 0) + 1; m.set(k + '#' + c[k], r); }); return m; };
  const om = idx(oldR), nm = idx(newR), out = [], rem = [], add = [];
  om.forEach((o, k) => {
    const n = nm.get(k);
    if (!n) { rem.push(o); return; }
    out.push({ st: CMP_FIELDS.some((f) => o[f] !== n[f]) ? 'changed' : 'same', b: o, a: n });
  });
  nm.forEach((n, k) => { if (!om.has(k)) add.push(n); });
  const used = new Set();
  rem.forEach((o) => {
    const j = add.findIndex((n, i) => !used.has(i) && n.s === o.s);
    if (j >= 0) { used.add(j); out.push({ st: 'changed', b: o, a: add[j] }); } else out.push({ st: 'removed', b: o, a: null });
  });
  add.forEach((n, i) => { if (!used.has(i)) out.push({ st: 'added', b: null, a: n }); });
  out.sort((x, y) => { const rx = x.a || x.b, ry = y.a || y.b; return String(rx.s).localeCompare(String(ry.s), undefined, { numeric: true }) || String(rx.d).localeCompare(String(ry.d)); });
  return out;
}

// Daftar rute yang berubah beserta perbandingannya: [{ route, rows: alignRoute(...), nChanged, nAdded, nRemoved }]
export function buildRouteComparison(oldRows, newRows, changes) {
  const routes = Array.from(new Set(toArr(changes).map((c) => c.route))).sort((a, b) => a.localeCompare(b));
  return routes.map((route) => {
    const rows = alignRoute(oldRows.filter((r) => r.r === route), newRows.filter((r) => r.r === route));
    return {
      route, rows,
      nChanged: rows.filter((x) => x.st === 'changed').length,
      nAdded: rows.filter((x) => x.st === 'added').length,
      nRemoved: rows.filter((x) => x.st === 'removed').length,
    };
  });
}

// Perlu ditahan? (jumlah baris anjlok drastis, kemungkinan Sheet lagi diedit/error)
export const shouldGuard = (current, newCount) => !!current && current.count > GUARD_MIN_COUNT && newCount < current.count * GUARD_RATIO;

// Baris untuk file Excel hasil unduh versi lama/baru (judul kolom sama dengan versi lama)
export const exportRows = (rows) => toArr(rows).map((r) => ({
  'Sch Indicator': r.i, 'LH Scheme': r.l, Route: r.r, Slot: r.s, 'Unit Type': r.u, 'ETD Origin': r.e, 'Schedule Active Day': r.d,
}));
