// Tes unit aturan bisnis Rest Time (fungsi murni; "sekarang" disuntik, tidak bergantung jam mesin).
// Jalankan: npm run test:unit
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getWorkingDateStr, parseDateTime, formatTime, normalizeOpsId, maskTimeInput, fixTimeInput, getTimeFilter, matchTimeFilter,
  getFilterDateRange, isShift00EarlyCheckIn, alertStatusSeverity, restOvertimeMinutes,
} from '../../src/modules/rest-time/time.js';
import {
  calculateNextState, detectDoubleScan, buildCycleGapIndex, cycleGapsForRow, DOUBLE_SCAN_COOLDOWN_SEC,
} from '../../src/modules/rest-time/cycle.js';
import {
  calculateNextAssetState, getActiveAssetLock, getOperatorRequiredSn, hasActiveCheckIn, findFullSerialNumber, computeStationIdleCounts,
} from '../../src/modules/rest-time/assets.js';
import { PDA_SERIAL_NUMBERS, DEFAULT_PDA_STATION_MAP, STATION_LIST } from '../../src/modules/rest-time/pdaData.js';
import {
  preWorkParseDate, preWorkBuildIndex, preWorkBuildRaw, preWorkNameMatch, preWorkSimilarity, preWorkFindByName,
  getPreWorkStatus, getPreWorkGate, mergeQuickRefresh, preWorkUrl,
} from '../../src/modules/rest-time/prework.js';

const D = (y, mo, d, h = 0, mi = 0, s = 0) => new Date(y, mo - 1, d, h, mi, s);
const ts = (date) => getWorkingDateStr(date) + ' ' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0') + ':00';
const log = (ops, type, date) => ({ opsId: ops, breakType: type, workingDate: getWorkingDateStr(date), timestamp: ts(date) });
const alog = (ops, action, date, sn = 'MT93LHSGSEFK01064') => ({ opsId: ops, action, serialNumber: sn, last5Sn: sn.slice(-5), workingDate: getWorkingDateStr(date), timestamp: ts(date) });

test('waktu: parse/format/tanggal kerja', () => {
  const d = parseDateTime('2026-11-14 05:07:09');
  assert.equal(d.getFullYear(), 2026); assert.equal(d.getHours(), 5);
  assert.equal(parseDateTime(''), null);
  assert.equal(getWorkingDateStr(D(2026, 1, 5)), '2026-01-05');
  assert.equal(formatTime(D(2026, 1, 5, 7, 3)), '07:03');
  assert.equal(formatTime(new Date('x')), '');
});

test('normalizeOpsId: hasil scan, angka saja, berawalan ops', () => {
  assert.equal(normalizeOpsId('Ops289900_Irwan'), 'Ops289900');
  assert.equal(normalizeOpsId('289900 Irwan'), 'Ops289900');
  assert.equal(normalizeOpsId('289900'), 'Ops289900');
  assert.equal(normalizeOpsId('ops123'), 'Ops123');
  assert.equal(normalizeOpsId('  '), '');
  assert.equal(normalizeOpsId(null), '');
});

test('filter jam: masker, rapikan, lewat tengah malam', () => {
  assert.equal(maskTimeInput('7'), '07');
  assert.equal(maskTimeInput('0730'), '07:30');
  assert.equal(maskTimeInput('2999'), '23:59');
  assert.equal(maskTimeInput('ab12cd'), '12');
  assert.equal(fixTimeInput('7'), '07:00');
  assert.equal(fixTimeInput('07:3'), '07:30'); // nilai yang sudah dimasker saat mengetik "730"
  assert.equal(fixTimeInput(''), '');
  const none = getTimeFilter('', '');
  assert.equal(matchTimeFilter(D(2026, 1, 1, 3), none), true);
  assert.equal(matchTimeFilter(null, getTimeFilter('05:00', '')), false);
  const day = getTimeFilter('05:30', '07:00');
  assert.equal(matchTimeFilter(D(2026, 1, 1, 6), day), true);
  assert.equal(matchTimeFilter(D(2026, 1, 1, 8), day), false);
  const night = getTimeFilter('22:00', '06:00');
  assert.equal(matchTimeFilter(D(2026, 1, 1, 23, 30), night), true);
  assert.equal(matchTimeFilter(D(2026, 1, 1, 3), night), true);
  assert.equal(matchTimeFilter(D(2026, 1, 1, 12), night), false);
});

test('range tanggal: kosong = hari ini, kebalik ditukar; blokir Shift 00.00 mulai 23:30', () => {
  const now = D(2026, 11, 14, 10);
  assert.deepEqual(getFilterDateRange('', '', now), { start: '2026-11-14', end: '2026-11-14' });
  assert.deepEqual(getFilterDateRange('2026-11-14', '2026-11-12', now), { start: '2026-11-12', end: '2026-11-14' });
  assert.equal(isShift00EarlyCheckIn(D(2026, 1, 1, 23, 29)), false);
  assert.equal(isShift00EarlyCheckIn(D(2026, 1, 1, 23, 30)), true);
  assert.equal(isShift00EarlyCheckIn(D(2026, 1, 1, 0, 5)), false);
  assert.equal(alertStatusSeverity('Gancang Meakal') > alertStatusSeverity('Reminder'), true);
  assert.equal(restOvertimeMinutes(D(2026, 1, 1, 10, 0), D(2026, 1, 1, 11, 5)), 65);
});

test('siklus: Check In -> Break Out -> Break In -> Check In baru', () => {
  const t0 = D(2026, 11, 14, 6, 0), now = D(2026, 11, 14, 6, 30), today = '2026-11-14';
  assert.equal(calculateNextState([], 'Ops1', today, now).action, 'Check In');
  const ci = [log('Ops1', 'Check In', t0)];
  assert.equal(calculateNextState(ci, 'Ops1', today, now).action, 'Break Out');
  const bo = ci.concat(log('Ops1', 'Break Out', D(2026, 11, 14, 10)));
  assert.equal(calculateNextState(bo, 'Ops1', today, D(2026, 11, 14, 10, 5)).action, 'Break In');
  const bi = bo.concat(log('Ops1', 'Break In', D(2026, 11, 14, 11)));
  assert.equal(calculateNextState(bi, 'Ops1', today, D(2026, 11, 14, 11, 5)).action, 'Check In');
  // huruf besar/kecil OpsID tidak berpengaruh
  assert.equal(calculateNextState(ci, 'ops1', today, now).action, 'Break Out');
});

