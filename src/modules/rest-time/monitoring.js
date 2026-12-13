// Hitung isi tabel & ringkasan Rest / Asset. Dulunya bercampur dengan penulisan HTML di render-monitoring.js;
// sekarang fungsi murni: data masuk lewat parameter, hasilnya berupa baris data siap ditampilkan.
import { parseDateTime, formatTime, matchTimeFilter, alertStatusSeverity } from './time.js';
import { buildCycleGapIndex, cycleGapsForRow } from './cycle.js';

const lc = (s) => String(s || '').toLowerCase();

// ctx = { logs, master } ; f = { range, timeFilter, filterBreak, filterDept, search, sortCol, sortDir }
export function computeRestMonitoring(ctx, f, now = new Date()) {
  const { logs, master } = ctx;
  const search = lc(f.search).trim();
  const cycleGapIdx = buildCycleGapIndex(logs, now.getTime());

  // pasangan (OpsID, tanggal) yang punya log di rentang filter
  const pairs = [], seen = {};
  logs.forEach((log) => {
    if (log.workingDate < f.range.start || log.workingDate > f.range.end) return;
    const key = log.opsId + '|' + log.workingDate;
    if (!seen[key]) { seen[key] = true; pairs.push({ opsId: log.opsId, date: log.workingDate }); }
  });
  pairs.sort((a, b) => (a.date === b.date ? a.opsId.localeCompare(b.opsId) : a.date.localeCompare(b.date)));

  const counts = { totalMasuk: 0, actualRest: 0, done: 0, belum: 0 };
  const rows = [];
  const overtime = []; // kandidat alarm lembur: dihitung SEBELUM filter (alarm tidak boleh hilang gara-gara filter)

  pairs.forEach((pair) => {
    const opsId = pair.opsId, date = pair.date;
    const userRaw = master[opsId] || {};
    const name = userRaw.name || 'Unknown', agency = userRaw.agency || 'Dedicated Vendor', dept = userRaw.dept || 'SOC Operator';

    const userLogs = logs.filter((l) => l.opsId === opsId && l.workingDate === date);
    const ciLogs = userLogs.filter((l) => l.breakType === 'Check In');
    const checkInTime = ciLogs.length ? parseDateTime(ciLogs[ciLogs.length - 1].timestamp) : null;
    const bo = userLogs.find((l) => l.breakType === 'Break Out'), bi = userLogs.find((l) => l.breakType === 'Break In');
    const breakOutTime = bo ? parseDateTime(bo.timestamp) : null;
    const breakInTime = bi ? parseDateTime(bi.timestamp) : null;

    if (breakOutTime && !breakInTime) overtime.push({ opsId, dateStr: date, breakOutTime, name, agency, dept });

    let currentStatus = 'Belum Istirahat';
    if (breakOutTime && !breakInTime) currentStatus = 'Break Out';
    if (breakOutTime && breakInTime) currentStatus = 'Break In';

    let matchDept;
    if (f.filterDept === 'All') matchDept = true;
    else if (f.filterDept === 'Cache Operator') matchDept = lc(dept).includes('cache') || lc(dept).includes('mm operator');
    else matchDept = lc(dept) === lc(f.filterDept);

    if (!matchTimeFilter(checkInTime, f.timeFilter)) return;
    if (f.filterBreak !== 'All' && f.filterBreak !== currentStatus) return;
    if (!matchDept) return;
    if (search && !lc(opsId).includes(search) && !lc(name).includes(search)) return;

    counts.totalMasuk++;
    if (!breakOutTime) counts.belum++;
    if (breakOutTime && !breakInTime) counts.actualRest++;
    if (breakOutTime && breakInTime) counts.done++;

    let estMasuk = '', durationStr = '', alertKey = 'Belum Istirahat', sortDurationMinutes = -1, rowClass = '';
    if (breakOutTime) {
      estMasuk = formatTime(new Date(breakOutTime.getTime() + 60 * 60000));
      if (!breakInTime) {
        const diff = Math.floor((now - breakOutTime) / 60000);
        durationStr = diff + ' Min'; sortDurationMinutes = diff;
        if (diff > 60) { alertKey = 'Gancang Meakal'; rowClass = 'row-gancang'; }
        else if (diff >= 50) { alertKey = 'Reminder'; rowClass = 'row-reminder'; }
        else alertKey = 'Istirahat';
      } else {
        const diff = Math.floor((breakInTime - breakOutTime) / 60000);
        durationStr = diff + ' Min'; sortDurationMinutes = diff;
        alertKey = diff > 60 ? 'Gancang Meakal' : 'Disiplin';
      }
    }

    rows.push({
      key: opsId + '|' + date, opsId, date, name, agency, dept, checkInTime, breakOutTime, breakInTime, estMasuk, durationStr,
      alertKey, rowClass, sortDurationMinutes, alertSeverity: alertStatusSeverity(alertKey),
      checkInMs: checkInTime ? checkInTime.getTime() : -Infinity, gaps: cycleGapsForRow(cycleGapIdx, opsId, date),
    });
  });

  if (f.sortCol === 'duration') rows.sort((a, b) => (f.sortDir === 'desc' ? b.sortDurationMinutes - a.sortDurationMinutes : a.sortDurationMinutes - b.sortDurationMinutes));
  else if (f.sortCol === 'alert') rows.sort((a, b) => (f.sortDir === 'desc' ? b.alertSeverity - a.alertSeverity : a.alertSeverity - b.alertSeverity));
  else rows.sort((a, b) => (a.checkInMs === b.checkInMs ? 0 : (b.checkInMs > a.checkInMs ? 1 : -1))); // default: Check In terbaru di atas

  return { rows, counts, overtime };
}

