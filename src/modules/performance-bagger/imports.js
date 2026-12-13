// Import Excel Performance Bagger (PDVT harian, raw mingguan/bulanan, per jam, roster).
// Logika baca file & aturan penulisan ke Firebase dipindah apa adanya dari import-daily-and-hourly.js,
// reset-and-raw-import.js dan import-roster.js. Dialog konfirmasi tetap pakai confirm() bawaan browser.
// ctx = { showToast, email, setFileName(str), onHourlyDone() }
import { pbStaffMap } from './roster.js';
import { FB_PB_ROOT, getVal, multiUpdate, writeImportLog } from './db.js';

function getPbFieldValue(row, possibleKeys) {
  const rowKeys = Object.keys(row);
  for (let i = 0; i < possibleKeys.length; i++) {
    const foundKey = rowKeys.find(function (k) { return k.trim().toLowerCase() === possibleKeys[i].toLowerCase(); });
    if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null) return row[foundKey];
  }
  return null;
}

const detectPbDateColumns = (sampleRow) => (sampleRow ? Object.keys(sampleRow).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(String(k).trim())) : []);
const detectPbHourColumns = (sampleRow) => (sampleRow ? Object.keys(sampleRow).filter((k) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(k).trim())) : []);

function parsePbOpsIdName(userEmail) {
  const s = String(userEmail || '').trim();
  const m = s.match(/^\[(.*?)\]\s*(.*)$/);
  if (!m) return null;
  const opsId = m[1].trim();
  if (!opsId) return null;
  return { opsId: opsId, name: m[2].trim() };
}

async function readWorkbook(file) {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  return { XLSX, workbook: XLSX.read(new Uint8Array(buf), { type: 'array', raw: true }) };
}

const dbError = (ctx, prefix, err) => ctx.showToast(prefix + err.message, 'err');

// ===== PDVT (harian / raw mingguan / per jam — dideteksi dari nama kolom) =====
export async function importPdvtFile(file, pickedDate, ctx) {
  try {
    const { XLSX, workbook } = await readWorkbook(file);
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]);
    if (!rows || !rows.length) { ctx.showToast('File kosong atau format gak kebaca bro.', 'err'); return; }
    const hourCols = detectPbHourColumns(rows[0]);
    const dateCols = detectPbDateColumns(rows[0]);
    if (hourCols.length) processHourly(rows, hourCols, file.name, ctx);
    else if (dateCols.length) processRaw(rows, dateCols, file.name, ctx);
    else {
      if (!pickedDate) { ctx.showToast('Pilih tanggal dulu bro sebelum import.', 'info'); return; }
      processDaily(rows, pickedDate, file.name, ctx);
    }
  } catch (err) {
    ctx.showToast('❌ Gagal baca file PDVT: ' + err.message, 'err');
  }
}

// ----- per jam -----
function processHourly(rows, hourCols, fileName, ctx) {
  const cols = hourCols.map(function (k) { const s = String(k).trim(); return { key: k, date: s.slice(0, 10), hh: s.slice(11, 13) }; });
  const byDate = {}, coverage = {}, names = {};
  cols.forEach(function (c) {
    byDate[c.date] = byDate[c.date] || {};
    coverage[c.date] = coverage[c.date] || {};
    coverage[c.date]['h' + c.hh] = true;
  });

  let matchedOps = 0, skippedRows = 0;
  rows.forEach(function (row) {
    const parsed = parsePbOpsIdName(getPbFieldValue(row, ['User Email']));
    if (!parsed) { skippedRows++; return; }
    matchedOps++;
    names[parsed.opsId] = (pbStaffMap[parsed.opsId] && pbStaffMap[parsed.opsId].name) || parsed.name || parsed.opsId;
    cols.forEach(function (c) {
      const v = parseInt(String(row[c.key]).replace(/[^\d]/g, ''), 10);
      if (isNaN(v) || v <= 0) return;
      byDate[c.date][parsed.opsId] = byDate[c.date][parsed.opsId] || {};
      byDate[c.date][parsed.opsId]['h' + c.hh] = v;
    });
  });

  if (!matchedOps) { ctx.showToast('Gak ada baris dengan format [OpsID]Nama di kolom "User Email" bro.', 'err'); return; }

  const dates = Object.keys(byDate).sort();
  let msg = 'Terdeteksi export PER JAM: ' + cols.length + ' kolom jam (' + dates.join(', ') + ') untuk ' + matchedOps + ' operator.';
  if (skippedRows > 0) msg += '\n\n⚠️ ' + skippedRows + ' baris tanpa format [OpsID]Nama di-skip (misal yang cuma email).';
  msg += '\n\nJam yang sama yang sudah pernah diimport akan dipertahankan di nilai tertinggi (jam berjalan bisa masih kecil di export lama).\n\nTotal harian operator juga otomatis diisi dari jumlah semua jam yang sudah diimport (data harian hasil import PDVT harian/mingguan tidak akan ditimpa).\n\nLanjut import?';
  if (!window.confirm(msg)) return;
  pushHourly(byDate, coverage, dates, fileName, matchedOps, names, ctx);
}