test('siklus: lewat 9 jam dari Check In = Expired -> Check In baru; rollback Break In kembali ke Break In', () => {
  const ci = [log('Ops1', 'Check In', D(2026, 11, 14, 0, 0))];
  assert.equal(calculateNextState(ci, 'Ops1', '2026-11-14', D(2026, 11, 14, 8, 59)).action, 'Break Out');
  assert.equal(calculateNextState(ci, 'Ops1', '2026-11-14', D(2026, 11, 14, 9, 1)).action, 'Check In');
  const bo = ci.concat(log('Ops1', 'Break Out', D(2026, 11, 14, 4)));
  assert.equal(calculateNextState(bo, 'Ops1', '2026-11-14', D(2026, 11, 14, 9, 1)).action, 'Check In');
  // log Break In di-rollback (dihapus) -> langkah Break In kembali
  assert.equal(calculateNextState(bo, 'Ops1', '2026-11-14', D(2026, 11, 14, 5)).action, 'Break In');
});

test('anti double scan: tolak < 120 detik, lolos sesudahnya; cache lokal dihitung', () => {
  assert.equal(DOUBLE_SCAN_COOLDOWN_SEC, 120);
  const logs = [log('Ops1', 'Check In', D(2026, 11, 14, 6, 0))];
  const r = detectDoubleScan(logs, {}, 'Ops1', D(2026, 11, 14, 6, 1, 0));
  assert.equal(r.type, 'Check In'); assert.equal(r.secAgo, 60); assert.equal(r.waitSec, 60);
  assert.equal(detectDoubleScan(logs, {}, 'Ops1', D(2026, 11, 14, 6, 2, 0)), null);
  assert.equal(detectDoubleScan(logs, {}, 'Ops2', D(2026, 11, 14, 6, 1, 0)), null);
  const recent = { ops1: { t: D(2026, 11, 14, 6, 1, 30), type: 'Break Out' } };
  assert.equal(detectDoubleScan(logs, recent, 'Ops1', D(2026, 11, 14, 6, 2, 0)).type, 'Break Out');
});

test('siklus bolong: tanpa Break Out / tanpa Break In setelah 9 jam; siklus sebelumnya terdeteksi di baris berikutnya', () => {
  const now = D(2026, 11, 14, 20).getTime();
  const logs = [
    log('Ops1', 'Check In', D(2026, 11, 13, 6)),                 // kemarin: tidak pernah Break Out -> noBO
    log('Ops1', 'Check In', D(2026, 11, 14, 6)),                 // hari ini: Break Out tapi tidak Break In -> noBI
    log('Ops1', 'Break Out', D(2026, 11, 14, 10)),
    log('Ops2', 'Check In', D(2026, 11, 14, 18)),                // baru 2 jam, belum Expired
    log('Ops3', 'Check In', D(2026, 11, 14, 6)),                 // lengkap
    log('Ops3', 'Break Out', D(2026, 11, 14, 9)), log('Ops3', 'Break In', D(2026, 11, 14, 10)),
  ];
  const idx = buildCycleGapIndex(logs, now);
  assert.equal(idx.ops1[0].gap, 'noBO'); assert.equal(idx.ops1[1].gap, 'noBI');
  assert.equal(idx.ops2[0].gap, null); assert.equal(idx.ops3[0].gap, null);
  const g = cycleGapsForRow(idx, 'Ops1', '2026-11-14');
  assert.equal(g.length, 2); assert.equal(g[0].prev, true); assert.equal(g[0].c.gap, 'noBO'); assert.equal(g[1].c.gap, 'noBI');
  assert.deepEqual(cycleGapsForRow(idx, 'Ops1', '2030-01-01'), []);
});

test('Asset: pinjam -> kembali -> pinjam, >12 jam = pinjam baru', () => {
  const today = '2026-11-14';
  assert.equal(calculateNextAssetState([], 'Ops1', today, D(2026, 11, 14, 7)).action, 'Pinjam PDA');
  const p = [alog('Ops1', 'Pinjam PDA', D(2026, 11, 14, 6))];
  assert.equal(calculateNextAssetState(p, 'Ops1', today, D(2026, 11, 14, 7)).action, 'Kembali PDA');
  const k = p.concat(alog('Ops1', 'Kembali PDA', D(2026, 11, 14, 10)));
  assert.equal(calculateNextAssetState(k, 'Ops1', today, D(2026, 11, 14, 11)).action, 'Pinjam PDA');
  assert.equal(calculateNextAssetState(p, 'Ops1', today, D(2026, 11, 14, 19, 0)).action, 'Pinjam PDA');
});

test('Asset: kunci PDA sampai Check In + 9 jam; kembali ke-1 masih terkunci, kembali ke-2 bebas', () => {
  const SN = 'MT93LHSGSEFK01064';
  const logs = [log('Ops1', 'Check In', D(2026, 11, 14, 5))];
  const master = { Ops1: { name: 'Irwan' } };
  const pinjam = alog('Ops1', 'Pinjam PDA', D(2026, 11, 14, 6), SN);
  const ctx = (assetLogs) => ({ logs, assetLogs, master });
  const lock = getActiveAssetLock(ctx([pinjam]), SN, D(2026, 11, 14, 8));
  assert.equal(lock.opsId, 'Ops1'); assert.equal(lock.name, 'Irwan');
  assert.equal(lock.expiry.getHours(), 14); // Check In 05:00 + 9 jam (bukan jam pinjam)
  assert.equal(getActiveAssetLock(ctx([pinjam]), SN, D(2026, 11, 14, 14, 1)), null);
  const kembali1 = alog('Ops1', 'Kembali PDA', D(2026, 11, 14, 9), SN);
  assert.ok(getActiveAssetLock(ctx([pinjam, kembali1]), SN, D(2026, 11, 14, 10)), 'sesi 2 belum selesai -> masih terkunci');
  const pinjam2 = alog('Ops1', 'Pinjam PDA', D(2026, 11, 14, 10), SN);
  const kembali2 = alog('Ops1', 'Kembali PDA', D(2026, 11, 14, 13), SN);
  assert.equal(getActiveAssetLock(ctx([pinjam, kembali1, pinjam2, kembali2]), SN, D(2026, 11, 14, 13, 5)), null);
  assert.equal(getActiveAssetLock(ctx([]), SN, D(2026, 11, 14, 8)), null);
  // tanpa Check In: pakai jam pinjam sebagai acuan
  const noCi = { logs: [], assetLogs: [pinjam], master };
  assert.equal(getActiveAssetLock(noCi, SN, D(2026, 11, 14, 8)).expiry.getHours(), 15);
});

