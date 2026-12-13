// Tes UI Riwayat Perubahan Schedule Outbound di jsdom: baseline, deteksi perubahan, toast, perbandingan Before vs After, pengaman turun drastis.
// Auth & Firebase diganti stub (tests/ui/stubs) dan RTDB palsu e2e. Jalankan: npm run test:ui
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const STUBS = fileURLToPath(new URL('./stubs/', import.meta.url));
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Node', 'Element', 'FileReader', 'getComputedStyle', 'MutationObserver', 'Event', 'KeyboardEvent', 'MouseEvent']) {
  try { globalThis[k] = dom.window[k]; } catch { Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true }); }
}
globalThis.localStorage = dom.window.localStorage; globalThis.sessionStorage = dom.window.sessionStorage;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.__FAKE_RTDB_SEED__ = {};
globalThis.__FAKE_RTDB_SEED__ = dom.window.__FAKE_RTDB_SEED__;

const server = await createServer({
  root: ROOT, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom',
  resolve: { alias: [
    { find: /^firebase\/database$/, replacement: ROOT + 'tests/e2e/fake-firebase-database.js' },
    { find: /.*\/auth\/AuthProvider\.jsx$/, replacement: STUBS + 'auth.jsx' },
    { find: /.*\/lib\/firebase\.js$/, replacement: STUBS + 'firebase.js' },
    { find: /.*\.css$/, replacement: STUBS + 'empty.css' },
  ] },
  plugins: [react()],
  css: { postcss: { plugins: [] } },
});
globalThis.window.__FAKE_RTDB__ = undefined;
const React = await import('react');
const { createRoot } = await import('react-dom/client');
const { act, Simulate } = await import('react-dom/test-utils');

const body = (obj) => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });
const okResp = (obj) => ({ ok: true, status: 200, text: async () => body(obj), json: async () => JSON.parse(body(obj)) });
let nextResp = okResp({ replyLines: ['**Halo** bro'], attachedUnits: [] });
const calls = [];
globalThis.fetch = async (url, opts) => { calls.push(JSON.parse(opts.body)); return /classif/i.test(opts.body) && false ? nextResp : nextResp; };

const results = []; const check = (n, ok, extra) => { results.push([n, !!ok]); console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  -> ' + (extra || ''))); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 4000) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await act(async () => { await wait(50); }); } return false; }
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];


const { useScheduleBackup, ScheduleHistoryModal } = await server.ssrLoadModule('/src/modules/outbound/ScheduleHistory.jsx');
const i18n = JSON.parse((await import('node:fs')).readFileSync(ROOT + 'src/modules/outbound/i18n.json', 'utf8'));
const t = (k, p) => { const e = i18n[k]; let s = e ? e.id : k; Object.entries(p || {}).forEach(([a, b]) => { s = s.replaceAll('{' + a + '}', b); }); return s; };

const tree = () => globalThis.window.__FAKE_RTDB__.tree.prDcOutboundMonitoring.scheduleBackup;

const mk = (o) => Object.assign({ ind: 'On', lh: 'LH-1', route: 'Palangka Raya DC > Hub A', slot: 'S1', unit: 'CDD', etd: '08:00', days: 'Mon,Sun' }, o);
const base = [mk({}), mk({ slot: 'S2', etd: '14:00' }), mk({ route: 'Palangka Raya DC > Hub B', slot: 'S1' })];
const toasts = [];
let setRows, view = {};
function Harness() {
  const [rows, set] = React.useState(base); setRows = set;
  const backup = useScheduleBackup(rows, { by: 'irwan', onChange: (e) => toasts.push(e) });
  view = backup;
  const [open, setOpen] = React.useState(true);
  return React.createElement(ScheduleHistoryModal, { open, onClose: () => setOpen(false), t, backup, showToast: () => {} });
}
const root = createRoot(document.getElementById('root'));
await act(async () => { root.render(React.createElement(Harness)); });

check('baseline pertama tersimpan (current + changelog kind=baseline)', await until(() => { try { const c = tree().changelog; return c && Object.values(c)[0].kind === 'baseline' && tree().current.count === 3; } catch { return false; } }), JSON.stringify(globalThis.window.__FAKE_RTDB__.tree).slice(0, 200));
check('modal menampilkan "Baseline awal"', await until(() => /Baseline awal/.test($('#schedHistList').textContent)), $('#schedHistList').textContent);

await act(async () => { setRows([mk({}), mk({ slot: 'S2', etd: '15:30' }), mk({ slot: 'S3', etd: '21:00' }), mk({ route: 'Palangka Raya DC > Hub B', slot: 'S1' })]); });
check('perubahan terdeteksi & dicatat (1 berubah, 1 slot baru)', await until(() => { const c = tree().changelog; return c && Object.values(c).some((e) => e.kind === 'change' && e.summary.changed === 1 && e.summary.added === 1); }));
check('callback toast dipanggil dengan ringkasan', toasts.length === 1 && toasts[0].summary.added === 1 && toasts[0].summary.changed === 1, JSON.stringify(toasts.map((x) => x.summary)));
check('badge hitungan perubahan = 1 dan penanda "baru" menyala', await until(() => view.count === 1 && view.recent === true), String(view.count));
check('item perubahan terbuka otomatis dengan perbandingan Before vs After', await until(() => /SEBELUM/.test($('#schedHistList').textContent) && /SESUDAH/.test($('#schedHistList').textContent)), $('#schedHistList').textContent.slice(0, 300));
const txt = $('#schedHistList').textContent;
check('hanya rute yang berubah tampil (Hub A ya, Hub B tidak)', /Hub A/.test(txt) && !/Hub B/.test(txt));
check('jam lama 14:00 dan jam baru 15:30 sama-sama tampil, slot S3 ditandai BARU', /14:00/.test(txt) && /15:30/.test(txt) && /BARU/.test(txt));

// jumlah baris anjlok drastis -> ditahan
const big = Array.from({ length: 30 }, (_, i) => mk({ slot: 'X' + i, etd: '10:00' }));
await act(async () => { setRows(big); });
await until(() => tree().current.count === 30);
await act(async () => { setRows(big.slice(0, 5)); });
check('pengaman: turun 30 -> 5 baris TIDAK disimpan & banner muncul', await until(() => view.guard && view.guard.oldN === 30 && view.guard.newN === 5) && tree().current.count === 30, JSON.stringify(view.guard));
check('banner pengaman tampil di modal', /turun drastis/.test(document.body.textContent));
await act(async () => { Simulate.click($$('button').find((b) => /Simpan sebagai perubahan/.test(b.textContent))); });
check('"Simpan sebagai perubahan" menyimpan paksa', await until(() => tree().current.count === 5 && view.guard === null), JSON.stringify(view.guard));

console.log('\n' + results.filter((r) => r[1]).length + '/' + results.length + ' lolos');
await server.close(); process.exit(results.every((r) => r[1]) ? 0 : 1);
