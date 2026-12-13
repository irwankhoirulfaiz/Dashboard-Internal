// Dipindah apa adanya dari inbound-summary.js (parser & pengambil data Google Sheet "Inbound Sea & Air").
export const SUM_SHEET_ID = '1vuJf4-_9sVpWI2WnokZxVCcOyIrnci-qQckxoabNQ8w';
export const SUM_GID = '500696715';
export const SUM_URL = 'https://docs.google.com/spreadsheets/d/' + SUM_SHEET_ID + '/gviz/tq?tqx=out:csv&headers=1&gid=' + SUM_GID;
export const SUM_AUTO_REFRESH_MS = 5 * 60 * 1000;
// Index kolom (A=0 ... AC=28)
export const C = { date: 0, lt: 1, type: 3, route: 4, to: 5, parcel: 6, nopol: 7, driver: 8, vendor: 10, ata: 15, dateArr: 16, status: 18, durUnload: 23, durFinishUnload: 24, durFinish: 25, shift: 26 };
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, agu: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11 };
export function pDT(s) { // "01/11/2026 04:41"
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/.exec(s || '');
  return m ? new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]) : null;
}
export function pD(s) { // "1-Nov-2026" / "1 November 2026"
  const m = /(\d{1,2})[\s-]([A-Za-z]+)[\s-](\d{4})/.exec(s || '');
  if (!m) return null;
  const mo = MON[m[2].slice(0, 3).toLowerCase()];
  return mo == null ? null : new Date(+m[3], mo, +m[1]);
}
export function pMin(s) { const m = /^\s*(\d+):(\d{2})/.exec(s || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; }
export function fMin(v) { if (v == null || isNaN(v)) return '-'; const r = Math.round(v); return Math.floor(r / 60) + ':' + String(r % 60).padStart(2, '0'); }
export function pNum(s) { return parseInt(String(s || '').replace(/[^\d]/g, ''), 10) || 0; }
export function rowDate(r) { return pDT(r[C.ata]) || pD(r[C.dateArr]) || pD(r[C.date]); }
export function normShift(s) { const m = /shif\w*\s*(\d)/i.exec(s || ''); return m ? 'Shift ' + m[1] : ((s || '').trim() || '-'); }
export function normStatus(s) {
  s = String(s || '').toLowerCase().replace(/\s/g, '');
  if (s.indexOf('early') === 0) return 'Early';
  if (s.indexOf('ontime') === 0) return 'Ontime';
  if (s.indexOf('late') === 0) return 'Late';
  return '';
}
export function avg(arr) { return arr.length ? arr.reduce(function (a, b) { return a + b; }, 0) / arr.length : null; }
export function pct(n, d) { return d ? (n / d * 100).toFixed(1) + '%' : '-'; }
export function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

export const SUM_SOURCES = [
  { name: 'gviz', url: SUM_URL },
  { name: 'export', url: 'https://docs.google.com/spreadsheets/d/' + SUM_SHEET_ID + '/export?format=csv&gid=' + SUM_GID },
  { name: 'proxy', url: '/.netlify/functions/inbound-sheet' }
];
export async function fetchSheetCsv() {
  const errs = [];
  for (const src of SUM_SOURCES) {
    try {
      const res = await fetch(src.url, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const txt = await res.text();
      if (txt.trim().charAt(0) === '<') throw new Error('balasan bukan CSV (sheet belum public / butuh login)');
      return txt;
    } catch (e) {
      errs.push(src.name + ': ' + e.message);
    }
  }
  throw new Error(errs.join(' | ') + ' — pastikan sheet di-share "Anyone with the link (Viewer)".');
}


export function vendorOf(r) { return (r[C.vendor] || '').trim() || '-'; }
export function fmtYmd(v) { return v ? v.split('-').reverse().join('/') : '-'; }