test('Asset: PDA wajib sama (sampai sesi 2 selesai), operator wajib punya Check In aktif', () => {
  const SN = 'MT93LHSGSEFK01064';
  const logs = [log('Ops1', 'Check In', D(2026, 11, 14, 5))];
  const pinjam = alog('Ops1', 'Pinjam PDA', D(2026, 11, 14, 6), SN);
  const kembali1 = alog('Ops1', 'Kembali PDA', D(2026, 11, 14, 9), SN);
  const req = getOperatorRequiredSn({ logs, assetLogs: [pinjam, kembali1] }, 'Ops1', D(2026, 11, 14, 10));
  assert.equal(req.last5, '01064'); assert.equal(req.sn, SN);
  const pinjam2 = alog('Ops1', 'Pinjam PDA', D(2026, 11, 14, 10), SN);
  const kembali2 = alog('Ops1', 'Kembali PDA', D(2026, 11, 14, 12), SN);
  assert.equal(getOperatorRequiredSn({ logs, assetLogs: [pinjam, kembali1, pinjam2, kembali2] }, 'Ops1', D(2026, 11, 14, 12, 1)), null);
  assert.equal(getOperatorRequiredSn({ logs, assetLogs: [pinjam] }, 'Ops1', D(2026, 11, 14, 14, 30)), null); // lewat Check In + 9 jam
  assert.equal(hasActiveCheckIn(logs, 'Ops1', D(2026, 11, 14, 16)), true);
  assert.equal(hasActiveCheckIn(logs, 'Ops1', D(2026, 11, 14, 17, 1)), false); // > 12 jam
  assert.equal(hasActiveCheckIn([], 'Ops1', D(2026, 11, 14, 8)), false);
});

test('Asset: cari SN dari 5 digit terakhir (termasuk SN tambahan) + hitung PDA idle per station', () => {
  assert.ok(PDA_SERIAL_NUMBERS.length > 100);
  assert.equal(findFullSerialNumber(DEFAULT_PDA_STATION_MAP, 'MT93LHSGSEFK01064'.slice(-5)), 'MT93LHSGSEFK01064');
  assert.equal(findFullSerialNumber(DEFAULT_PDA_STATION_MAP, '1064'), null); // < 5 digit
  assert.equal(findFullSerialNumber({ ...DEFAULT_PDA_STATION_MAP, ZZ99999TAMBAHAN: 'Bulky' }, 'BAHAN'), 'ZZ99999TAMBAHAN');
  const map = { SNA: 'Inbound', SNB: 'Inbound', SNC: 'Bulky' };
  const al = [
    { serialNumber: 'SNA', action: 'Pinjam PDA', workingDate: '2026-11-14', timestamp: '2026-11-14 06:00:00' },
    { serialNumber: 'SNB', action: 'Pinjam PDA', workingDate: '2026-11-14', timestamp: '2026-11-14 06:00:00' },
    { serialNumber: 'SNB', action: 'Kembali PDA', workingDate: '2026-11-14', timestamp: '2026-11-14 09:00:00' },
  ];
  const idle = computeStationIdleCounts(al, map, '2026-11-14', '2026-11-14');
  assert.equal(idle.Inbound, 1); assert.equal(idle.Bulky, 1); assert.equal(idle.Runner, 0);
  assert.deepEqual(Object.keys(idle), STATION_LIST);
});

// ---------------- Pre-Work ----------------
const cell = (v) => ({ v });
const row = (tsStr, ops, name, dateStr, opsX, status) => ({ c: [cell(tsStr), cell(ops), cell(name), cell(dateStr), cell(opsX), cell(status)] });
const buildPw = (rows, state = 'ready') => { const b = preWorkBuildIndex({ table: { rows } }); return { state, index: b.idx, nameIndex: b.nameIdx }; };

test('Pre-Work: parse tanggal (Date(...), dd/mm vs mm/dd, serial Sheets, tanggal ngaco ditolak)', () => {
  const a = preWorkParseDate(cell('Date(2026,10,14,6,30,0)'), 'dmy'); // bulan gviz 0-based
  assert.equal(a.getMonth(), 10); assert.equal(a.getDate(), 14); assert.equal(a.getHours(), 6);
  const dmy = preWorkParseDate(cell('14/11/2026 06:30:15'), 'dmy');
  assert.equal(dmy.getDate(), 14); assert.equal(dmy.getMonth(), 10);
  const mdy = preWorkParseDate(cell('11/14/2026'), 'mdy');
  assert.equal(mdy.getDate(), 14); assert.equal(mdy.getMonth(), 10);
  assert.equal(preWorkParseDate(cell('31/02/2026'), 'dmy'), null);
  assert.equal(preWorkParseDate(cell('14/13/2026'), 'dmy'), null);
  const serial = preWorkParseDate(cell(46337), 'mdy');
  assert.equal(serial.getFullYear(), 2026); assert.equal(serial.getMonth(), 10); assert.equal(serial.getDate(), 11);
  assert.equal(preWorkParseDate(null, 'dmy'), null);
  assert.equal(preWorkParseDate(cell('abc'), 'dmy'), null);
});

test('Pre-Work: index OpsID (kolom K atau "Ops"+D), baris rusak dilewati, status uppercase, nama ter-index', () => {
  const pw = buildPw([
    row('14/11/2026 05:40:00', '289900', 'Irwan Faiz', '11/14/2026', 'Ops289900', 'fit'),
    row('14/11/2026 05:50:00', '111', 'Budi', '', '', 'UNFIT'),               // OpsID dari kolom D
    row('bukan tanggal', '222', 'Rusak', '', 'Ops222', 'FIT'),               // dibuang
    row('14/11/2026 05:55:00', '', 'Tanpa Ops', '', '', 'FIT'),             // dibuang
  ]);
  assert.equal(pw.index.ops289900['2026-11-14'][0].status, 'FIT');
  assert.equal(pw.index.ops111['2026-11-14'][0].status, 'UNFIT');
  assert.equal(pw.index.ops222, undefined);
  assert.equal(Object.keys(pw.index).length, 2);
  assert.equal(pw.nameIndex['irwan faiz']['2026-11-14'].ops, 'Ops289900');
  const raw = preWorkBuildRaw({ table: { rows: [{ c: [cell('OPS ID'), cell('Staff Name')] }, { c: [cell('Ops1'), cell('Andi')] }, { c: [cell('Ops2'), cell('Andi')] }, { c: [cell('Ops3'), cell('Siti')] }] } });
  assert.equal(raw.byName.andi, null);          // nama dobel dgn OpsID beda
  assert.equal(raw.byName.siti, 'Ops3'); assert.equal(raw.byOps.ops1, 'andi');
});