async function pushHourly(byDate, coverage, dates, fileName, opsCount, names, ctx) {
  const importedAtStr = new Date().toISOString();
  const importedByStr = ctx.email || 'unknown';
  let dailyWritten = 0, dailySkipped = 0;
  try {
    const snaps = await Promise.all(dates.map((d) => Promise.all([getVal('hourlyRecords/' + d), getVal('dailyRecords/' + d)])));
    const updates = {};
    dates.forEach(function (d, i) {
      const existing = snaps[i][0] || {};
      const existingDaily = snaps[i][1] || {};
      Object.keys(byDate[d]).forEach(function (opsId) {
        const hoursOld = existing[opsId] || {};
        const hoursNew = byDate[d][opsId];
        const hourKeys = Object.keys(hoursOld).concat(Object.keys(hoursNew)).filter(function (k, idx, arr) { return arr.indexOf(k) === idx; });
        let sum = 0;
        hourKeys.forEach(function (hk) {
          const merged = Math.max(hoursOld[hk] || 0, hoursNew[hk] || 0);
          updates[FB_PB_ROOT + '/hourlyRecords/' + d + '/' + opsId + '/' + hk] = merged;
          sum += merged;
        });

        // Total harian otomatis = jumlah semua jam yang udah diimport.
        // Kalau tanggal itu udah ada data dari import PDVT harian/mingguan (packed > 0, bukan dari per jam), JANGAN ditimpa.
        const dRec = existingDaily[opsId];
        const fromPdvt = dRec && (dRec.packed || 0) > 0 && dRec.source !== 'hourly';
        if (fromPdvt) { dailySkipped++; return; }
        const staff = pbStaffMap[opsId];
        const base = FB_PB_ROOT + '/dailyRecords/' + d + '/' + opsId;
        updates[base + '/name'] = staff ? staff.name : (names[opsId] || (dRec && dRec.name) || opsId);
        updates[base + '/agency'] = staff ? staff.agency : ((dRec && dRec.agency) || '-');
        updates[base + '/packed'] = sum;
        updates[base + '/source'] = 'hourly';
        updates[base + '/importedAt'] = importedAtStr;
        updates[base + '/importedBy'] = importedByStr;
        dailyWritten++;
      });
      Object.keys(coverage[d]).forEach(function (hk) { updates[FB_PB_ROOT + '/hourlyCoverage/' + d + '/' + hk] = true; });
    });
    await multiUpdate(updates);
    await writeImportLog({ fileName, type: 'hourly', tanggal: dates.join(', '), rowCount: opsCount, importedAt: importedAtStr, importedBy: importedByStr });
    ctx.setFileName(fileName + ' → data per jam ' + dates.join(', '));
    let msg = '✅ Data per jam masuk bro. Total harian terisi untuk ' + dailyWritten + ' operator.';
    if (dailySkipped > 0) msg += '\n' + dailySkipped + ' operator di-skip karena total harian dari import PDVT sudah ada.';
    ctx.showToast(msg, 'ok');
    if (ctx.onHourlyDone) ctx.onHourlyDone();
  } catch (err) {
    dbError(ctx, '❌ Gagal import per jam: ', err);
  }
}

