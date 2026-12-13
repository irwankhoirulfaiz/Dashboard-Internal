// Tes unit aturan bisnis Outbound (fungsi murni). Jalankan: npm run test:unit
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  processRows, applyJourneyFilter, formatDateTime, getFieldValue, toColumnar, fromColumnar, compressToBase64, decompressFromBase64, packForFirebase, unpackFromFirebase,
} from '../../src/modules/outbound/data.js';
import {
  linehaulSchedule, getShiftFromTimeStr, buildFallbackRoutes, buildRoutesFromSchedule, routeHasHub, timeStrToMinutes, getDeliveryShiftForItem, hubKey,
} from '../../src/modules/outbound/routes.js';
import {
  getOccupancyPct, getOccupancyLevel, getAgingStatus, getRouteAlert, computeKpis, buildReceivers, computeRouteVolumes, routeRowMetrics, buildTop5,
  computeDestinationStats, computeExecutive, loadSettings, INNER_ROUTE_CAPACITY,
} from '../../src/modules/outbound/aggregate.js';
import { buildSnapshot, appendSnapshot, getSeries, prevSnapshot, deltaInfo, MAX_HISTORY_SNAPSHOTS } from '../../src/modules/outbound/history.js';

const NOW = new Date(2026, 10, 14, 10, 0, 0); // 14 Nov 2026 10:00
const row = (o) => ({ 'Receiver Name': 'Hub A', 'Complete Time': new Date(2026, 10, 14, 9, 30), 'Packing Method': 'Assisted Sorting', 'Transfer Order Number': 'TO1', Operator: 'Andi', ...o });

test('Outbound: baca baris Excel — aging (hari kalender), shift per jam, HV, liquid, journey, nilai default', () => {
  const [a, b, c, d] = processRows([
    row({}),                                                                                    // hari ini 09:30 -> aging 0, shift 2
    row({ 'Complete Time': new Date(2026, 10, 11, 23, 59), 'TO High Value': 'y' }),             // 3 hari lalu, 23:59 -> aging 3, shift 3
    row({ 'Complete Time': new Date(2026, 10, 14, 7, 59), 'Dangerous Goods': 'Type A - liquid', 'Packing Method': 'Individual Packing' }),
    { 'Receiver Name': '  ', 'Complete Time': 'bukan tanggal', 'Journey Type': 'Return' },       // tanggal rusak -> aging 0, "-"
  ], NOW);
  assert.deepEqual([a.agingDays, a.shift, a.completeTimeStr], [0, 'Shift 2', '2026-11-14 09:30']);
  assert.deepEqual([b.agingDays, b.shift, b.isHv], [3, 'Shift 3', true]);
  assert.deepEqual([c.shift, c.isLiquid, c.packingMethod], ['Shift 1', true, 'Individual Packing']);
  assert.deepEqual([d.completeTimeStr, d.agingDays, d.journeyType, d.lastPacker, d.spxNo], ['-', 0, 'Return', '-', '-']);
  assert.equal(processRows([row({ 'Complete Time': new Date(2026, 10, 20) })], NOW)[0].agingDays, 0, 'tanggal masa depan tidak negatif');
  assert.equal(getFieldValue({ ' receiver NAME ': 'X' }, ['Receiver Name']), 'X');
  assert.equal(applyJourneyFilter([a, d], 'ALL').length, 2); assert.equal(applyJourneyFilter([a, d], 'return').length, 1);
  assert.equal(formatDateTime(new Date('x')), '-');
});