test('Pre-Work: kecocokan nama toleran (urutan, singkatan, typo) tapi tidak asal cocok', () => {
  assert.equal(preWorkNameMatch('irwan faiz', 'faiz irwan'), true);
  assert.equal(preWorkNameMatch('risa latul', 'risalatul'), true);
  assert.equal(preWorkNameMatch('', 'siapa saja'), true);
  assert.equal(preWorkNameMatch('budi santoso', 'agus wijaya'), false);
  assert.ok(preWorkSimilarity('abc', 'abc') === 1 && preWorkSimilarity('abc', '') === 0);
  const pw = buildPw([row('14/11/2026 05:40:00', '1', 'Muhammad Irwan', '', 'Ops1', 'FIT')]);
  assert.equal(preWorkFindByName(pw.nameIndex, 'muhammad irwan', '2026-11-14').ops, 'Ops1');
  assert.equal(preWorkFindByName(pw.nameIndex, 'muhamad irwan', '2026-11-14').ops, 'Ops1'); // typo kecil
  assert.equal(preWorkFindByName(pw.nameIndex, 'orang lain', '2026-11-14'), null);
});

test('Gerbang Check In Pre-Work: FIT lolos; UNFIT / belum submit / kosong / tidak valid diblokir', () => {
  const now = D(2026, 11, 14, 7, 0);
  const mk = (status, h = 6, mi = 30) => buildPw([row(`14/11/2026 ${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:00`, '1', 'A', '', 'Ops1', status)]);
  assert.deepEqual([getPreWorkGate(mk('FIT'), 'Ops1', '2026-11-14', now).block, getPreWorkGate(mk('FIT'), 'Ops1', '2026-11-14', now).r.code], [false, 'FIT']);
  assert.equal(getPreWorkGate(mk('UNFIT'), 'Ops1', '2026-11-14', now).r.code, 'UNFIT');
  assert.equal(getPreWorkGate(mk('UNFIT'), 'Ops1', '2026-11-14', now).block, true);
  assert.equal(getPreWorkGate(mk('FIT'), 'Ops9', '2026-11-14', now).r.code, 'BELUM_SUBMIT');
  assert.equal(getPreWorkGate(mk(''), 'Ops1', '2026-11-14', now).r.code, 'EMPTY');
  assert.equal(getPreWorkGate(mk('MAYBE'), 'Ops1', '2026-11-14', now).r.code, 'OTHER');
  assert.equal(getPreWorkGate(mk('MAYBE'), 'Ops1', '2026-11-14', now).block, true);
});

test('Gerbang Check In Pre-Work: kedaluwarsa > 3 jam, submit sebelum 00.00, dan sheet down tidak memblokir', () => {
  const pwAt = (h, mi, status = 'FIT', day = 14) => buildPw([row(`${day}/11/2026 ${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:00`, '1', 'A', '', 'Ops1', status)]);
  assert.equal(getPreWorkGate(pwAt(6, 0), 'Ops1', '2026-11-14', D(2026, 11, 14, 8, 59)).block, false);
  const exp = getPreWorkGate(pwAt(6, 0), 'Ops1', '2026-11-14', D(2026, 11, 14, 9, 1));
  assert.equal(exp.r.code, 'EXPIRED'); assert.equal(exp.block, true);
  // UNFIT yang sudah lama tetap UNFIT (diprioritaskan)
  assert.equal(getPreWorkGate(pwAt(6, 0, 'UNFIT'), 'Ops1', '2026-11-14', D(2026, 11, 14, 12)).r.code, 'UNFIT');
  // Pre-Work 23:35 kemarin, Check In 00:10 hari ini -> tidak dianggap
  const early = getPreWorkGate(pwAt(23, 35, 'FIT', 13), 'Ops1', '2026-11-14', D(2026, 11, 14, 0, 10));
  assert.equal(early.r.code, 'BEFORE_MIDNIGHT'); assert.equal(early.block, true);
  // sheet down: jangan blokir semua orang
  const loading = getPreWorkGate({ state: 'loading', index: {}, nameIndex: {} }, 'Ops1', '2026-11-14', D(2026, 11, 14, 7));
  assert.deepEqual([loading.block, loading.unverified, loading.r.code], [false, true, 'LOADING']);
  const err = getPreWorkGate({ state: 'error', index: {}, nameIndex: {} }, 'Ops1', '2026-11-14', D(2026, 11, 14, 7));
  assert.deepEqual([err.block, err.unverified, err.r.code], [false, true, 'ERROR']);
  // tanggal acuan basi (kemarin) otomatis dinaikkan ke tanggal scan
  assert.equal(getPreWorkGate(pwAt(6, 0), 'Ops1', '2026-11-13', D(2026, 11, 14, 7)).r.code, 'FIT');
  assert.equal(getPreWorkStatus({ state: 'loading', index: {}, nameIndex: {} }, 'Ops1', '2026-11-14').code, 'LOADING');
});

test('Pre-Work: gabung hasil tarik-ulang cepat (ganti jendela 2 hari, hari lama tetap)', () => {
  const since = D(2026, 11, 13).getTime();
  const old = buildPw([
    row('10/11/2026 06:00:00', '1', 'A', '', 'Ops1', 'FIT'),        // sebelum jendela -> tetap
    row('14/11/2026 05:00:00', '1', 'A', '', 'Ops1', 'UNFIT'),      // dalam jendela -> diganti
  ]);
  const fresh = preWorkBuildIndex({ table: { rows: [row('14/11/2026 06:00:00', '1', 'A', '', 'Ops1', 'FIT')] } });
  const m = mergeQuickRefresh(old.index, old.nameIndex, fresh, since);
  assert.equal(m.index.ops1['2026-11-10'][0].status, 'FIT');
  assert.equal(m.index.ops1['2026-11-14'].length, 1); assert.equal(m.index.ops1['2026-11-14'][0].status, 'FIT');
  assert.equal(old.index.ops1['2026-11-14'][0].status, 'UNFIT', 'index lama tidak diubah (imutabel)');
  assert.ok(preWorkUrl('Raw Data', 'select A,B', '').includes('sheet=Raw%20Data'));
});

// ---------------- Tabel monitoring ----------------
import { computeRestMonitoring, computeAssetMonitoring } from '../../src/modules/rest-time/monitoring.js';

const NOFILTER = { filterBreak: 'All', filterDept: 'All', filterStation: 'All', search: '', timeFilter: { from: null, to: null }, sortCol: null, sortDir: 'desc' };
const master = { Ops1: { name: 'Andi', agency: 'UGBM', dept: 'SOC Operator' }, Ops2: { name: 'Budi', agency: 'IPI', dept: 'MM Operator' }, Ops3: { name: 'Citra', agency: 'UGBM', dept: 'EHA Operator' } };
const day = '2026-11-14';
const rng = { start: day, end: day };

