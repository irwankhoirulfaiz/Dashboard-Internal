// Aturan pinjam/kembali PDA (Asset Usage) — dipindah apa adanya dari scan-and-alerts.js & pda-data.js.
// ctx = { logs, assetLogs, master, pdaStationMap }; "sekarang" bisa disuntik (now) supaya bisa diuji.
import { parseDateTime } from './time.js';
import { PDA_SERIAL_NUMBERS, STATION_LIST } from './pdaData.js';

const NINE_HOURS = 9 * 60 * 60 * 1000;

export function calculateNextAssetState(assetLogs, opsId, actualDateStr, now = new Date()) {
  const userLogs = assetLogs.filter((log) => log.opsId.toLowerCase() === opsId.toLowerCase());
  userLogs.sort((a, b) => parseDateTime(a.timestamp) - parseDateTime(b.timestamp));
  if (userLogs.length === 0) return { action: 'Pinjam PDA', logDate: actualDateStr };

  const lastLog = userLogs[userLogs.length - 1];
  const hoursPassed = (now - parseDateTime(lastLog.timestamp)) / (1000 * 60 * 60);
  if (hoursPassed > 12) return { action: 'Pinjam PDA', logDate: actualDateStr };

  if (lastLog.action === 'Pinjam PDA') return { action: 'Kembali PDA', logDate: lastLog.workingDate };
  return { action: 'Pinjam PDA', logDate: actualDateStr };
}

// Check In terakhir milik OpsID ini yang waktunya <= referenceTime
export function getShiftCheckInTime(logs, opsId, referenceTime) {
  const checkIns = logs
    .filter((log) => log.opsId.toLowerCase() === opsId.toLowerCase() && log.breakType === 'Check In')
    .map((log) => parseDateTime(log.timestamp))
    .filter(Boolean)
    .sort((a, b) => a - b);
  let candidate = null;
  checkIns.forEach((t) => { if (t <= referenceTime) candidate = t; });
  return candidate;
}

// PDA terkunci kalau masih dipinjam, atau sudah dikembalikan tapi baru "Kembali" ke-1 (sesi 2 belum selesai) — sampai Check In + 9 jam
export function getActiveAssetLock(ctx, fullSn, now = new Date()) {
  const { logs, assetLogs, master } = ctx;
  const snLogs = assetLogs.filter((log) => log.serialNumber === fullSn);
  if (snLogs.length === 0) return null;
  snLogs.sort((a, b) => parseDateTime(a.timestamp) - parseDateTime(b.timestamp));

  const lastLog = snLogs[snLogs.length - 1];
  let holderOpsId, pinjamLog;

  if (lastLog.action === 'Pinjam PDA') {
    holderOpsId = lastLog.opsId;
    pinjamLog = lastLog;
  } else {
    const kembaliKeCount = assetLogs.filter((log) => log.opsId.toLowerCase() === lastLog.opsId.toLowerCase()
      && log.workingDate === lastLog.workingDate
      && log.action === 'Kembali PDA'
      && parseDateTime(log.timestamp) <= parseDateTime(lastLog.timestamp)).length;
    if (kembaliKeCount >= 2) return null;

    holderOpsId = lastLog.opsId;
    const priorPinjams = assetLogs.filter((log) => log.serialNumber === fullSn
      && log.opsId.toLowerCase() === lastLog.opsId.toLowerCase()
      && log.action === 'Pinjam PDA'
      && parseDateTime(log.timestamp) <= parseDateTime(lastLog.timestamp))
      .sort((a, b) => parseDateTime(b.timestamp) - parseDateTime(a.timestamp));
    pinjamLog = priorPinjams[0];
    if (!pinjamLog) return null;
  }

  const pinjamTime = parseDateTime(pinjamLog.timestamp);
  const checkInTime = getShiftCheckInTime(logs, holderOpsId, pinjamTime);
  const lockBaseTime = checkInTime || pinjamTime;
  const lockExpiry = new Date(lockBaseTime.getTime() + NINE_HOURS);
  if (now >= lockExpiry) return null;

  const userRaw = master[holderOpsId] || {};
  return { opsId: holderOpsId, name: userRaw.name || 'Unknown', expiry: lockExpiry };
}

