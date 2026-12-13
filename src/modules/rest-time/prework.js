// Pre-Work Status (Google Sheet "PreWork Helper"): baca sheet, cocokkan nama, status, dan gerbang Check In.
// Dipindah apa adanya dari prework-data.js & checkin-blockers.js. Bedanya: tidak ada variabel global — hasil baca
// sheet dikembalikan sebagai objek, dan fungsi status/gerbang menerima `pw` = { state, index, nameIndex }.
//   state: "loading" | "ready" | "error"
//   index:     { opsLower: { "YYYY-MM-DD": [ { ts, status, nm } ] } }
//   nameIndex: { namaNormal: { "YYYY-MM-DD": { ts, ops, status } } }
// Sheet harus bisa dibaca via link ("Anyone with the link can view").
//  - "Pre-Work Operator": A (Timestamp), D (Ops ID), E (Nama), J (DATE), K (OpsXXX), M (Status)
//  - "Raw Data" (master): A (OPS ID), B (Staff Name)
import { getWorkingDateStr } from './time.js';

export const PREWORK_SHEET_ID = '1vuJf4-_9sVpWI2WnokZxVCcOyIrnci-qQckxoabNQ8w';
export const PREWORK_SHEET_NAME = 'Pre-Work Operator';
export const PREWORK_RAW_SHEET_NAME = 'Raw Data';
export const PREWORK_REFRESH_MS = 60000;
// Umur maksimal Pre-Work (jam) dihitung dari jam submit sampai jam Check In
export const PREWORK_MAX_AGE_HOURS = 3;