test('Outbound: format kolom & kompresi gzip -> base64 bolak-balik (tanggal kembali jadi Date)', async () => {
  const rows = processRows([row({}), row({ 'Receiver Name': 'Hub B', 'Complete Time': new Date(2026, 10, 12, 1, 5) })], NOW);
  const col = toColumnar(rows);
  assert.equal(col.length, 2); assert.deepEqual(fromColumnar(col).map((r) => r.receiverName), ['Hub A', 'Hub B']);
  assert.deepEqual(fromColumnar({ fields: [], length: 0 }), []);
  const text = JSON.stringify({ x: 'a'.repeat(5000) });
  const z = await compressToBase64(text);
  assert.ok(z.length < text.length / 5); assert.equal(await decompressFromBase64(z), text);
  const back = await unpackFromFirebase(await packForFirebase(rows));
  assert.equal(back.length, 2); assert.ok(back[0].completeDateObj instanceof Date); assert.equal(back[1].completeDateObj.getTime(), rows[1].completeDateObj.getTime());
  assert.equal(back[0].receiverName, 'Hub A'); assert.equal(back[1].agingDays, rows[1].agingDays);
});

test('Rute: shift dari jam berangkat (toleransi 40 menit), rute bawaan, rute dari Sheet, hub toleran spasi/huruf', () => {
  assert.deepEqual(['00:39', '00:40', '08:39', '08:40', '16:39', '16:40', '23:59', '-', ''].map(getShiftFromTimeStr), ['Shift 3', 'Shift 1', 'Shift 1', 'Shift 2', 'Shift 2', 'Shift 3', 'Shift 3', 'Shift 1', 'Shift 1']);
  assert.equal(timeStrToMinutes('07:30'), 450); assert.equal(timeStrToMinutes(''), 0);
  assert.ok(linehaulSchedule.length > 40);
  const fb = buildFallbackRoutes();
  assert.ok(fb.length > 5 && fb.every((r, i) => r.id === i + 1 && r.hubs.length > 0));
  const fromSheet = buildRoutesFromSchedule([
    { route: 'Palangka Raya DC > Hub X - Hub Y' }, { route: 'palangka raya dc  >  hub x - hub y' }, { route: 'tanpa panah' }, { route: 'Palangka Raya DC > Hub Z' },
  ]);
  assert.equal(fromSheet.length, 2); assert.deepEqual(fromSheet[0].hubs, ['Hub X', 'Hub Y']);
  assert.equal(buildRoutesFromSchedule([{ route: 'x' }]), null); assert.equal(buildRoutesFromSchedule(null), null);
  assert.equal(routeHasHub(fromSheet[0], '  hub   X '), true); assert.equal(routeHasHub(fromSheet[0], 'Hub Z'), false);
  assert.equal(hubKey('  A   B '), 'a b');
});

test('Rute: shift pengiriman = shift jam berangkat berikutnya sesudah jam pack', () => {
  const sched = linehaulSchedule.find((s) => s.hubs.length);
  const hub = sched.hubs[0];
  const item = (h, m) => ({ receiverName: hub, shift: 'Shift X', completeDateObj: new Date(2026, 10, 14, h, m) });
  assert.equal(getDeliveryShiftForItem({ receiverName: 'Hub Tidak Ada', shift: 'Shift 2', completeDateObj: new Date() }), 'Shift 2');
  assert.equal(getDeliveryShiftForItem({ receiverName: hub, shift: 'Shift 2', completeDateObj: null }), 'Shift 2');
  const r = getDeliveryShiftForItem(item(12, 0));
  assert.ok(['Shift 1', 'Shift 2', 'Shift 3'].includes(r));
  const times = linehaulSchedule.filter((s) => s.hubs.includes(hub)).map((s) => s.time).sort();
  const lastDay = times[times.length - 1], firstDay = times[0];
  const [lh, lm] = lastDay.split(':').map(Number);
  // lewat jam berangkat terakhir -> memutar ke jam berangkat pertama keesokan harinya
  assert.equal(getDeliveryShiftForItem(item(Math.min(lh + 1, 23), Math.min(lm + 59, 59))), lh >= 23 ? r : getShiftFromTimeStr(firstDay));
});

