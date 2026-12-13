// (dikonversi otomatis dari assets/js/report-agent/rest-time-data.js — skrip global lama jadi ES module; logika tidak diubah)
import { rtdb, currentUser } from './rtdb.js';
import { S } from './state.js';
import { MON_ASSET_PATH, MON_LOGS_PATH, MON_MASTER_PATH, MON_STATION_PATH, MON_WINDOW_DAYS } from './state-and-config.js';
import { formatDateYYYYMMDDLocal } from './inbound-logic.js';
/**
 * assets/js/report-agent/rest-time-data.js — Data Rest Time & Asset Usage: fetch, status live, edit/hapus log, kartu konfirmasi
 * Bagian 3/20 dari report-agent (dulu satu file main.js). Dimuat berurutan oleh report-agent.html;
 * urutan script penting. Cari fungsi lewat docs/CODE-MAP.md.
 *
 */

// ===== Firebase live fetch — Rest Time & Asset Usage (prDcMonitoring) =====
// Ambil 4 node sekaligus (logs, assetLogs, master, pdaStationMap) paralel.
// "logs" & "assetLogs" dibatasin MON_WINDOW_DAYS hari terakhir (sama kayak
// window yang ditampilin rest-time.html sendiri) biar dump JSON ke AI gak
// membengkak nyeret histori lama yang gak relevan buat pertanyaan real-time.
export function getMonWindowStartDate(){
  const d = new Date();
  d.setDate(d.getDate() - MON_WINDOW_DAYS);
  return formatDateYYYYMMDDLocal(d);
}
export function fetchRestAssetData(){
  return new Promise((resolve, reject) => {
    if (!currentUser()){
      reject(new Error("Belum login — buka file ini lewat app shell / login dulu"));
      return;
    }
    const db = rtdb();
    const startDate = getMonWindowStartDate();
    Promise.all([
      db.ref(MON_LOGS_PATH).orderByChild("workingDate").startAt(startDate).once("value"),
      db.ref(MON_ASSET_PATH).orderByChild("workingDate").startAt(startDate).once("value"),
      db.ref(MON_MASTER_PATH).once("value"),
      db.ref(MON_STATION_PATH).once("value")
    ]).then(([logsSnap, assetSnap, masterSnap, stationSnap]) => {
      const logsVal = logsSnap.val() || {};
      const assetVal = assetSnap.val() || {};
      resolve({
        // "_key" WAJIB disertain (dulu kebuang) — dipakai buat nyari-balik entry Firebase asli pas ada
        // aksi Edit Jam / Delete Activity dari Odyssey. AI TETAP gak pernah disuruh nebak "_key" ini
        // sendiri (beda dari kasus assetId Stock) — sistem yang nyari entry-nya lewat opsId+tanggal
        // pas eksekusi, _key ini cuma dipakai internal buat targetin update/remove-nya.
        logs: Object.keys(logsVal).map(k => Object.assign({ _key: k }, logsVal[k])),
        assetLogs: Object.keys(assetVal).map(k => Object.assign({ _key: k }, assetVal[k])),
        master: masterSnap.val() || {},
        stationMap: stationSnap.val() || {}
      });
    }).catch(reject);
  });
}

// ================= REST TIME & ASSET USAGE - HELPER & AKSI TULIS (dari Odyssey) =================
// parseDateTime niru PERSIS fungsi sama persis di rest-time.html (format "YYYY-MM-DD HH:mm:ss", lokal
// WIB, BUKAN ISO/UTC) — dipakai bareng buat hitung durasi statusLiveTerkini di bawah.
export function monParseDateTime(str){
  if (!str) return null;
  const t = String(str).split(/[- :]/);
  return new Date(t[0], t[1]-1, t[2], t[3]||0, t[4]||0, t[5]||0);
}

