// Tes PARITAS askAgent() Odyssey: engine hasil konversi (src/modules/odyssey/engine) dijalankan lewat skenario yang sama
// dengan tes karakterisasi lama, lalu dibandingkan dengan "golden" yang direkam dari askAgent() ASLI (skrip global lama):
// system prompt, body request ke proxy AI, urutan panggilan ke luar, riwayat chat akhir, dan error.
// Butuh: node --experimental-test-module-mocks (sudah ada di npm run test:unit).
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SCENARIOS } from './odyssey/ask-scenarios.mjs';

process.env.TZ = 'Asia/Jakarta';
const FIXED = new Date('2026-11-18T03:00:00.000Z').getTime(); // 10:00 WIB
const RealDate = Date;
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); } static now() { return FIXED; } };
Math.random = () => 0.5;

const E = (f) => new URL('../../src/modules/odyssey/engine/' + f, import.meta.url).href;
const J = (x) => JSON.parse(JSON.stringify(x === undefined ? null : x, (k, v) => (v === undefined ? '__undefined__' : typeof v === 'function' ? '__fn__' : v)));

let trace = [], sc = null;
const rec = (name, args) => trace.push({ call: name, args: J(args) });

// UI & efek samping luar -> perekam
mock.module(E('ui.js'), { namedExports: {
  registerUi() {},
  addMessage: (...a) => rec('addMessage', a), addTyping: () => rec('addTyping', []), removeTyping: () => rec('removeTyping', []),
  renderInventoryActionConfirmCard: (...a) => rec('renderInventoryActionConfirmCard', a), renderRestActionConfirmCard: (...a) => rec('renderRestActionConfirmCard', a),
  getPreferredModel: () => (sc && !sc.noModelSelect && sc.model) || '', setLoadStatus() {},
} });
mock.module(E('sessions.js'), { namedExports: {
  getCurrentUid: () => null, getCurrentUserLabel: () => 'Lo', newSessionId: () => 'x', sanitizeMessagesForSave: (h) => h, saveSessionNow() {},
  scheduleSaveSession: (...a) => rec('scheduleSaveSession', a), setOnSessionSaved() {}, sessionTitle: () => '', listSessions: async () => null, fetchSessionMessages: async () => null,
} });
mock.module(E('rtdb.js'), { namedExports: { rtdb: () => { throw new Error('rtdb tidak boleh dipanggil di tes'); }, currentUser: () => null } });

// pembangun data (tidak diubah oleh konversi) -> stub yang mengembalikan turunan argumennya, sama seperti harness lama
async function stubModule(file, stubs) {
  const real = await import(E(file) + '?real');
  mock.module(E(file), { namedExports: { ...real, ...stubs } });
}
await stubModule('inbound-logic.js', { computeConvoyGroups(trips) { rec('computeConvoyGroups', [trips]); return trips.filter((t) => t.ataDest).length >= 2 ? [{ convoyKe: 1, tanggal: '2026-11-18', jumlah: trips.length }] : []; } });
await stubModule('rest-time-data.js', { computeRestAssetLiveStatus(a, b, c, d) { rec('computeRestAssetLiveStatus', [a, b, c, d]); return { stub: 'restLive', n: [a.length, b.length, Object.keys(c).length, Object.keys(d).length] }; } });
await stubModule('outbound-data.js', { buildOutboundSummary(raw) { rec('buildOutboundSummary', [raw]); return { stub: 'outbound', rawCount: raw.length, first: raw[0] || null }; } });
await stubModule('performance-bagger-data.js', { buildPerformanceBaggerSummary(a, b) { rec('buildPerformanceBaggerSummary', [a, b]); return { stub: 'pb', a: Object.keys(a), b: Object.keys(b) }; } });
await stubModule('inventory-data.js', { buildInventoryControlSummary(a, b, c, d) { rec('buildInventoryControlSummary', [a, b, c, d]); return { stub: 'inv', n: [Object.keys(a).length, Object.keys(b).length, Object.keys(c).length, Object.keys(d).length] }; } });
await stubModule('agent-helpers.js', { async classifyModulesWithAI(q) { rec('classifyModulesWithAI', [q]); if (sc.classifyThrows) throw new Error(sc.classifyThrows); return sc.classify || []; } });