const ROUTES = [{ id: 1, label: 'Palangka Raya DC > Hub A - Hub B', hubs: ['Hub A', 'Hub B'] }, { id: 2, label: 'Palangka Raya DC > Hub C', hubs: ['Hub C'] }];
const S = { destinationCapacity: 100, maxStaging: 1000, slaOcc: 85, slaAging: 5, slaOntime: 90 };
const mk = (recv, aging, o = {}) => ({ receiverName: recv, agingDays: aging, shift: 'Shift 1', packingMethod: 'Assisted Sorting', isHv: false, isLiquid: false, lastPacker: 'Andi', completeDateObj: new Date(2026, 10, 14 - aging, 9), ...o });

test('Aging: status hub (DANGER D-3+, WARNING D-2, GOOD), okupansi & level', () => {
  assert.equal(getAgingStatus({ d2: 0, d3: 1, d4: 0, d5: 0 }).label, 'DANGER');
  assert.equal(getAgingStatus({ d2: 2, d3: 0, d4: 0, d5: 0 }).label, 'WARNING');
  assert.equal(getAgingStatus({ d2: 0, d3: 0, d4: 0, d5: 0 }).label, 'GOOD');
  assert.equal(getOccupancyPct(50, 200), 25); assert.equal(getOccupancyPct(5, 0), 0);
  assert.deepEqual([69.9, 70, 99.9, 100].map(getOccupancyLevel), ['safe', 'warn', 'warn', 'critical']);
  assert.deepEqual([50, 50.1, 100, 100.1, 150, 150.1].map((p) => getRouteAlert(p).level), ['AMAN', 'WATCH', 'WATCH', 'URGENT', 'URGENT', 'CRITICAL']);
});

test('Dashboard: KPI, rekap hub (aging 5+ digabung), parcel critical > 4 hari, hub terakhir di-pack', () => {
  const rows = [mk('Hub A', 0), mk('Hub A', 2, { isHv: true }), mk('Hub A', 7, { packingMethod: 'Individual Packing', isLiquid: true }), mk('Hub C', 5), mk('Hub X', 4)];
  const k = computeKpis(rows);
  assert.deepEqual(k, { total: 5, parcel: 4, bulky: 1, hv: 1, liquid: 1 });
  const { sorted, criticalParcels } = buildReceivers(rows, S);
  assert.equal(criticalParcels, 2);                                // aging 7 dan 5 (> 4)
  const a = sorted[0];
  assert.deepEqual([a.name, a.total, a.d0, a.d2, a.d5, a.hv, a.liquid, a.assisted, a.individual], ['Hub A', 3, 1, 1, 1, 1, 1, 2, 1]);
  assert.equal(a.occupancyPct, 3); assert.equal(a.status, 3);       // DANGER karena d5 > 0
  assert.equal(a.lastPackedDate.getTime(), rows[0].completeDateObj.getTime());
  assert.equal(computeDestinationStats(rows, 'Hub A', S, 'Belum Ada').packerMap.Andi, 3);
  const unassigned = computeDestinationStats([mk('Hub Z', 0, { lastPacker: '-' })], 'Hub Z', S, 'Belum Ada');
  assert.deepEqual(unassigned.packerMap, { 'Belum Ada': 1 });
  assert.equal(computeDestinationStats(rows, 'Hub A', S, 'x').dMore, 1);
});