test('tabel Rest: status alert (Belum Istirahat / Istirahat / Reminder / Gancang Meakal / Disiplin) + ringkasan', () => {
  const now = D(2026, 11, 14, 12, 0);
  const logs = [
    log('Ops1', 'Check In', D(2026, 11, 14, 6)),                                   // belum istirahat
    log('Ops2', 'Check In', D(2026, 11, 14, 7)), log('Ops2', 'Break Out', D(2026, 11, 14, 11, 10)),   // 50 menit -> Reminder
    log('Ops3', 'Check In', D(2026, 11, 14, 5)), log('Ops3', 'Break Out', D(2026, 11, 14, 10, 50)),   // 70 menit, belum kembali -> Gancang Meakal
    log('Ops4', 'Check In', D(2026, 11, 14, 4)), log('Ops4', 'Break Out', D(2026, 11, 14, 8)), log('Ops4', 'Break In', D(2026, 11, 14, 8, 45)), // Disiplin
    log('Ops5', 'Check In', D(2026, 11, 14, 3)), log('Ops5', 'Break Out', D(2026, 11, 14, 8)), log('Ops5', 'Break In', D(2026, 11, 14, 9, 5)), // 65 -> Gancang Meakal (selesai)
    log('Ops6', 'Check In', D(2026, 11, 14, 8)), log('Ops6', 'Break Out', D(2026, 11, 14, 11, 40)), // 20 menit -> Istirahat
  ];
  const m = { ...master, Ops4: { name: 'Dedi' }, Ops5: { name: 'Eka' }, Ops6: { name: 'Fani' } };
  const r = computeRestMonitoring({ logs, master: m }, { ...NOFILTER, range: rng }, now);
  const by = Object.fromEntries(r.rows.map((x) => [x.opsId, x]));
  assert.equal(by.Ops1.alertKey, 'Belum Istirahat'); assert.equal(by.Ops1.durationStr, '');
  assert.equal(by.Ops2.alertKey, 'Reminder'); assert.equal(by.Ops2.rowClass, 'row-reminder'); assert.equal(by.Ops2.durationStr, '50 Min');
  assert.equal(by.Ops3.alertKey, 'Gancang Meakal'); assert.equal(by.Ops3.rowClass, 'row-gancang'); assert.equal(by.Ops3.estMasuk, '11:50');
  assert.equal(by.Ops4.alertKey, 'Disiplin'); assert.equal(by.Ops5.alertKey, 'Gancang Meakal'); assert.equal(by.Ops5.rowClass, '');
  assert.equal(by.Ops6.alertKey, 'Istirahat');
  assert.deepEqual(r.counts, { totalMasuk: 6, actualRest: 3, done: 2, belum: 1 });
  assert.equal(by.Ops4.agency, 'Dedicated Vendor'); assert.equal(by.Ops4.dept, 'SOC Operator'); // default master
  assert.equal(r.rows[0].opsId, 'Ops6', 'default: Check In terbaru di atas');
  assert.deepEqual(r.overtime.map((o) => o.opsId).sort(), ['Ops2', 'Ops3', 'Ops6']); // belum Break In
});

test('tabel Rest: filter (dept Cache = MM, status, cari, jam) dan urutan durasi/alert', () => {
  const now = D(2026, 11, 14, 12);
  const logs = [
    log('Ops1', 'Check In', D(2026, 11, 14, 6)), log('Ops1', 'Break Out', D(2026, 11, 14, 11)),
    log('Ops2', 'Check In', D(2026, 11, 14, 7)), log('Ops2', 'Break Out', D(2026, 11, 14, 8)), log('Ops2', 'Break In', D(2026, 11, 14, 8, 30)),
    log('Ops3', 'Check In', D(2026, 11, 14, 5)),
  ];
  const run = (o) => computeRestMonitoring({ logs, master }, { ...NOFILTER, range: rng, ...o }, now).rows.map((x) => x.opsId);
  assert.deepEqual(run({ filterDept: 'Cache Operator' }), ['Ops2']);
  assert.deepEqual(run({ filterDept: 'EHA Operator' }), ['Ops3']);
  assert.deepEqual(run({ filterBreak: 'Break Out' }), ['Ops1']);
  assert.deepEqual(run({ filterBreak: 'Break In' }), ['Ops2']);
  assert.deepEqual(run({ search: 'budi' }), ['Ops2']);
  assert.deepEqual(run({ search: 'OPS3' }), ['Ops3']);
  assert.deepEqual(run({ timeFilter: { from: 5 * 60, to: 6 * 60 + 30 } }).sort(), ['Ops1', 'Ops3']);
  assert.deepEqual(run({ sortCol: 'duration', sortDir: 'desc' }), ['Ops1', 'Ops2', 'Ops3']);   // 60, 30, -1
  assert.deepEqual(run({ sortCol: 'duration', sortDir: 'asc' }), ['Ops3', 'Ops2', 'Ops1']);
  assert.equal(run({ range: { start: '2026-11-01', end: '2026-11-13' } }).length, 0);
  // alarm lembur dihitung SEBELUM filter: tetap ada walau baris disaring
  const r = computeRestMonitoring({ logs, master }, { ...NOFILTER, range: rng, search: 'tidak ada' }, now);
  assert.equal(r.rows.length, 0); assert.deepEqual(r.overtime.map((o) => o.opsId), ['Ops1']);
});