// PDA yang WAJIB dipakai operator ini lagi (sampai sesi 2 selesai / lewat Check In + 9 jam); null = bebas pilih
export function getOperatorRequiredSn(ctx, opsId, now = new Date()) {
  const { logs, assetLogs } = ctx;
  const userLogs = assetLogs.filter((log) => log.opsId.toLowerCase() === opsId.toLowerCase());
  if (userLogs.length === 0) return null;
  userLogs.sort((a, b) => parseDateTime(a.timestamp) - parseDateTime(b.timestamp));

  const lastLog = userLogs[userLogs.length - 1];
  if (lastLog.action === 'Kembali PDA') {
    const kembaliKeCount = userLogs.filter((log) => log.workingDate === lastLog.workingDate
      && log.action === 'Kembali PDA'
      && parseDateTime(log.timestamp) <= parseDateTime(lastLog.timestamp)).length;
    if (kembaliKeCount >= 2) return null;
  }

  const pinjamLog = lastLog.action === 'Pinjam PDA' ? lastLog
    : userLogs.filter((log) => log.action === 'Pinjam PDA' && parseDateTime(log.timestamp) <= parseDateTime(lastLog.timestamp))
      .sort((a, b) => parseDateTime(b.timestamp) - parseDateTime(a.timestamp))[0];
  if (!pinjamLog) return null;

  const pinjamTime = parseDateTime(pinjamLog.timestamp);
  const checkInTime = getShiftCheckInTime(logs, opsId, pinjamTime);
  const baseTime = checkInTime || pinjamTime;
  const expiry = new Date(baseTime.getTime() + NINE_HOURS);
  if (now >= expiry) return null;

  return { sn: pinjamLog.serialNumber, last5: pinjamLog.last5Sn || pinjamLog.serialNumber.slice(-5), expiry: expiry };
}

// Operator harus punya Check In aktif (<= 12 jam) di Rest Time sebelum boleh Pinjam PDA
export function hasActiveCheckIn(logs, opsId, now = new Date()) {
  const checkInTime = getShiftCheckInTime(logs, opsId, now);
  if (!checkInTime) return false;
  return (now - checkInTime) / (1000 * 60 * 60) <= 12;
}

// 5 digit terakhir -> SN lengkap (cari di daftar bawaan + SN tambahan di Database Asset)
export function findFullSerialNumber(pdaStationMap, last5) {
  if (!last5 || last5.length < 5) return null;
  const extraSN = Object.keys(pdaStationMap).filter((sn) => PDA_SERIAL_NUMBERS.indexOf(sn) === -1);
  return PDA_SERIAL_NUMBERS.concat(extraSN).find((sn) => sn.endsWith(last5.trim())) || null;
}

// PDA idle per station: SN yang aksi terakhirnya (di rentang tanggal) bukan "Pinjam PDA"
export function computeStationIdleCounts(assetLogs, pdaStationMap, startStr, endStr) {
  const snLastAction = {};
  assetLogs.forEach(function (log) {
    if (log.workingDate < startStr || log.workingDate > endStr || !log.serialNumber) return;
    const prev = snLastAction[log.serialNumber];
    if (!prev || parseDateTime(log.timestamp) > parseDateTime(prev.timestamp)) snLastAction[log.serialNumber] = log;
  });
  const idleCounts = {};
  STATION_LIST.forEach(function (st) { idleCounts[st] = 0; });
  Object.keys(pdaStationMap).forEach(function (sn) {
    const station = pdaStationMap[sn];
    const last = snLastAction[sn];
    const isBorrowedNow = last && last.action === 'Pinjam PDA';
    if (!isBorrowedNow) idleCounts[station] = (idleCounts[station] || 0) + 1;
  });
  return idleCounts;
}