test('Dashboard: volume per rute Inner (rute pertama yang memuat hub), sisanya Outer, metrik tabel & Top 5', () => {
  const rows = [];
  for (let i = 0; i < 10; i++) rows.push(mk('Hub A', i % 3));
  for (let i = 0; i < 4; i++) rows.push(mk('hub b ', 0, { packingMethod: 'Individual Packing' }));    // toleran spasi/huruf
  for (let i = 0; i < 6; i++) rows.push(mk('Hub C', 5, { isHv: true }));
  for (let i = 0; i < 30; i++) rows.push(mk('Hub Luar', 2));
  const v = computeRouteVolumes(rows, ROUTES);
  assert.equal(v.totalInnerCombined, 20); assert.equal(v.totalOuterIslandCount, 30);
  assert.deepEqual(v.routeVolumes.map((r) => [r.label.split('> ')[1], r.total]), [['Hub A - Hub B', 14], ['Hub C', 6]]);
  assert.deepEqual([v.routeVolumes[0].parcel, v.routeVolumes[0].bulky, v.routeVolumes[1].hv, v.routeVolumes[1].d5], [10, 4, 6, 6]);
  assert.equal(v.outerSorted[0].name, 'Hub Luar'); assert.equal(v.outerSorted[0].old, 30);
  const m = routeRowMetrics({ ...v.routeVolumes[1], total: 4000 + 1 });
  assert.equal(m.alert.level, 'URGENT'); assert.equal(m.stripe, 'occ-stripe-bad'); assert.equal(m.d5plus, 6);
  assert.equal(routeRowMetrics({ total: 2500, d2: 0, d3: 0, d4: 0, d5: 0, d6: 0, dMore: 0 }).stripe, 'occ-stripe-warn');
  assert.equal(INNER_ROUTE_CAPACITY, 4000);
  const top = buildTop5(v.routeVolumes, v.outerSorted, S);
  assert.equal(top[0].label, 'Hub Luar'); assert.equal(top[0].pct, 30); assert.equal(top[0].category, 'Outer'); assert.equal(top.length, 3);
});

test('Executive Summary: verdict aman / waspada / kritis, narasi, delta vs sebelumnya, SLA', () => {
  const base = { filtered: [], criticalParcels: 0, top5: [], prev: null, settings: S, unassignedLabel: 'Belum Ada' };
  assert.deepEqual(computeExecutive({ ...base, total: 0 }), { empty: true });
  const calm = computeExecutive({ ...base, total: 100, filtered: [mk('Hub A', 0)] });
  assert.equal(calm.verdictKey, 'aman'); assert.equal(calm.capPct, 10); assert.equal(calm.lines.length, 1); assert.equal(calm.deltas, null);
  assert.deepEqual(calm.sla.map((s) => s.pass), [true, true]);
  const warn = computeExecutive({ ...base, total: 900 });                                     // 90% >= SLA occ 85
  assert.equal(warn.verdictKey, 'waspada'); assert.equal(warn.sla[0].pass, false);
  const watchRoute = computeExecutive({ ...base, total: 100, top5: [{ label: 'R', category: 'Inner', pct: 60 }] });
  assert.equal(watchRoute.verdictKey, 'waspada'); assert.equal(watchRoute.lines[1].key, 'ob.exec.narrativeRoute');
  const urgent = computeExecutive({ ...base, total: 100, top5: [{ label: 'R', category: 'Inner', pct: 120 }] });
  assert.equal(urgent.verdictKey, 'kritis');
  const full = computeExecutive({ ...base, total: 1000 }); assert.equal(full.verdictKey, 'kritis'); assert.equal(full.capPct, 100);
  const oldAging = computeExecutive({ ...base, total: 100, criticalParcels: 11 });            // 11% > 2 x SLA aging (5)
  assert.equal(oldAging.verdictKey, 'kritis');
  const filtered = [mk('Hub A', 6, { lastPacker: 'Budi' }), mk('Hub A', 6, { lastPacker: 'Budi' }), mk('Hub A', 6, { lastPacker: '-' })];
  const withPacker = computeExecutive({ ...base, total: 100, filtered, criticalParcels: 3, prev: { dcTotal: 90, dcCritical: 5 } });
  assert.equal(withPacker.topPackerName, 'Budi'); assert.equal(withPacker.lines.at(-1).params.pct, '67');
  assert.deepEqual(withPacker.deltas, { total: 10, critical: -2 });
});