// Hitung 2 status live yang paling sering ditanya, DI SINI (JS) — bukan diserahin ke AI — niru persis
// checkRestOvertimeAlert() (>60 menit) & getActiveAssetLock()/last-action check (PDA belum kembali) di
// rest-time.html, biar jawabannya selalu konsisten sama yang ditampilin dashboard aslinya.
export function computeRestAssetLiveStatus(logs, assetLogs, master, stationMap){
  const now = new Date();

  // --- Operator yang lagi Break Out & udah >60 menit ---
  const byOpsRest = {};
  logs.forEach(function (l) { (byOpsRest[l.opsId] = byOpsRest[l.opsId] || []).push(l); });
  const operatorIstirahatLebih60Menit = [];
  Object.keys(byOpsRest).forEach(function (opsId) {
    const arr = byOpsRest[opsId].slice().sort(function (a, b) { return monParseDateTime(a.timestamp) - monParseDateTime(b.timestamp); });
    const last = arr[arr.length - 1];
    if (last && last.breakType === "Break Out"){
      const breakOutTime = monParseDateTime(last.timestamp);
      const durasiMenit = Math.floor((now - breakOutTime) / 60000);
      if (durasiMenit > 60){
        const u = master[opsId] || {};
        operatorIstirahatLebih60Menit.push({
          opsId: opsId, nama: u.name || "(tanpa nama)", dept: u.dept || "-", agency: u.agency || "-",
          jamBreakOut: last.timestamp, durasiMenit: durasiMenit
        });
      }
    }
  });
  operatorIstirahatLebih60Menit.sort(function (a, b) { return b.durasiMenit - a.durasiMenit; });

  // --- PDA yang aksi terakhirnya "Pinjam PDA" (belum "Kembali PDA") ---
  const byAssetSn = {};
  assetLogs.forEach(function (l) { (byAssetSn[l.serialNumber] = byAssetSn[l.serialNumber] || []).push(l); });
  const belumKembaliFlat = [];
  Object.keys(byAssetSn).forEach(function (sn) {
    const arr = byAssetSn[sn].slice().sort(function (a, b) { return monParseDateTime(a.timestamp) - monParseDateTime(b.timestamp); });
    const last = arr[arr.length - 1];
    if (last && last.action === "Pinjam PDA"){
      const u = master[last.opsId] || {};
      const pinjamTime = monParseDateTime(last.timestamp);
      belumKembaliFlat.push({
        station: stationMap[sn] || "(station tidak diketahui)", serialNumber: sn, last5Sn: last.last5Sn || sn.slice(-5),
        opsId: last.opsId, namaPeminjam: u.name || "(tanpa nama)", jamPinjam: last.timestamp,
        durasiJam: Number(((now - pinjamTime) / 3600000).toFixed(1))
      });
    }
  });
  const pdaBelumKembaliPerStation = {};
  belumKembaliFlat.forEach(function (it) { (pdaBelumKembaliPerStation[it.station] = pdaBelumKembaliPerStation[it.station] || []).push(it); });

  return {
    catatan: "operatorIstirahatLebih60Menit & pdaBelumKembaliPerStation UDAH final dihitung sistem persis kayak alert dashboard, JANGAN dihitung ulang.",
    operatorIstirahatLebih60Menit: operatorIstirahatLebih60Menit,
    pdaBelumKembaliPerStation: pdaBelumKembaliPerStation
  };
}

// Edit Jam by OpsID — niru persis makeTimeEditable() di rest-time.html: kalau entry breakType itu udah
// ada di tanggal itu, UPDATE timestamp-nya; kalau belum pernah ada sama sekali, BIKIN BARU (cycleNum
// default 1, sama kayak perilaku "Input Manual" di dashboard aslinya).
export async function monUpdateLogTime(opsId, breakType, dateStr, newTime){
  const db = rtdb();
  const targetLog = S.currentRestLogs.find(function (l) { return l.opsId === opsId && l.workingDate === dateStr && l.breakType === breakType; });
  const newTimestamp = dateStr + " " + newTime + ":00";
  if (targetLog){
    await db.ref(MON_LOGS_PATH + "/" + targetLog._key).update({ timestamp: newTimestamp });
  } else {
    const newKey = db.ref(MON_LOGS_PATH).push().key;
    await db.ref(MON_LOGS_PATH + "/" + newKey).set({ opsId: opsId, breakType: breakType, timestamp: newTimestamp, workingDate: dateStr, cycleNum: 1 });
  }
}

// Delete Activity — niru persis removeOpsIdLog() di rest-time.html: hapus SEMUA log opsId itu di
// tanggal itu, buat modul "rest" (Rest Time) ATAU "asset" (Asset Usage PDA). WAJIB dicek
// S.authCanDelete DULU (Firebase Rules-nya emang butuh whitelist admin buat delete — beda dari
// create/update yang kebuka buat semua user authenticated).
export async function monDeleteActivity(opsId, dateStr, module){
  if (!S.authCanDelete){
    throw new Error("Kamu gak punya akses buat hapus data di modul ini (cuma admin tertentu yang bisa). Hubungi admin kalau ini kesalahan.");
  }
  const db = rtdb();
  const path = module === "asset" ? MON_ASSET_PATH : MON_LOGS_PATH;
  const source = module === "asset" ? S.currentAssetLogs : S.currentRestLogs;
  const matched = source.filter(function (l) { return l.opsId === opsId && l.workingDate === dateStr; });
  if (!matched.length) throw new Error("Gak ada aktivitas " + opsId + " tanggal " + dateStr + " di modul ini — mungkin udah kehapus / salah tanggal.");
  const updates = {};
  matched.forEach(function (l) { updates[path + "/" + l._key] = null; });
  await db.ref().update(updates);
  return matched.length;
}

// Kartu konfirmasi Rest Time & Asset Usage — pola SAMA PERSIS kayak renderInventoryActionConfirmCard:
// TIDAK ADA yang kesimpen sebelum user klik "Konfirmasi & Simpan".