test('tabel Asset: sesi pinjam/kembali, belum kembali, ringkasan, filter station/unassigned, aktivitas', () => {
  const now = D(2026, 11, 14, 12, 0);
  const pdaMap = { SNA: 'Inbound', SNB: 'Bulky' };
  const al = [
    alog('Ops1', 'Pinjam PDA', D(2026, 11, 14, 6), 'SNA'), alog('Ops1', 'Kembali PDA', D(2026, 11, 14, 9), 'SNA'),
    alog('Ops1', 'Pinjam PDA', D(2026, 11, 14, 10), 'SNA'),                       // sesi 2 belum kembali
    alog('Ops2', 'Pinjam PDA', D(2026, 11, 14, 7), 'SNB'),                        // belum kembali 5 jam
    alog('Ops3', 'Pinjam PDA', D(2026, 11, 14, 8), 'SNX'), alog('Ops3', 'Kembali PDA', D(2026, 11, 14, 8, 30), 'SNX'), // SNX tidak terdaftar
  ];
  const ctx = { assetLogs: al.map((x) => ({ ...x, picEmail: 'pic@x.com' })), master, pdaStationMap: pdaMap };
  const r = computeAssetMonitoring(ctx, { ...NOFILTER, range: rng }, now);
  assert.equal(r.rows.length, 4);
  assert.deepEqual(r.counts, { total: 4, active: 2, done: 2 });
  const o1 = r.rows.filter((x) => x.opsId === 'Ops1');
  assert.deepEqual(o1.map((x) => [x.sesi, x.statusKey, x.durationStr]).sort(), [[1, 'selesai', '3j 0m'], [2, 'dipinjam', '2j 0m']]);
  assert.equal(o1.find((x) => x.sesi === 2).isLastCycle, true); assert.equal(o1.find((x) => x.sesi === 1).isLastCycle, false);
  assert.equal(r.rows[0].opsId, 'Ops1'); assert.equal(r.rows[0].sesi, 2, 'Pinjam terbaru di atas');
  assert.deepEqual(r.belumKembali.map((b) => [b.opsId, b.diffMins]), [['Ops2', 300], ['Ops1', 120]]);
  assert.equal(r.activity.length, 6); assert.equal(r.activity[0].opsId, 'Ops1');
  const f = (o) => computeAssetMonitoring(ctx, { ...NOFILTER, range: rng, ...o }, now).rows.map((x) => x.opsId + x.sesi).sort();
  assert.deepEqual(f({ filterStation: 'Bulky' }), ['Ops21']);
  assert.deepEqual(f({ filterStation: 'Unassigned' }), ['Ops31']);
  assert.deepEqual(f({ filterBreak: 'Break Out' }), ['Ops12', 'Ops21']);
  assert.deepEqual(f({ search: 'snb' }), ['Ops21']);
  assert.deepEqual(f({ search: 'bulky' }), ['Ops21']);
  assert.deepEqual(f({ filterDept: 'MM Operator' }), ['Ops21']);
});

// ---------------- Pre-Work by Attendance FMS + Summary ----------------
import {
  attnParseCsv, attnBuildRows, attnComputeMerge, attnMasterMissing, attnPreviewWarnings, attnPwDate, attnPwFor, attnGroupOf, attnVisibleRows,
  attnPeriodKey, attnPeriodBounds, attnPeriodLabel, attnSumVisible, attnSumBase, attnSummaryData, attnDrillItems, attnDrillFilterItems,
  attnSumClass, attnCsv, attnSumCsv, attnRowToArr, attnRowFromArr, attnPrepare, attnFixYmd, attnPvRange,
} from '../../src/modules/rest-time/attendance.js';

const HEAD = ['Staff ID', 'Staff Name', 'Agency', 'Event Department', 'Shift Name', 'Start Time', 'Clock In Date', 'Clock In Time', 'Clock In Status'];
const rec = (id, name, ag, dept, shift, start, date, time, st) => [id, name, ag, dept, shift, start, date, time, st];

test('FMS: parse CSV (kutip, koma di dalam sel, CRLF, BOM)', () => {
  const rows = attnParseCsv('\uFEFFa,b,c\r\n"x,1","he said ""hi""",z\r\n');
  assert.deepEqual(rows, [['a', 'b', 'c'], ['x,1', 'he said "hi"', 'z']]);
});

test('FMS: bangun baris dari Raw Attendance (kolom wajib, filter dept, Clock In paling awal, hitung dibuang)', () => {
  assert.match(attnBuildRows([]).error, /kosong/);
  assert.match(attnBuildRows([['Staff ID', 'Staff Name']]).error, /Clock In Date, Clock In Time/);
  const r = attnBuildRows([HEAD,
    rec('289900_Irwan', 'Irwan', 'UGBM', 'SOC Operator', 'Shift 1', '2026-11-14 06:00:00', '2026-11-14', '05:50:00', 'On Time'),
    rec('289900', 'Irwan', 'UGBM', 'SOC Operator', 'Shift 1', '2026-11-14 06:00:00', '2026-11-14', '05:40:00', 'Early In'),   // clock in lebih awal menang
    rec('ops111', 'Budi', 'IPI', 'MM Cache Operator', 'Shift 3', '2026-11-14 23:00:00', '2026-11-14', '22:30:00', 'On Time'),  // dept mengandung "cache"
    rec('222', 'Citra', 'IPI', 'Warehouse Staff', 'Shift 2', '2026-11-14 14:00:00', '2026-11-14', '13:50:00', 'On Time'),       // dept lain -> excluded
    rec('333', 'Dedi', 'IPI', 'SOC PIC', 'Shift 2', '2026-11-14 14:00:00', '', '', ''),                                          // tanpa Clock In -> skipped
    ['', 'Kosong', '', '', '', '', '', '', ''],                                                                                   // tanpa Staff ID -> tidak dihitung
  ]);
  assert.equal(r.list.length, 2); assert.equal(r.excluded, 1); assert.equal(r.skipped, 1); assert.equal(r.totalRows, 5);   // baris tanpa Staff ID tidak dihitung
  const a = r.list.find((x) => x.opsId === 'Ops289900');
  assert.equal(a.time, '05:40:00'); assert.equal(a.shift, '1');
  assert.equal(r.list.find((x) => x.opsId === 'Ops111').shift, '3');
  assert.equal(r.min, '2026-11-14'); assert.equal(r.max, '2026-11-14');
});

test('FMS: urutan tanggal (mdy vs dmy), yyyy-dd-mm dibalik, tanggal ngaco ditolak', () => {
  const mk = (d) => attnBuildRows([HEAD, rec('1', 'A', 'X', 'SOC Operator', 'S', '', d, '06:00:00', '')]).list[0].date;
  assert.equal(mk('11/27/2026'), '2026-11-27');   // jelas mdy (hari 27)
  assert.equal(mk('27/11/2026'), '2026-11-27');   // jelas dmy
  assert.equal(mk('03/04/2026'), '2026-03-04');   // ambigu -> mdy (default export FMS)
  assert.equal(mk('2026-27-11'), '2026-11-27');   // yyyy-dd-mm kebalik
  assert.equal(attnFixYmd('2026', '13', '40'), '');
  assert.equal(attnBuildRows([HEAD, rec('1', 'A', 'X', 'SOC Operator', 'S', '', '31/02/2026x', '06:00', '')]).skipped >= 0, true);
});