test('Pengaturan & riwayat snapshot: nilai default, simpan maks 30, selisih vs import sebelumnya', () => {
  const mem = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = String(v); } };
  assert.deepEqual(loadSettings(mem), { destinationCapacity: 2000, maxStaging: 85000, slaOcc: 85, slaAging: 5, slaOntime: 90 });
  mem.setItem('pkr_outbound_dest_capacity', '1500'); mem.setItem('pkr_outbound_sla_occ', '80.5');
  assert.equal(loadSettings(mem).destinationCapacity, 1500); assert.equal(loadSettings(mem).slaOcc, 80.5);
  const snap = buildSnapshot([mk('Hub A', 0), mk('Hub A', 6), mk('Hub B', 2)], 10, NOW);
  assert.deepEqual([snap.dcTotal, snap.dcCritical, snap.dcCapPct, snap.byDest['Hub A'].d6, snap.byDest['Hub A'].d0], [3, 1, 30, 1, 1]);
  assert.equal(snap.dateLabel, '2026-11-14 10:00');
  let h = [];
  for (let i = 0; i < 35; i++) h = appendSnapshot(h, { ...snap, ts: i, dcTotal: i });
  assert.equal(h.length, MAX_HISTORY_SNAPSHOTS); assert.equal(h[0].dcTotal, 5);
  assert.equal(prevSnapshot(h).dcTotal, 33); assert.equal(prevSnapshot([snap]), null);
  assert.equal(getSeries(h, 3).length, 3);
  assert.equal(deltaInfo(0, 'down').kind, 'stable');
  assert.deepEqual([deltaInfo(5, 'down').cls, deltaInfo(-5, 'down').cls, deltaInfo(5, 'up').cls, deltaInfo(5, 'neutral').cls], ['text-rose-500', 'text-emerald-500', 'text-emerald-500', 'text-slate-500 dark:text-slate-400']);
});

// ---------------- Packer, daftar TO, grid ----------------
import {
  classifyToType, computePackerBoard, matchByAging, buildToRows, visibleToRows, toModalSummary, packTimeInfo, gridView, defaultSortDir, splitOperator,
  agingBorderClass, agingLabelFromDays,
} from '../../src/modules/outbound/packer.js';
import { getSortCode, hubSortCodeMap } from '../../src/modules/outbound/sortCodes.js';

const it = (o) => ({ toNo: 'TO1', receiverName: 'Hub A', senderName: 'Palangka Raya DC', agingDays: 0, packingMethod: 'Assisted Sorting', journeyType: 'Forward', lastPacker: '[Ops1] Andi', isHv: false, isLiquid: false, completeTimeStr: '2026-11-14 09:00', ...o });

test('Daftar TO: klasifikasi tipe (HV > Liquid > TTO Hub > Bag > Bulky; Return = lama)', () => {
  assert.equal(classifyToType(it({ isHv: true, isLiquid: true })), 'HV');
  assert.equal(classifyToType(it({ isLiquid: true })), 'LIQUID');
  assert.equal(classifyToType(it({ senderName: 'Hub X', receiverName: 'Hub Y', packingMethod: 'Individual Packing' })), 'TTO_HUB');
  assert.equal(classifyToType(it({ packingMethod: 'Assisted Sorting' })), 'BAG');
  assert.equal(classifyToType(it({ packingMethod: 'Individual Packing' })), 'BULKY');
  assert.equal(classifyToType(it({ journeyType: 'Return' })), 'OTHER');
  assert.equal(classifyToType(it({ packingMethod: 'Lain' })), 'OTHER');
});

