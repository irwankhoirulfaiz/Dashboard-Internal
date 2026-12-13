// Tes UI Odyssey di jsdom (bukan browser asli): render, kirim chat, command palette, kartu konfirmasi aksi tulis, riwayat sesi.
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
dom.window.__FAKE_RTDB_SEED__ = { inventoryControl: { SOC: { stock: { A1: { name: 'Lakban', qty: 10, unit: 'pcs' } } } } };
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
const { default: OdysseyApp } = await server.ssrLoadModule('/src/modules/odyssey/OdysseyApp.jsx');
const { S } = await server.ssrLoadModule('/src/modules/odyssey/engine/state.js');

const body = (obj) => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });
const okResp = (obj) => ({ ok: true, status: 200, text: async () => body(obj), json: async () => JSON.parse(body(obj)) });
let nextResp = okResp({ replyLines: ['**Halo** bro'], attachedUnits: [] });
const calls = [];
globalThis.fetch = async (url, opts) => { calls.push(JSON.parse(opts.body)); return /classif/i.test(opts.body) && false ? nextResp : nextResp; };

const results = []; const check = (n, ok, extra) => { results.push([n, !!ok]); console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  -> ' + (extra || ''))); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 4000) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await act(async () => { await wait(50); }); } return false; }
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];

const root = createRoot(document.getElementById('root'));
await act(async () => { root.render(React.createElement(OdysseyApp, { visible: true, refreshSignal: 0 })); });
check('render awal tanpa error + header Odyssey', $('.chat-header-title') && /Odyssey/.test($('.chat-header-title').textContent));
check('sapaan awal muncul', await until(() => /Halo, ada yang bisa saya bantu/.test($('#chatLog').textContent)), $('#chatLog').textContent);
check('data inventory dimuat dari RTDB (S.currentInvStock)', S.currentInvStock && S.currentInvStock.A1 && S.currentInvStock.A1.qty === 10, JSON.stringify(S.currentInvStock));

const input = $('.chat-input-inner input');
await act(async () => { input.value = '/la'; Simulate.change(input); });
check('command palette muncul untuk "/la"', $('.cmd-palette.show') && /\/late/.test($('.cmd-palette').textContent));
await act(async () => { input.value = ''; Simulate.change(input); });
check('command palette tertutup saat input dikosongkan', !$('.cmd-palette.show'));

await act(async () => { input.value = 'ada late?'; Simulate.change(input); });
await act(async () => { Simulate.click($('.chat-input-inner button')); });
check('pesan user tampil', await until(() => $$('.msg.user .bubble').some((b) => b.textContent === 'ada late?')));
check('balasan agent di-render markdown (<strong>)', await until(() => $$('.msg.agent .bubble strong').some((b) => b.textContent === 'Halo')));
check('request ke proxy AI terkirim', calls.length >= 1 && calls.some((c) => c.contents), JSON.stringify(calls.length));
check('tombol Copy/Explain/Details ada di balasan', $$('.msg-actions .copy-btn').length >= 3);
check('riwayat tersimpan ke RTDB (prDcOdysseyChats/u1)', await until(() => { const t = globalThis.window.__FAKE_RTDB__; return t && t.tree.prDcOdysseyChats && t.tree.prDcOdysseyChats.u1; }, 3000), JSON.stringify(globalThis.window.__FAKE_RTDB__ && Object.keys(globalThis.window.__FAKE_RTDB__.tree)));

// aksi tulis: kartu konfirmasi, TIDAK menulis sebelum dikonfirmasi
nextResp = okResp({ replyLines: ['siap'], attachedUnits: [], inventoryAction: { type: 'usage_log', items: [{ assetId: 'A1', assetName: 'Lakban', qty: 2 }] } });
await act(async () => { input.value = 'pakai 2 lakban'; Simulate.change(input); });
await act(async () => { Simulate.click($('.chat-input-inner button')); });
check('kartu konfirmasi Usage Log muncul', await until(() => /Konfirmasi Submit Usage Log/.test($('#chatLog').textContent)), $('#chatLog').textContent.slice(-300));
const stockQty = () => globalThis.window.__FAKE_RTDB__.tree.inventoryControl.SOC.stock.A1.qty;
check('stok BELUM berubah sebelum konfirmasi', stockQty() === 10, String(stockQty()));
const okBtn = $$('.bubble button').find((b) => /Konfirmasi & Simpan/.test(b.textContent));
await act(async () => { Simulate.click(okBtn); await wait(50); });
check('setelah konfirmasi: stok berkurang jadi 8 & kartu "Tersimpan"', await until(() => stockQty() === 8 && /Tersimpan/.test($('#chatLog').textContent)), 'qty=' + stockQty());
const t = globalThis.window.__FAKE_RTDB__.tree.inventoryControl.SOC;
check('usageLogs + auditLog tercatat', t.usageLogs && Object.keys(t.usageLogs).length === 1 && t.auditLog && Object.keys(t.auditLog).length >= 1);

// New Chat & sidebar
await act(async () => { Simulate.click($('.new-chat-btn')); });
check('New Chat mengosongkan percakapan & riwayat memori', await until(() => /Chat baru dimulai/.test($('#chatLog').textContent)) && S.chatHistory.length === 0);
await act(async () => { Simulate.click($('.icon-btn[title="Riwayat chat"]')); });
check('sidebar riwayat menampilkan sesi tersimpan', await until(() => $$('.session-item').length >= 1), $('.sessions-list').textContent);

console.log('\n' + results.filter((r) => r[1]).length + '/' + results.length + ' lolos');
await server.close(); process.exit(results.every((r) => r[1]) ? 0 : 1);
