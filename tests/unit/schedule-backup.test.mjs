// Tes unit backup & riwayat perubahan Schedule Outbound (fungsi murni). Jalankan: npm run test:unit
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normDays, normRow, prepareRows, hashRows, diffRows, summarize, alignRoute, buildRouteComparison, shouldGuard, dateKey, timeLabel, daysShow, exportRows, toArr,
} from '../../src/modules/outbound/scheduleBackup.js';

const raw = (o) => ({ ind: 'On', lh: 'LH-1', route: 'Palangka Raya DC > Hub A', slot: 'S1', unit: 'CDD', etd: '8:05', days: 'Mon, Sun', ...o });

test('Schedule backup: normalisasi baris — spasi, jam 2 digit, hari diurut kalender', () => {
  assert.equal(normDays(' Tue ; Sun,Mon '), 'Sun,Mon,Tue');
  assert.equal(normDays(''), '');
  assert.deepEqual(normRow(raw({ lh: '  LH   1 ' })), { i: 'On', l: 'LH 1', r: 'Palangka Raya DC > Hub A', s: 'S1', u: 'CDD', e: '08:05', d: 'Sun,Mon' });
  assert.equal(daysShow('Sun,Mon,Tue,Wed,Thu,Fri,Sat'), 'Setiap Hari');
  assert.equal(daysShow('Mon'), 'Mon');
});

test('Schedule backup: hash stabil walau urutan baris / urutan hari di Sheet berubah, tapi berubah kalau isi berubah', () => {
  const a = raw({}), b = raw({ slot: 'S2', etd: '14:00' });
  assert.equal(hashRows(prepareRows([a, b])), hashRows(prepareRows([b, a])));
  assert.equal(hashRows(prepareRows([a])), hashRows(prepareRows([raw({ days: 'Sun,Mon' })])));
  assert.notEqual(hashRows(prepareRows([a, b])), hashRows(prepareRows([a, raw({ slot: 'S2', etd: '14:30' })])));
});

test('Schedule backup: diff — slot ditambah, dikurangi, jam depart berubah, hari berubah dipasangkan jadi "changed"', () => {
  const o = prepareRows([raw({}), raw({ slot: 'S2', etd: '14:00' }), raw({ slot: 'S3', etd: '20:00', days: 'Mon' }), raw({ route: 'Palangka Raya DC > Hub B', slot: 'S1' })]);
  const n = prepareRows([raw({}), raw({ slot: 'S2', etd: '15:00' }), raw({ slot: 'S3', etd: '20:00', days: 'Mon,Tue' }), raw({ slot: 'S9', etd: '23:00' })]);
  const ch = diffRows(o, n);
  const by = (type, slot, route) => ch.find((c) => c.type === type && c.slot === slot && (!route || c.route === route));
  assert.deepEqual(by('changed', 'S2').fields, ['e']);
  assert.equal(by('changed', 'S2').before.e, '14:00'); assert.equal(by('changed', 'S2').after.e, '15:00');
  assert.deepEqual(by('changed', 'S3').fields, ['d']); // hari berubah -> kunci beda, tapi route+slot sama => dipasangkan
  assert.ok(by('added', 'S9')); assert.ok(by('removed', 'S1', 'Palangka Raya DC > Hub B'));
  assert.deepEqual(summarize(ch, n.length), { added: 1, removed: 1, changed: 2, total: 4 });
  assert.deepEqual(diffRows(o, o), []);
});

test('Schedule backup: perbandingan per rute (Before vs After) dan daftar rute yang berubah', () => {
  const o = prepareRows([raw({}), raw({ slot: 'S2', etd: '14:00' }), raw({ route: 'Palangka Raya DC > Hub B', slot: 'S1' })]);
  const n = prepareRows([raw({}), raw({ slot: 'S2', etd: '15:00' }), raw({ slot: 'S3', etd: '21:00' }), raw({ route: 'Palangka Raya DC > Hub B', slot: 'S1' })]);
  const cards = buildRouteComparison(o, n, diffRows(o, n));
  assert.deepEqual(cards.map((c) => c.route), ['Palangka Raya DC > Hub A']); // Hub B tidak berubah => tidak tampil
  const a = cards[0];
  assert.deepEqual([a.nChanged, a.nAdded, a.nRemoved], [1, 1, 0]);
  assert.deepEqual(a.rows.map((x) => x.st), ['same', 'changed', 'added']); // urut slot
  assert.equal(alignRoute([], []).length, 0);
  assert.deepEqual(alignRoute(o.filter((r) => r.s === 'S2'), []).map((x) => [x.st, x.a]), [['removed', null]]);
});

test('Schedule backup: pengaman turun drastis & tanggal/jam WIB', () => {
  assert.equal(shouldGuard(null, 0), false);
  assert.equal(shouldGuard({ count: 10 }, 1), false, 'sedikit baris (<=10) tidak dijaga');
  assert.equal(shouldGuard({ count: 40 }, 19), true);
  assert.equal(shouldGuard({ count: 40 }, 20), false);
  const ms = Date.UTC(2026, 11, 11, 18, 30); // 11 Des 18:30 UTC = 12 Des 01:30 WIB
  assert.equal(dateKey(ms), '2026-12-12');
  assert.equal(timeLabel(ms), '01:30');
  assert.deepEqual(toArr({ 0: 'a', 2: 'b' }), ['a', 'b']);
  assert.deepEqual(toArr(null), []);
  assert.deepEqual(exportRows([{ i: 'On', l: 'L', r: 'R', s: 'S1', u: 'U', e: '08:00', d: 'Mon' }])[0], { 'Sch Indicator': 'On', 'LH Scheme': 'L', Route: 'R', Slot: 'S1', 'Unit Type': 'U', 'ETD Origin': '08:00', 'Schedule Active Day': 'Mon' });
});