test('Daftar TO: filter aging per sumber, gabung TO sama, cari/urut, ringkasan, jam pack', () => {
  const items = [it({ agingDays: 0 }), it({ agingDays: 2 }), it({ agingDays: 5 }), it({ agingDays: 6 }), it({ agingDays: 9 })];
  assert.deepEqual(matchByAging(items, 'd5', 'hub').map((x) => x.agingDays), [5, 6, 9]);      // hub/route: d5 = 5+
  assert.deepEqual(matchByAging(items, 'd5', 'packer').map((x) => x.agingDays), [5]);          // packer: d5 = tepat 5, d6 = 6+
  assert.deepEqual(matchByAging(items, 'd6', 'packer').map((x) => x.agingDays), [6, 9]);
  assert.deepEqual(matchByAging(items, 'dMore', 'hub').map((x) => x.agingDays), [5, 6, 9]);
  const rows = buildToRows([it({ toNo: 'TO9', agingDays: 1 }), it({ toNo: 'TO9', agingDays: 3, packingMethod: 'Individual Packing' }), it({ toNo: 'TO9', isHv: true }), it({ toNo: 'TO2', agingDays: 4, lastPacker: '[Ops2] Budi' })]);
  const to9 = rows.find((r) => r.toNo === 'TO9');
  assert.deepEqual([rows.length, to9.parcelCount, to9.agingDays, to9.toType, to9.isHv], [2, 3, 3, 'HV', true]);   // tipe terpenting menang, aging terlama
  assert.deepEqual(visibleToRows(rows, '', 'oldest').map((r) => r.toNo), ['TO2', 'TO9']);
  assert.deepEqual(visibleToRows(rows, '', 'parcel').map((r) => r.toNo), ['TO9', 'TO2']);
  assert.deepEqual(visibleToRows(rows, '', 'operator').map((r) => r.toNo), ['TO9', 'TO2']);
  assert.deepEqual(visibleToRows(rows, 'budi', 'oldest').map((r) => r.toNo), ['TO2']);
  assert.deepEqual(visibleToRows(rows, 'to9', 'oldest').map((r) => r.toNo), ['TO9']);
  const sm = toModalSummary(rows, [1, 2, 3, 4].map((i) => it({ lastPacker: i % 2 ? 'A' : 'B' })));
  assert.deepEqual([sm.totalTo, sm.parcels, sm.operators, sm.oldest, sm.typeParcels.HV], [2, 4, 2, 4, 3]);
  const p = packTimeInfo('2026-11-14 09:30', new Date(2026, 10, 14, 11, 0));
  assert.deepEqual([p.time, p.date, p.rel], ['09:30', 'Sab, 14 Nov 2026', 'Hari ini · 90 menit lalu'.replace('90 menit', '1 jam')]);
  assert.equal(packTimeInfo('2026-11-11 09:30', new Date(2026, 10, 14, 9, 30)).rel, '3 hari lalu');
  assert.equal(packTimeInfo('x'), null);
  assert.deepEqual([agingLabelFromDays(0), agingLabelFromDays(3), agingBorderClass(5), agingBorderClass(0)], ['D-Day', 'D-3', 'border-rose-500', 'border-transparent']);
  assert.deepEqual(splitOperator('[Ops1] Andi'), { id: 'Ops1', name: 'Andi' }); assert.deepEqual(splitOperator('Tanpa Id'), { id: '', name: 'Tanpa Id' });
});

test('Papan packer: backlog (aging >= 2), root cause, daftar terlihat Top 10 + yang kritis', () => {
  const items = [];
  for (let i = 0; i < 12; i++) items.push(it({ lastPacker: 'P' + i, agingDays: 2 }));             // 12 packer masing-masing 1 backlog D-2
  items.push(it({ lastPacker: 'P11', agingDays: 7 }), it({ lastPacker: 'P11', agingDays: 5 }), it({ lastPacker: 'P0', agingDays: 0 }), it({ lastPacker: '-', agingDays: 3 }));
  const b = computePackerBoard(items, 'Belum Ada', false);
  assert.equal(b.packersCount, 13);                                                                 // P0..P11 + "Belum Ada"
  assert.equal(b.top.name, 'P11'); assert.equal(b.top.total, 3);
  assert.equal(b.criticalPackers, 1); assert.equal(b.totalCriticalAll, 2);                          // P11: aging 7 dan 5
  assert.deepEqual([b.rootCause.name, b.rootCause.count, b.rootCause.pct], ['P11', 2, '100.0']);
  assert.equal(b.tablePackers[0].name, 'P11'); assert.deepEqual([b.tablePackers[0].d2, b.tablePackers[0].d5, b.tablePackers[0].d6], [1, 1, 1]);
  assert.ok(b.tablePackers.some((p) => p.name === 'Belum Ada'));
  assert.equal(b.totalBacklogD2, 15);
  assert.equal(computePackerBoard(items, 'x', false).visible.length, 10, 'Top 10 (P11 yang kritis sudah termasuk di dalamnya)');
  assert.equal(computePackerBoard(items, 'x', true).visible.length, 13);
  const empty = computePackerBoard([], 'x', false);
  assert.deepEqual([empty.hasData, empty.avg, empty.rootCause], [false, 0, null]);
});