// ctx = { assetLogs, master, pdaStationMap } ; f = { range, timeFilter, filterBreak, filterDept, filterStation, search }
export function computeAssetMonitoring(ctx, f, now = new Date()) {
  const { assetLogs, master, pdaStationMap } = ctx;
  const search = lc(f.search).trim();
  const stationOf = (sn) => pdaStationMap[sn] || '';

  const pairs = [], seen = {};
  assetLogs.forEach((log) => {
    if (log.workingDate < f.range.start || log.workingDate > f.range.end) return;
    const key = log.opsId + '|' + log.workingDate;
    if (!seen[key]) { seen[key] = true; pairs.push({ opsId: log.opsId, date: log.workingDate }); }
  });
  pairs.sort((a, b) => (a.date === b.date ? a.opsId.localeCompare(b.opsId) : a.date.localeCompare(b.date)));

  const counts = { total: 0, active: 0, done: 0 };
  const rows = [], belumKembali = [], activity = [];

  pairs.forEach((pair) => {
    const opsId = pair.opsId, date = pair.date;
    const userRaw = master[opsId] || {};
    const name = userRaw.name || 'Unknown', dept = userRaw.dept || 'SOC Operator';

    const userAssetLogs = assetLogs.filter((l) => l.opsId === opsId && l.workingDate === date);
    userAssetLogs.sort((a, b) => parseDateTime(a.timestamp) - parseDateTime(b.timestamp));
    userAssetLogs.forEach((log) => {
      activity.push({ opsId, name, action: log.action, snFull: log.serialNumber, timestamp: parseDateTime(log.timestamp), picEmail: log.picEmail || '-' });
    });

    // sesi = satu Pinjam + (Kembali). Pinjam berikutnya tanpa Kembali menutup sesi sebelumnya sebagai "belum kembali".
    const cycles = [];
    let openPinjam = null;
    userAssetLogs.forEach((log) => {
      if (log.action === 'Pinjam PDA') { if (openPinjam) cycles.push({ pinjam: openPinjam, kembali: null }); openPinjam = log; }
      else if (log.action === 'Kembali PDA') { cycles.push({ pinjam: openPinjam, kembali: log }); openPinjam = null; }
    });
    if (openPinjam) cycles.push({ pinjam: openPinjam, kembali: null });

    cycles.forEach((c) => {
      if (c.pinjam && !c.kembali) {
        const pinjamTime = parseDateTime(c.pinjam.timestamp);
        belumKembali.push({ opsId, name, snFull: c.pinjam.serialNumber, pinjamTime, diffMins: Math.floor((now - pinjamTime) / 60000) });
      }
    });

    const matchDept = f.filterDept === 'All' || lc(dept) === lc(f.filterDept);
    const snOf = (c) => (c.pinjam ? c.pinjam.serialNumber : (c.kembali ? c.kembali.serialNumber : ''));
    const allSn = cycles.map(snOf).join(' ').toLowerCase();
    const allStations = cycles.map((c) => stationOf(snOf(c))).join(' ').toLowerCase();
    const matchSearch = !search || lc(opsId).includes(search) || lc(name).includes(search) || allSn.includes(search) || allStations.includes(search);
    if (!matchDept || !matchSearch) return;

    cycles.forEach((cycle, idx) => {
      const pinjamLog = cycle.pinjam, kembaliLog = cycle.kembali;
      const pinjamTime = pinjamLog ? parseDateTime(pinjamLog.timestamp) : null;
      const kembaliTime = kembaliLog ? parseDateTime(kembaliLog.timestamp) : null;
      const snFull = pinjamLog ? pinjamLog.serialNumber : (kembaliLog ? kembaliLog.serialNumber : '-');
      const station = stationOf(snFull);

      const currentStatus = pinjamTime && !kembaliTime ? 'Break Out' : 'Break In';
      if (!(f.filterBreak === 'All' || f.filterBreak === currentStatus)) return;
      if (!(f.filterStation === 'All' || (f.filterStation === 'Unassigned' ? !station : station === f.filterStation))) return;
      if (!matchTimeFilter(pinjamTime || kembaliTime, f.timeFilter)) return;

      counts.total++;
      if (pinjamTime && !kembaliTime) counts.active++;
      if (pinjamTime && kembaliTime) counts.done++;

      const picEmail = kembaliLog ? (kembaliLog.picEmail || '-') : (pinjamLog ? (pinjamLog.picEmail || '-') : '-');
      let durationStr = '-', statusKey = 'dipinjam';
      if (pinjamTime && kembaliTime) {
        const d = Math.floor((kembaliTime - pinjamTime) / 60000);
        durationStr = `${Math.floor(d / 60)}j ${d % 60}m`; statusKey = 'selesai';
      } else if (pinjamTime) {
        const d = Math.floor((now - pinjamTime) / 60000);
        durationStr = `${Math.floor(d / 60)}j ${d % 60}m`;
      }
      const t0 = pinjamTime || kembaliTime;
      rows.push({
        key: opsId + '|' + date + '|' + idx, date, opsId, name, sesi: idx + 1, dept, snFull, station, pinjamTime, kembaliTime,
        durationStr, statusKey, picEmail, ms: t0 ? t0.getTime() : -Infinity, isLastCycle: idx === cycles.length - 1,
      });
    });
  });

  rows.sort((a, b) => (a.ms === b.ms ? 0 : (b.ms > a.ms ? 1 : -1))); // Jam Pinjam terbaru di atas
  belumKembali.sort((a, b) => b.diffMins - a.diffMins);
  activity.sort((a, b) => b.timestamp - a.timestamp);
  return { rows, counts, belumKembali, activity };
}

// Teks status untuk export CSV (sama dengan teks badge di tabel)
export const ALERT_LABEL = { 'Belum Istirahat': 'Belum Istirahat', 'Gancang Meakal': 'Gancang Meakal', Reminder: 'Reminder (>=50m)', Istirahat: 'Istirahat', Disiplin: 'Disiplin' };