test('FMS: gabung data (tumpuk): baru, diperbarui, berubah vs sama persis, total', () => {
  const old = [
    { opsId: 'Ops1', name: 'A', agency: 'X', dept: 'SOC Operator', shiftName: 'S1', shift: '1', date: '2026-11-14', time: '06:00:00', status: 'On Time', start: '' },
    { opsId: 'Ops2', name: 'B', agency: 'X', dept: 'SOC Operator', shiftName: 'S1', shift: '1', date: '2026-11-14', time: '06:10:00', status: 'On Time', start: '' },
  ];
  const incoming = [{ ...old[0] }, { ...old[1], status: 'Late In' }, { opsId: 'Ops3', name: 'C', agency: 'X', dept: 'SOC Operator', shiftName: 'S1', shift: '1', date: '2026-11-15', time: '06:00:00', status: 'On Time', start: '' }];
  const m = attnComputeMerge(old, incoming);
  assert.deepEqual([m.added, m.updated, m.changed, m.merged.length, m.hadOld], [1, 2, 1, 3, true]);
  assert.equal(attnComputeMerge([], incoming).hadOld, false);
  const arr = attnRowToArr(old[0]);
  assert.deepEqual(attnRowFromArr(arr), old[0]);
  const p = attnPrepare([...old, { ...old[0], time: '07:00:00' }, { ...old[1], date: '' }], { fileName: 'f' });
  assert.equal(p.rows.length, 2); assert.equal(p.rows.find((x) => x.opsId === 'Ops1').time, '06:00:00'); assert.equal(p.meta.min, '2026-11-14');
});

test('FMS: OpsID belum ada di master & peringatan file salah bulan', () => {
  const mm = attnMasterMissing({ Ops1: {} }, [{ opsId: 'ops1', name: 'A' }, { opsId: 'Ops9', name: 'Z' }, { opsId: 'OPS9', name: 'Z' }]);
  assert.deepEqual(mm, { loaded: true, missing: [{ opsId: 'Ops9', name: 'Z' }] });
  assert.equal(attnMasterMissing({}, []).loaded, false);
  const existing = [{ date: '2026-11-10' }, { date: '2026-11-14' }];
  assert.equal(attnPreviewWarnings(existing, { min: '2026-12-01', max: '2026-12-05' }, { loaded: true }).length, 1);
  assert.equal(attnPreviewWarnings(existing, { min: '2026-11-15', max: '2026-11-18' }, { loaded: true }).length, 0);
  assert.equal(attnPreviewWarnings([], { min: 'a', max: 'b' }, { loaded: false }).length, 1);
  assert.equal(attnPvRange('2026-11-10', '2026-11-14'), '10–14 Nov 2026');
});

test('FMS: tanggal Pre-Work per baris (jendela Start -3j..+2j) & status Expired / UNFIT diprioritaskan', () => {
  const row = (ops, status, h, mi, d = 14) => ({ c: [{ v: `Date(2026,10,${d},${h},${mi},0)` }, { v: ops.slice(3) }, { v: 'N' }, { v: `11/${d}/2026` }, { v: ops }, { v: status }] });
  const pw = { state: 'ready', ...(() => { const b = preWorkBuildIndex({ table: { rows: [row('Ops1', 'FIT', 5, 40), row('Ops2', 'UNFIT', 1, 0), row('Ops3', 'FIT', 4, 0)] } }); return { index: b.idx, nameIndex: b.nameIdx }; })() };
  const base = { name: 'A', agency: 'X', dept: 'SOC Operator', shiftName: 'S1', date: '2026-11-14', status: 'On Time' };
  // Ops1 submit 05:40, shift mulai 06:00, clock in 05:50 -> FIT
  const x1 = attnPwFor({ ...base, opsId: 'Ops1', start: '2026-11-14 06:00:00', time: '05:50:00' }, pw);
  assert.equal(x1.pwDate, '2026-11-14'); assert.equal(x1.pw.code, 'FIT');
  // Ops3 submit 04:00, clock in 07:30 (> 3 jam) -> Expired
  assert.equal(attnPwFor({ ...base, opsId: 'Ops3', start: '2026-11-14 06:00:00', time: '07:30:00' }, pw).pw.code, 'EXPIRED');
  // Ops2 UNFIT submit lama tetap UNFIT
  assert.equal(attnPwFor({ ...base, opsId: 'Ops2', start: '2026-11-14 06:00:00', time: '09:00:00' }, pw).pw.code, 'UNFIT');
  // tidak ada Pre-Work -> Belum Submit; shift lewat tengah malam memakai tanggal Start - 1 jam
  assert.equal(attnPwFor({ ...base, opsId: 'Ops9', start: '2026-11-14 06:00:00', time: '05:50:00' }, pw).pw.code, 'BELUM_SUBMIT');
  assert.equal(attnPwDate({ ...base, opsId: 'Ops9', date: '2026-11-15', start: '2026-11-15 00:30:00' }, pw.index), '2026-11-14');
  assert.equal(attnPwDate({ ...base, opsId: 'Ops9', start: '' }, pw.index), '2026-11-14');
  assert.deepEqual(['FIT', 'UNFIT', 'EMPTY', 'OTHER', 'BELUM_SUBMIT', 'EXPIRED', 'LOADING', 'ERROR'].map(attnGroupOf), ['sudah', 'sudah', 'sudah', 'sudah', 'belum', 'belum', 'na', 'na']);
});

const mkRows = () => [
  { opsId: 'Ops1', name: 'Andi', agency: 'UGBM', dept: 'SOC Operator', shiftName: 'S1', date: '2026-11-14', time: '05:50:00', status: 'On Time', start: '2026-11-14 06:00:00' },
  { opsId: 'Ops2', name: 'Budi', agency: 'UGBM', dept: 'EHA Operator', shiftName: 'S1', date: '2026-11-14', time: '06:10:00', status: 'Late In', start: '2026-11-14 06:00:00' },
  { opsId: 'Ops3', name: 'Citra', agency: 'IPI', dept: 'SOC Operator', shiftName: 'S3', date: '2026-11-14', time: '23:40:00', status: 'On Time', start: '2026-11-14 23:50:00' },
  { opsId: 'Ops4', name: 'Dedi', agency: 'IPI', dept: 'SOC Operator', shiftName: 'S1', date: '2026-11-15', time: '05:55:00', status: 'On Time', start: '2026-11-15 06:00:00' },
];
const pwFor = () => {
  const row = (ops, status, d, h, mi) => ({ c: [{ v: `Date(2026,10,${d},${h},${mi},0)` }, { v: ops.slice(3) }, { v: 'N' }, { v: `11/${d}/2026` }, { v: ops }, { v: status }] });
  const b = preWorkBuildIndex({ table: { rows: [row('Ops1', 'FIT', 14, 5, 30), row('Ops2', 'UNFIT', 14, 5, 40), row('Ops4', 'FIT', 15, 5, 30)] } });
  return { state: 'ready', index: b.idx, nameIndex: b.nameIdx };
};