test('Grid destinasi: cari (nama / kode sortir), urut, halaman dua kolom, kode sortir', () => {
  assert.equal(getSortCode('Palangka Raya Hub'), 'Z-101'); assert.equal(getSortCode('Tidak Ada'), '-');
  assert.equal(hubSortCodeMap['Danau Seluluk hub'], hubSortCodeMap['Danau Seluluk Hub']);
  const recv = [{ name: 'Palangka Raya Hub', total: 5, d0: 5 }, { name: 'Rakumpit Hub', total: 9, d0: 1 }, { name: 'Sebangau Hub', total: 2, d0: 0 }, { name: 'Zeta', total: 7, d0: 2 }];
  const v = (o) => gridView(recv, { term: '', sortField: 'total', sortDir: 'desc', pageSize: 100, page: 1, ...o });
  assert.deepEqual(v({}).all.map((r) => r.name), ['Rakumpit Hub', 'Zeta', 'Palangka Raya Hub', 'Sebangau Hub']);
  assert.deepEqual(v({}).grid1.map((r) => r.name), ['Rakumpit Hub', 'Zeta']); assert.deepEqual(v({}).grid2.map((r) => r.name), ['Palangka Raya Hub', 'Sebangau Hub']);
  assert.deepEqual(v({ term: 'z-104' }).all.map((r) => r.name), ['Sebangau Hub']);
  assert.deepEqual(v({ term: 'raya' }).all.map((r) => r.name), ['Palangka Raya Hub']);
  assert.deepEqual(v({ sortField: 'name', sortDir: 'asc' }).all.map((r) => r.name), ['Palangka Raya Hub', 'Rakumpit Hub', 'Sebangau Hub', 'Zeta']);
  assert.deepEqual(v({ sortField: 'sortcode', sortDir: 'asc' }).all.map((r) => r.name).slice(0, 3), ['Zeta', 'Palangka Raya Hub', 'Rakumpit Hub']);   // "-" lebih kecil dari "Z-1.."
  const paged = v({ pageSize: 3, page: 2 });
  assert.deepEqual([paged.page, paged.totalPages, paged.total, paged.grid1.length], [2, 2, 4, 1]);
  assert.equal(v({ pageSize: 3, page: 99 }).page, 2); assert.equal(v({ pageSize: 'all' }).totalPages, 1);
  assert.deepEqual(['name', 'sortcode', 'total', 'd2'].map(defaultSortDir), ['asc', 'asc', 'desc', 'desc']);
});

// ===== Fase 9: Schedule Outbound, riwayat per destination, bucket aging =====
import { parseCSV, parseScheduleRows, isActiveToday, activeOnDate, nextDeparture, departInfo, scheduleSignature, COL } from '../../src/modules/outbound/schedule.js';
import { getDestinationHistory } from '../../src/modules/outbound/history.js';
import { agingBuckets } from '../../src/modules/outbound/aggregate.js';

function sheetRow(o) { const r = new Array(45).fill(''); r[COL.cot] = o.cot || ''; r[COL.ind] = o.ind || 'On'; r[COL.lh] = o.lh || 'LH-1'; r[COL.route] = o.route; r[COL.slot] = o.slot || 'S1'; r[COL.etd] = o.etd; r[COL.days] = o.days || 'Daily'; return r; }