// ----- raw mingguan/bulanan (kolom tanggal YYYY-MM-DD) -----
function processRaw(rows, dateCols, fileName, ctx) {
  const sortedDates = dateCols.slice().sort();
  const byDate = {};
  sortedDates.forEach(function (d) { byDate[d] = {}; });
  let matchedOps = 0, duplicatesFound = 0;

  rows.forEach(function (row) {
    const parsed = parsePbOpsIdName(getPbFieldValue(row, ['User Email']));
    if (!parsed) return;
    matchedOps++;
    const staff = pbStaffMap[parsed.opsId];
    sortedDates.forEach(function (d) {
      const packed = parseInt(String(row[d]).replace(/[^\d-]/g, ''), 10);
      if (isNaN(packed)) return;
      if (byDate[d][parsed.opsId]) duplicatesFound++;
      byDate[d][parsed.opsId] = { name: staff ? staff.name : (parsed.name || parsed.opsId), agency: staff ? staff.agency : '-', packed: packed };
    });
  });

  if (!matchedOps) { ctx.showToast('Gak ada baris dengan format [OpsID]Nama di kolom "User Email" bro.', 'err'); return; }

  const rangeLabel = sortedDates[0] + ' s/d ' + sortedDates[sortedDates.length - 1];
  let confirmMsg = `Terdeteksi raw export mingguan: ${sortedDates.length} tanggal (${rangeLabel}) untuk ${matchedOps} operator.`;
  if (duplicatesFound > 0) confirmMsg += `\n\n⚠️ PERINGATAN DEDUPLIKASI: Ditemukan ${duplicatesFound} data ganda (OpsID ganda pada tanggal yang sama). Sistem akan menimpa data lama dengan yang paling baru.`;
  confirmMsg += '\n\nLanjut import semua sekaligus?';
  if (!window.confirm(confirmMsg)) return;
  pushRaw(byDate, sortedDates, fileName, matchedOps, ctx);
}

async function pushRaw(byDate, sortedDates, fileName, opsCount, ctx) {
  const importedAtStr = new Date().toISOString();
  const importedByStr = ctx.email || 'unknown';
  const updates = {};
  sortedDates.forEach(function (dateStr) {
    Object.keys(byDate[dateStr]).forEach(function (opsId) {
      const p = FB_PB_ROOT + '/dailyRecords/' + dateStr + '/' + opsId;
      updates[p + '/name'] = byDate[dateStr][opsId].name;
      updates[p + '/agency'] = byDate[dateStr][opsId].agency;
      updates[p + '/packed'] = byDate[dateStr][opsId].packed;
      updates[p + '/importedAt'] = importedAtStr;
      updates[p + '/importedBy'] = importedByStr;
      updates[p + '/source'] = null;
    });
  });
  try {
    await multiUpdate(updates);
    await writeImportLog({
      fileName, type: 'raw',
      tanggal: sortedDates[0] + ' s/d ' + sortedDates[sortedDates.length - 1] + ' (' + sortedDates.length + ' hari)',
      rowCount: opsCount, importedAt: importedAtStr, importedBy: importedByStr,
    });
    ctx.setFileName(fileName + ' → ' + sortedDates.length + ' hari');
  } catch (err) {
    dbError(ctx, '❌ Gagal import ke database online: ', err);
  }
}

// ----- PDVT harian (satu tanggal dipilih manual) -----
function processDaily(rows, dateStr, fileName, ctx) {
  if (!rows || !rows.length) { ctx.showToast('File kosong atau format gak kebaca bro.', 'err'); return; }
  const records = {};
  let duplicatesFound = 0;

  rows.forEach(function (row) {
    const opsId = String(getPbFieldValue(row, ['OpsID', 'Ops Id', 'Ops ID', 'ID Ops']) || '').trim();
    if (!opsId) return;
    const name = String(getPbFieldValue(row, ['Staff Name', 'Nama', 'Name']) || '').trim();
    const agency = String(getPbFieldValue(row, ['Agency', 'Agensi']) || '').trim();
    const packedRaw = getPbFieldValue(row, ['Total Packed', 'Packed', 'Jumlah Packed', 'Qty Packed']);
    const packed = parseInt(String(packedRaw).replace(/[^\d-]/g, ''), 10);
    if (isNaN(packed)) return;
    if (records[opsId]) duplicatesFound++;
    records[opsId] = { name: name || (pbStaffMap[opsId] ? pbStaffMap[opsId].name : opsId), agency: agency || (pbStaffMap[opsId] ? pbStaffMap[opsId].agency : '-'), packed: packed };
  });
  const keys = Object.keys(records);
  if (!keys.length) { ctx.showToast('Gak ada baris valid ketemu bro.', 'err'); return; }

  let confirmMsg = `Import ${keys.length} data operator untuk tanggal ${dateStr}?`;
  if (duplicatesFound > 0) confirmMsg += `\n\n⚠️ DEDUP GUARD: Ada ${duplicatesFound} OpsID ganda dalam file. Data duplikat akan dibersihkan otomatis.`;
  if (!window.confirm(confirmMsg)) return;
  pushDaily(records, dateStr, fileName, keys.length, ctx);
}