const { S } = await import(E('state.js'));
const { askAgent } = await import(E('ask-agent.js'));
const { generateMockData } = await import(E('live-trips-fetch.js') + '?real');

function fixtures() {
  return {
    currentTrips: generateMockData(),
    currentRestLogs: [
      { _key: 'rk1', opsId: 'OPS1', nama: 'Budi', breakType: 'Break Out', timestamp: '2026-11-18 08:30:00', workingDate: '2026-11-18' },
      { _key: 'rk2', opsId: 'OPS2', nama: 'Sari', breakType: 'Break In', timestamp: '2026-11-18 09:10:00', workingDate: '2026-11-18' },
    ],
    currentAssetLogs: [
      { _key: 'ak1', serialNumber: 'SN-A', opsId: 'OPS1', action: 'Pinjam PDA', timestamp: '2026-11-18 08:00:00', workingDate: '2026-11-18' },
      { _key: 'ak2', serialNumber: 'SN-B', opsId: 'OPS3', action: 'Kembali PDA', timestamp: '2026-11-18 07:00:00', workingDate: '2026-11-18' },
    ],
    monMasterKaryawan: { OPS1: { name: 'Budi', dept: 'Sortation', agency: 'AG-1' }, OPS2: { name: 'Sari', dept: 'Packing', agency: 'AG-2' } },
    monPdaStationMap: { 'SN-A': 'Station 1', 'SN-B': 'Station 2' },
    currentOutboundRaw: [{ receiverName: 'HUB-X', agingDays: 5, packingMethod: 'Assisted Sorting' }, { receiverName: 'HUB-Y', agingDays: 1, packingMethod: 'Individual Packing' }, { receiverName: 'HUB-Z', agingDays: 0 }],
    currentPbDailyRecords: { '2026-11-17': { OPS1: { total: 120 }, OPS2: { total: 90 } } },
    currentPbImportLogs: { L1: { fileName: 'pdvt-1.xlsx' }, L2: { fileName: 'pdvt-2.xlsx' } },
    currentInvStock: { A1: { name: 'ATK Pulpen', qty: 5, minStock: 10 }, A2: { name: 'Lakban', qty: 50, minStock: 5 } },
    currentInvUsageLogs: { U1: { assetName: 'Lakban', qtyUsed: 3, workingDate: '2026-11-18' } },
    currentInvAssetItNca: { I1: { name: 'Laptop-01', pic: 'Budi' } },
    currentInvAuditLog: { X1: { action: 'edit', by: 'a@b.c' } },
  };
}

const golden = JSON.parse(fs.readFileSync(new URL('./odyssey/ask-agent.golden.json', import.meta.url), 'utf8'));

for (const scenario of SCENARIOS) {
  test('Odyssey paritas askAgent: ' + scenario.name, async () => {
    sc = scenario; trace = [];
    const fx = JSON.parse(JSON.stringify(Object.assign(fixtures(), scenario.state || {})));
    Object.assign(S, fx); S.chatHistory = JSON.parse(JSON.stringify(scenario.history || []));
    const fetches = []; let i = 0;
    globalThis.fetch = async (url, opts) => {
      fetches.push({ url, method: opts && opts.method, headers: opts && opts.headers, body: opts && opts.body ? JSON.parse(opts.body) : null });
      const r = (scenario.responses || [])[i++] || { text: JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"replyLines":["default"],"attachedUnits":[]}' }] } }] }) };
      if (r.reject) throw new Error(r.reject);
      return { ok: r.ok !== false, status: r.status || 200, text: async () => r.text };
    };
    let result = { returned: 'ok' };
    try { await askAgent(scenario.question, scenario.image); } catch (e) { result = { threw: String(e && e.message) }; }
    const cur = { result, trace, fetches: J(fetches), finalHistory: J(S.chatHistory), loadErrors: [] };
    const g = golden[scenario.name];
    assert.ok(g, 'skenario tidak ada di golden');
    for (const k of ['result', 'finalHistory', 'fetches', 'trace']) assert.deepEqual(cur[k], g[k], 'bagian beda: ' + k);
  });
}