export function preWorkYMD(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export function preWorkNormName(n) {
  return String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Terima cell gviz ({v, f}). Return Date atau null. order: "dmy" (Timestamp) / "mdy" (kolom DATE).
export function preWorkParseDate(cell, order) {
  if (!cell || cell.v === null || cell.v === undefined) return null;
  const v = cell.v;
  if (v instanceof Date) return v;
  // serial number Google Sheets (mis. 46337 = 2026-11-11), kolom DATE kadang kebaca angka
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(1899, 11, 30 + Math.floor(v));
  if (typeof v === 'string') {
    let m = v.match(/^Date\((\d+),\s*(\d+),\s*(\d+)(?:,\s*(\d+),\s*(\d+),\s*(\d+))?/);
    if (m) return new Date(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) {
      const a = +m[1], b = +m[2];
      const day = order === 'mdy' ? b : a;
      const mon = order === 'mdy' ? a : b;
      const dt = new Date(+m[3], mon - 1, day, +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
      // tolak tanggal ngaco (bulan >12 / hari tidak valid) biar tidak rollover diam-diam
      if (mon < 1 || mon > 12 || dt.getMonth() !== mon - 1 || dt.getDate() !== day) return null;
      return dt;
    }
  }
  return null;
}

export function preWorkBuildIndex(resp) {
  const rows = (resp && resp.table && resp.table.rows) || [];
  const idx = {}, nameIdx = {};
  rows.forEach(function (row) {
    const c = row.c || [];
    const val = function (i) { return c[i] && c[i].v !== null && c[i].v !== undefined ? String(c[i].v).trim() : ''; };
    // urutan select: A(0) Timestamp, D(1) Ops ID, E(2) Nama, J(3) DATE, K(4) OpsXXX, M(5) Status
    const opsOrig = val(4) || (val(1) ? 'Ops' + val(1) : '');
    if (!opsOrig) return;
    const ops = opsOrig.toLowerCase();
    const tsDate = preWorkParseDate(c[0], 'dmy');
    if (!tsDate) return; // baris header / baris rusak
    const dayDate = preWorkParseDate(c[3], 'mdy') || tsDate;
    const dateStr = preWorkYMD(dayDate);
    const status = val(5).toUpperCase();
    const ts = tsDate.getTime();
    const nm = preWorkNormName(val(2));
    if (!idx[ops]) idx[ops] = {};
    if (!idx[ops][dateStr]) idx[ops][dateStr] = [];
    idx[ops][dateStr].push({ ts: ts, status: status, nm: nm });
    if (nm) {
      if (!nameIdx[nm]) nameIdx[nm] = {};
      const prevN = nameIdx[nm][dateStr];
      if (!prevN || ts >= prevN.ts) nameIdx[nm][dateStr] = { ts: ts, ops: opsOrig, status: status };
    }
  });
  return { idx: idx, nameIdx: nameIdx };
}

export function preWorkBuildRaw(resp) {
  const rows = (resp && resp.table && resp.table.rows) || [];
  const byOps = {}, byName = {};
  rows.forEach(function (row) {
    const c = row.c || [];
    const ops = c[0] && c[0].v !== null && c[0].v !== undefined ? String(c[0].v).trim() : '';
    const nm = preWorkNormName(c[1] && c[1].v);
    if (!/^ops\d+$/i.test(ops) || !nm) return; // skip header / baris kosong
    byOps[ops.toLowerCase()] = nm;
    if (byName[nm] === undefined) byName[nm] = ops;
    else if (byName[nm] !== null && byName[nm].toLowerCase() !== ops.toLowerCase()) byName[nm] = null; // null = nama dobel dgn OpsID beda
  });
  return { byOps: byOps, byName: byName };
}

// Levenshtein distance (toleransi typo / beda pemisah kata di nama)
export function preWorkLev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = [];
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

// Kemiripan huruf (spasi dibuang), 0..1
export function preWorkSimilarity(a, b) {
  const sa = a.replace(/ /g, ''), sb = b.replace(/ /g, '');
  if (!sa || !sb) return 0;
  if (sa === sb) return 1;
  return 1 - preWorkLev(sa, sb) / Math.max(sa.length, sb.length);
}

// Cocokkan nama Pre-Work vs nama yang diharapkan. Toleran singkatan, urutan, typo & beda spasi.
// Salah satu kosong -> dianggap cocok (tidak bisa diverifikasi, jangan buang data).
export function preWorkNameMatch(a, b) {
  if (!a || !b) return true;
  if (a === b) return true;
  const ta = a.split(' '), tb = b.split(' ');
  const small = ta.length <= tb.length ? ta : tb;
  const big = ta.length <= tb.length ? tb : ta;
  const hit = small.filter(function (w) { return big.indexOf(w) !== -1; }).length;
  if (hit >= Math.max(1, Math.ceil(small.length * 0.6))) return true;
  return preWorkSimilarity(a, b) >= 0.75;
}

// Cari entri Pre-Work by nama di tanggal tertentu: exact dulu, lalu fuzzy (lebih ketat, kemiripan huruf >= 0.8)
export function preWorkFindByName(nameIndex, nm, dateStr) {
  if (!nm) return null;
  if (nameIndex[nm] && nameIndex[nm][dateStr]) return nameIndex[nm][dateStr];
  let best = null;
  Object.keys(nameIndex).forEach(function (k) {
    const e = nameIndex[k][dateStr];
    if (!e) return;
    if (preWorkSimilarity(k, nm) >= 0.8 && (!best || e.ts > best.ts)) best = e;
  });
  return best;
}

export function preWorkParseText(text) {
  const m = text.match(/setResponse\(([\s\S]*)\);?\s*$/);
  if (!m) throw new Error('Respon sheet tidak valid (sheet private / bukan JSON)');
  return JSON.parse(m[1]);
}

export function preWorkUrl(sheetName, select, handlerName) {
  return 'https://docs.google.com/spreadsheets/d/' + PREWORK_SHEET_ID + '/gviz/tq?tqx=out:json' + (handlerName ? ';responseHandler:' + handlerName : '')
    + '&sheet=' + encodeURIComponent(sheetName) + '&tq=' + encodeURIComponent(select);
}

let cbSeq = 0;
// Fallback kalau fetch diblok CORS: pakai tag <script> (JSONP)
function fetchViaScript(sheetName, select, timeoutMs) {
  return new Promise(function (resolve, reject) {
    const cbName = '__preWorkCb' + (++cbSeq);
    const s = document.createElement('script');
    const cleanup = function () { delete window[cbName]; if (s.parentNode) s.parentNode.removeChild(s); };
    const timer = setTimeout(function () { cleanup(); reject(new Error('Timeout')); }, timeoutMs || 15000);
    window[cbName] = function (resp) { clearTimeout(timer); cleanup(); resolve(resp); };
    s.onerror = function () { clearTimeout(timer); cleanup(); reject(new Error('Gagal load sheet')); };
    s.src = preWorkUrl(sheetName, select, cbName);
    document.head.appendChild(s);
  });
}

// Ingat jalur yang terakhir berhasil ("fetch" / "script"): kalau fetch diblok CORS, request berikutnya langsung lewat <script>
let transport = null;
export function preWorkFetchGviz(sheetName, select, timeoutMs) {
  const ms = timeoutMs || 15000;
  const viaScript = function () { return fetchViaScript(sheetName, select, ms).then(function (resp) { transport = 'script'; return resp; }); };
  if (transport === 'script') return viaScript();
  const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  const timer = ctrl ? setTimeout(function () { ctrl.abort(); }, ms) : null;
  return fetch(preWorkUrl(sheetName, select, ''), ctrl ? { signal: ctrl.signal } : undefined)
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(function (text) { if (timer) clearTimeout(timer); const resp = preWorkParseText(text); transport = 'fetch'; return resp; })
    .catch(function () { if (timer) clearTimeout(timer); return viaScript(); });
}

// Muat penuh: sheet Pre-Work Operator + Raw Data. pre/raw = null kalau gagal (kegagalan tidak dilempar, cuma di-log).
export function loadPreWork() {
  const pPre = preWorkFetchGviz(PREWORK_SHEET_NAME, 'select A,D,E,J,K,M')
    .then(function (resp) { return preWorkBuildIndex(resp); })
    .catch(function (err) { console.warn('Pre-Work sheet gagal dimuat:', err); return null; });
  const pRaw = preWorkFetchGviz(PREWORK_RAW_SHEET_NAME, 'select A,B')
    .then(function (resp) { return preWorkBuildRaw(resp); })
    .catch(function (err) { console.warn('Sheet Raw Data gagal dimuat:', err); return null; });
  return Promise.all([pPre, pRaw]).then(function (r) { return { pre: r[0], raw: r[1] }; });
}

// Gabungkan hasil tarik-ulang cepat (baris 2 hari terakhir) ke index yang sudah ada. Entri lama di jendela itu dibuang
// dan diganti data baru; hari-hari sebelumnya tetap dari full load. Mengembalikan index BARU (tidak mengubah yang lama).
export function mergeQuickRefresh(index, nameIndex, built, sinceTs) {
  const idx = {};
  Object.keys(index).forEach(function (ops) {
    Object.keys(index[ops]).forEach(function (d) {
      const kept = index[ops][d].filter(function (e) { return e.ts < sinceTs; });
      if (kept.length) { (idx[ops] = idx[ops] || {})[d] = kept; }
    });
  });
  Object.keys(built.idx).forEach(function (ops) {
    if (!idx[ops]) idx[ops] = {};
    Object.keys(built.idx[ops]).forEach(function (d) { idx[ops][d] = (idx[ops][d] || []).concat(built.idx[ops][d]); });
  });
  const nIdx = {};
  Object.keys(nameIndex).forEach(function (nm) { nIdx[nm] = Object.assign({}, nameIndex[nm]); });
  Object.keys(built.nameIdx).forEach(function (nm) {
    if (!nIdx[nm]) nIdx[nm] = {};
    Object.keys(built.nameIdx[nm]).forEach(function (d) {
      const prev = nIdx[nm][d], e = built.nameIdx[nm][d];
      if (!prev || e.ts >= prev.ts) nIdx[nm][d] = e;
    });
  });
  return { index: idx, nameIndex: nIdx };
}

// Tarik ulang CEPAT sebelum memblokir Check In: hanya baris 2 hari terakhir, tanpa Raw Data. Gagal -> null (pemanggil jatuh ke full load).
export function quickRefreshPreWork(pw, now = new Date()) {
  const since = new Date(now);
  since.setDate(since.getDate() - 1);
  since.setHours(0, 0, 0, 0);
  const q = "select A,D,E,J,K,M where A >= datetime '" + preWorkYMD(since) + " 00:00:00'";
  return preWorkFetchGviz(PREWORK_SHEET_NAME, q, 6000)
    .then(function (resp) { return mergeQuickRefresh(pw.index, pw.nameIndex, preWorkBuildIndex(resp), since.getTime()); })
    .catch(function (err) { console.warn('Quick refresh Pre-Work gagal:', err); return null; });
}

// Aturan (berdasarkan tanggal scan di web), key pencarian = OpsID saja:
//  1. Ada input OpsID di Pre-Work Operator pada tanggal scan -> FIT / UNFIT sesuai kolom Status
//  2. Tidak ada -> Belum Submit
// getPreWorkStatus() = SUMBER KEBENARAN status (badge tabel DAN blocker Check In, biar tidak pernah beda).
// code: LOADING | ERROR | FIT | UNFIT | EMPTY | OTHER | BELUM_SUBMIT
export function preWorkStatusResult(status, ts) {
  if (!status) return { code: 'EMPTY', status: '', ts: ts };
  if (status === 'FIT') return { code: 'FIT', status: status, ts: ts };
  if (status === 'UNFIT') return { code: 'UNFIT', status: status, ts: ts };
  return { code: 'OTHER', status: status, ts: ts };
}

export function getPreWorkStatus(pw, opsId, dateStr) {
  if (pw.state === 'loading') return { code: 'LOADING' };
  if (pw.state === 'error') return { code: 'ERROR' };
  const byDate = pw.index[String(opsId).toLowerCase()];
  const rec = ((byDate && byDate[dateStr]) || []).slice().sort(function (a, b) { return b.ts - a.ts; })[0] || null;
  if (rec) return preWorkStatusResult(rec.status, rec.ts);
  return { code: 'BELUM_SUBMIT' };
}

// ===== BLOCKER CHECK IN (berdasarkan Pre-Work Status) =====
//  FIT -> lolos | UNFIT -> blok (Take Out / Dipulangkan) | Belum Submit / status kosong / tidak valid -> blok (isi ulang)
//  Sheet loading / gagal dimuat -> JANGAN memblokir semua operator gara-gara sheet down: loloskan + peringatan (unverified)
//  Pre-Work harus disubmit di tanggal yang sama dengan Check In (>= 00.00) dan maksimal 3 jam sebelum Check In.
// Return { block, unverified?, r } ; r.code juga bisa BEFORE_MIDNIGHT / EXPIRED
export function getPreWorkGate(pw, opsId, dateStr, now = new Date()) {
  // Pengaman: tanggal acuan minimal = tanggal kalender scan sekarang (hindari mismatch kalau dateStr basi)
  const todayStr = getWorkingDateStr(now);
  if (!dateStr || dateStr < todayStr) dateStr = todayStr;
  let r = getPreWorkStatus(pw, opsId, dateStr);
  if (r.code !== 'LOADING' && r.code !== 'ERROR') {
    const midnight = new Date(dateStr + 'T00:00:00').getTime();
    const prevDate = getWorkingDateStr(new Date(midnight - 86400000));
    const byDate = pw.index[String(opsId).toLowerCase()] || {};
    const all = (byDate[dateStr] || []).concat(byDate[prevDate] || []);
    const valid = all.filter(function (e) { return e.ts >= midnight; }).sort(function (a, b) { return b.ts - a.ts; })[0];
    if (valid) {
      r = preWorkStatusResult(valid.status, valid.ts);
    } else {
      const early = all.filter(function (e) { return e.ts < midnight; }).sort(function (a, b) { return b.ts - a.ts; })[0];
      r = early ? { code: 'BEFORE_MIDNIGHT', status: early.status, ts: early.ts } : { code: 'BELUM_SUBMIT' };
    }
  }
  // Pre-Work Expired: submit lebih dari 3 jam sebelum Check In (UNFIT tetap diprioritaskan)
  if (r.ts && r.code !== 'UNFIT' && (now.getTime() - r.ts) > PREWORK_MAX_AGE_HOURS * 3600000) {
    r = { code: 'EXPIRED', status: r.status, ts: r.ts };
  }
  if (r.code === 'FIT') return { block: false, r: r };
  if (r.code === 'LOADING' || r.code === 'ERROR') return { block: false, unverified: true, r: r };
  return { block: true, r: r };
}