async function pushDaily(records, dateStr, fileName, rowCount, ctx) {
  const importedAtStr = new Date().toISOString();
  const importedByStr = ctx.email || 'unknown';
  const updates = {};
  Object.keys(records).forEach(function (opsId) {
    const p = FB_PB_ROOT + '/dailyRecords/' + dateStr + '/' + opsId;
    updates[p + '/name'] = records[opsId].name;
    updates[p + '/agency'] = records[opsId].agency;
    updates[p + '/packed'] = records[opsId].packed;
    updates[p + '/importedAt'] = importedAtStr;
    updates[p + '/importedBy'] = importedByStr;
    updates[p + '/source'] = null;
  });
  try {
    await multiUpdate(updates);
    await writeImportLog({ fileName, type: 'pdvt', tanggal: dateStr, rowCount, importedAt: importedAtStr, importedBy: importedByStr });
    ctx.setFileName(fileName + ' → ' + dateStr);
  } catch (err) {
    dbError(ctx, '❌ Gagal import ke database online: ', err);
  }
}

// ===== Roster (Auto-Fill status libur/cuti/sakit) =====
export async function importRosterFile(file, monthlyRecords, ctx) {
  let rows;
  try {
    const { XLSX, workbook } = await readWorkbook(file);
    rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });
    if (!rows || !rows.length) { ctx.showToast('File kosong bro.', 'err'); return; }
  } catch (err) {
    ctx.showToast('❌ Gagal baca file roster: ' + err.message, 'err');
    return;
  }
  processRoster(rows, file.name, monthlyRecords, ctx);
}

async function processRoster(rows, fileName, monthlyRecords, ctx) {
  let headerRowIdx = -1, opsIdColIdx = -1;
  const dateCols = [];

  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const row = rows[i];
    if (!row) continue;
    for (let j = 0; j < row.length; j++) {
      const val = String(row[j] || '').trim();
      if (val.toLowerCase() === 'ops id') opsIdColIdx = j;
      if (/^\d{4}-\d{2}-\d{2}$/.test(val)) dateCols.push({ colIdx: j, dateStr: val });
    }
    if (opsIdColIdx !== -1 && dateCols.length > 0) { headerRowIdx = i; break; }
  }

  if (headerRowIdx === -1) { ctx.showToast('Gak ketemu baris header Ops ID & Tanggal (YYYY-MM-DD) bro di file Roster.', 'err'); return; }

  const updates = {};
  let updatedCount = 0;

  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || !row[opsIdColIdx]) continue;
    const opsId = String(row[opsIdColIdx]).trim();
    const staff = pbStaffMap[opsId];
    if (!staff) continue;

    dateCols.forEach(function (dc) {
      const rosterVal = String(row[dc.colIdx] || '').trim();
      if (!rosterVal) return;

      let mappedStatus = null;
      const v = rosterVal.toLowerCase();
      if (v === 'rd' || v === 'rest day') mappedStatus = 'Rest Day';
      else if (v.includes('leave') || v.includes('cuti')) mappedStatus = 'Cuti';
      else if (v === 'nr' || v.includes('not rostered')) mappedStatus = 'Off Duty';
      else if (v.includes('sick') || v.includes('sakit') || v.includes('mc')) mappedStatus = 'Sakit';
      else if (v.includes('izin')) mappedStatus = 'Izin';
      if (!mappedStatus) return;

      const currentDayData = monthlyRecords[dc.dateStr] || {};
      const existingRecord = currentDayData[opsId];
      const packedVol = existingRecord ? (existingRecord.packed || 0) : 0;

      if (packedVol === 0) {
        const p = FB_PB_ROOT + '/dailyRecords/' + dc.dateStr + '/' + opsId;
        updates[p + '/statusInfo'] = mappedStatus;
        if (!existingRecord) {
          updates[p + '/packed'] = 0;
          updates[p + '/name'] = staff.name;
          updates[p + '/agency'] = staff.agency;
        }
        updatedCount++;
      }
    });
  }

  if (updatedCount === 0) { ctx.showToast('Gak ada data roster yang perlu di-update bro (mungkin operator udah masuk PDVT / packed > 0 semua).', 'err'); return; }
  if (!window.confirm(`Ketemu ${updatedCount} jadwal libur/cuti/sakit untuk Auto-Fill ke DB.\n\nLanjut update Status ke database?`)) return;

  try {
    await multiUpdate(updates);
    await writeImportLog({ fileName, type: 'roster', tanggal: 'Auto-Fill Roster', rowCount: updatedCount, importedAt: new Date().toISOString(), importedBy: ctx.email || 'unknown' });
    ctx.setFileName('Roster Auto-Fill sukses!');
    ctx.showToast('Berhasil Auto-Fill Status Roster bro!', 'ok');
  } catch (err) {
    dbError(ctx, '❌ Gagal update roster ke database online: ', err);
  }
}