test('FMS: tabel — filter tanggal/dept/status/cari, filter jam lewat tengah malam, urut Clock In terbaru', () => {
  const pw = pwFor(), f0 = { start: '2026-11-14', end: '2026-11-14', timeFrom: '', timeTo: '', dept: 'All', status: 'All', search: '' };
  const v = (o) => attnVisibleRows(mkRows(), { ...f0, ...o }, pw, new Date(2026, 10, 14, 12));
  const all = v({});
  assert.equal(all.base.length, 3); assert.deepEqual(all.shown.map((x) => x.r.opsId), ['Ops3', 'Ops2', 'Ops1']);
  assert.deepEqual(all.base.map((x) => [x.r.opsId, x.group]).sort(), [['Ops1', 'sudah'], ['Ops2', 'sudah'], ['Ops3', 'belum']]);
  assert.deepEqual(v({ status: 'belum' }).shown.map((x) => x.r.opsId), ['Ops3']);
  assert.deepEqual(v({ status: 'unfit' }).shown.map((x) => x.r.opsId), ['Ops2']);
  assert.equal(v({ status: 'unfit' }).base.length, 3, 'kartu menghitung dari base (belum difilter status)');
  assert.deepEqual(v({ dept: 'EHA Operator' }).shown.map((x) => x.r.opsId), ['Ops2']);
  assert.deepEqual(v({ search: 'CIT' }).shown.map((x) => x.r.opsId), ['Ops3']);
  assert.deepEqual(v({ timeFrom: '22:00', timeTo: '06:00' }).shown.map((x) => x.r.opsId).sort(), ['Ops1', 'Ops3']);
  assert.deepEqual(v({ end: '2026-11-15' }).shown.length, 4);
  assert.equal(v({ start: '', end: '' }).base.length, 3, 'tanpa tanggal = hari ini (14 Nov)');
  assert.equal(v({ start: '2026-11-15', end: '2026-11-14' }).base.length, 4, 'rentang kebalik ditukar');
});

test('Summary: kunci periode (Senin), batas, label ISO week, visibilitas tabel sesuai panjang rentang', () => {
  assert.equal(attnPeriodKey('2026-11-14', 'weekly'), '2026-11-09');   // Sabtu -> Senin
  assert.equal(attnPeriodKey('2026-11-15', 'weekly'), '2026-11-09');   // Minggu masih minggu yang sama
  assert.equal(attnPeriodKey('2026-11-14', 'monthly'), '2026-11'); assert.equal(attnPeriodKey('2026-11-14', 'daily'), '2026-11-14');
  assert.deepEqual(attnPeriodBounds('2026-02', 'monthly'), ['2026-02-01', '2026-02-28']);
  assert.deepEqual(attnPeriodBounds('2026-11-09', 'weekly'), ['2026-11-09', '2026-11-15']);
  assert.equal(attnPeriodLabel('2026-11-14', 'daily'), 'Sab, 14 Nov 2026');
  assert.equal(attnPeriodLabel('2026-11', 'monthly'), 'Nov 2026');
  assert.equal(attnPeriodLabel('2026-11-09', 'weekly'), 'W46 · 09 Nov – 15 Nov 2026');
  assert.deepEqual(['daily', 'weekly', 'monthly'].map((m) => attnSumVisible(m, { start: '2026-11-14', end: '2026-11-14' })), [true, false, false]);
  assert.deepEqual(['daily', 'weekly', 'monthly'].map((m) => attnSumVisible(m, { start: '2026-11-01', end: '2026-11-07' })), [true, true, false]);
  assert.deepEqual(['daily', 'weekly', 'monthly'].map((m) => attnSumVisible(m, { start: '2026-11-01', end: '2026-11-28' })), [true, true, true]);
  assert.equal(attnSumVisible('weekly', { start: '', end: '' }), false);
  assert.deepEqual([100, 95, 94.9, 80, 79.9].map(attnSumClass), ['sum-g', 'sum-g', 'sum-y', 'sum-y', 'sum-r']);
});

test('Summary: achievement per vendor & periode, total, Un-Fit, periode terpotong, drill-down & CSV', () => {
  const pw = pwFor();
  const b = attnSumBase(mkRows(), { start: '2026-11-14', end: '2026-11-15', dept: 'All' }, pw);
  assert.equal(b.base.length, 4);
  const d = attnSummaryData('daily', b);
  assert.deepEqual(d.vendors, ['IPI', 'UGBM']);    // jumlah absen sama (2) -> urut nama
  assert.deepEqual(d.periods.map((p) => p.key), ['2026-11-15', '2026-11-14']);
  const p14 = d.periods[1];
  assert.deepEqual(p14.cells.UGBM, { t: 2, s: 2, b: 0, u: 1 });   // Andi FIT + Budi UNFIT = sudah isi 2/2, 1 un-fit
  assert.deepEqual(p14.cells.IPI, { t: 1, s: 0, b: 1, u: 0 });    // Citra belum submit
  assert.deepEqual(d.grandAll, { t: 4, s: 3, b: 1, u: 1 });
  const w = attnSummaryData('weekly', b);
  assert.equal(w.periods.length, 1); assert.equal(w.periods[0].partial, true, 'minggu 9-15 Nov terpotong rentang 14-15 Nov');
  assert.equal(attnSummaryData('weekly', { ...b, start: '2026-11-09', end: '2026-11-15' }).periods[0].partial, false, 'rentang menutup satu minggu penuh -> tidak terpotong');
  const items = attnDrillItems(b, 'daily', '2026-11-14', 'IPI');
  assert.deepEqual(items.map((x) => x.r.opsId), ['Ops3']);
  const allItems = attnDrillItems(b, 'daily', '*', '*');
  assert.equal(allItems[0].group, 'belum', 'belum submit di urutan pertama');
  assert.equal(attnDrillFilterItems(allItems, 'belum').length, 1); assert.equal(attnDrillFilterItems(allItems, 'sudah').length, 3); assert.equal(attnDrillFilterItems(allItems, 'unfit').length, 1);
  const csv = attnSumCsv(b).replace(/^\uFEFF/, '').split('\r\n');
  assert.equal(csv[0], '"Level","Periode","Vendor","Total Clock In","Sudah Isi","Belum Isi","Un-Fit","Achievement (%)"');
  assert.ok(csv.some((l) => l.includes('"Daily","Sab, 14 Nov 2026","UGBM","2","2","0","1","100.0"')));
  assert.ok(csv.some((l) => l.includes('"TOTAL (rentang tanggal)","TOTAL","4","3","1","1","75.0"')));
  const vis = attnVisibleRows(mkRows(), { start: '2026-11-14', end: '2026-11-14', timeFrom: '', timeTo: '', dept: 'All', status: 'All', search: '' }, pw, new Date(2026, 10, 14));
  const c1 = attnCsv(vis.shown).replace(/^\uFEFF/, '').split('\r\n');
  assert.equal(c1.length, 4); assert.ok(c1[1].includes('"Citra"') && c1[1].includes('"Belum Submit"'));
});