test('Outbound: parse CSV Sheet (kutip, koma, baris baru di dalam sel) dan baris jadwal setelah header "LH Scheme"', () => {
  assert.deepEqual(parseCSV('a,"b,1","c ""x"""\r\nd,e,f'), [['a', 'b,1', 'c "x"'], ['d', 'e', 'f']]);
  const header = new Array(45).fill(''); header[COL.lh] = 'LH Scheme';
  const rows = parseScheduleRows([['judul'], header, sheetRow({ route: 'Palangka Raya DC > A Hub - B Hub', etd: '09:30' }), sheetRow({ route: 'Live 13 Nov', etd: '' })]);
  assert.equal(rows.length, 1, 'baris catatan tanpa ">" dibuang');
  assert.deepEqual([rows[0].slot, rows[0].etd, rows[0].days], ['S1', '09:30', 'Daily']);
  assert.equal(parseScheduleRows([['x'], ['y'], ['z'], sheetRow({ route: 'A > B', etd: '1:00' })]).length, 1, 'tanpa header: data mulai baris ke-3');
  assert.equal(scheduleSignature(rows, NOW).startsWith(NOW.getDay() + '|'), true);
});

test('Outbound: hari aktif jadwal (Indonesia/Inggris, Daily, kosong)', () => {
  const sat = new Date(2026, 11, 12); // Sabtu
  assert.equal(isActiveToday('Mon,Tue', sat), false); assert.equal(isActiveToday('Sen, Sab', sat), true);
  assert.equal(isActiveToday('', sat), false); assert.equal(isActiveToday('Daily', sat), true);
  assert.equal(activeOnDate('', sat), true, 'Next Depart: kosong = setiap hari'); assert.equal(activeOnDate('Mon', sat), false);
});

test('Outbound: Next Depart — ETD terdekat, lompat hari, lewati Off, cocok per rute atau per kumpulan hub', () => {
  const route = 'Palangka Raya DC > A Hub - B Hub';
  const rows = [
    { route, ind: 'On', etd: '09:00', slot: 'S1', cot: '', days: 'Daily' },
    { route, ind: 'On', etd: '14:30', slot: 'S2', cot: 'Golden Hours', days: 'Daily' },
    { route, ind: 'Off', etd: '10:15', slot: 'S9', cot: '', days: 'Daily' },
  ];
  const a = nextDeparture(rows, route, ['A Hub', 'B Hub'], NOW); // 10:00 -> 14:30 (09:00 lewat, 10:15 Off)
  assert.deepEqual([a.slot, a.etd, a.mins, a.off], ['S2', '14:30', 270, 0]);
  const b = nextDeparture(rows, route, [], new Date(2026, 10, 14, 15, 0)); // lewat semua -> besok 09:00
  assert.deepEqual([b.etd, b.off, b.mins], ['09:00', 1, 1080]);
  assert.equal(nextDeparture(rows, 'Palangka Raya DC > B Hub - A Hub', ['A Hub', 'B Hub'], NOW).slot, 'S2', 'cocok lewat himpunan hub walau urutan beda');
  assert.equal(nextDeparture(rows, 'Rute lain', ['Z Hub'], NOW), null);
  const info = departInfo(a);
  assert.deepEqual([info.cd, info.soon, info.urgent, info.golden, info.dayPrefix], ['4j 30m', false, false, true, '']);
  assert.equal(departInfo(b).dayPrefix, 'Besok · '); assert.equal(departInfo(null), null);
  assert.equal(departInfo({ mins: 20, off: 0, cot: '' }).urgent, true);
});

test('Outbound: riwayat satu destination & bucket aging grafik', () => {
  const hist = [{ dateLabel: 'a', byDest: { X: { total: 3, dMore: 1 } } }, { dateLabel: 'b', byDest: { Y: { total: 9 } } }, { dateLabel: 'c', byDest: { X: { total: 5, dMore: 2 } } }];
  assert.deepEqual(getDestinationHistory(hist, 'X', 8).map((h) => [h.dateLabel, h.total]), [['a', 3], ['c', 5]]);
  assert.equal(getDestinationHistory(hist, 'X', 1)[0].dateLabel, 'c');
  const rows = [0, 0, 1, 4, 6, 9].map((agingDays) => ({ agingDays }));
  assert.deepEqual(agingBuckets(rows), [2, 1, 0, 0, 1, 0, 1, 1]);
});
