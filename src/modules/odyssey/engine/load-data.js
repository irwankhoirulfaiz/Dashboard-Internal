// (dikonversi otomatis dari assets/js/report-agent/load-data.js — skrip global lama jadi ES module; logika tidak diubah)
import { setLoadStatus } from './ui.js';
import { S } from './state.js';
import { fetchLiveTrips, generateMockData } from './live-trips-fetch.js';
import { normalizeTrip } from './inbound-logic.js';
import { fetchRestAssetData } from './rest-time-data.js';
import { fetchOutboundData } from './outbound-data.js';
import { fetchPerformanceBaggerData } from './performance-bagger-data.js';
import { fetchInventoryControlData } from './inventory-data.js';
/**
 * assets/js/report-agent/load-data.js — loadData() + helper tampilan (waktu, badge, kartu lampiran)
 * Bagian 9/20 dari report-agent (dulu satu file main.js). Dimuat berurutan oleh report-agent.html;
 * urutan script penting. Cari fungsi lewat docs/CODE-MAP.md.
 *
 */

export async function loadData(){
  // Auto: kalau session login (auth-guard.js) udah kevalidasi, langsung sync live
  // dari Firebase. Kalau belum login / firebase belum siap, fallback ke data contoh.
  const isLive = S.firebaseReady;
  setLoadStatus("mode: " + (isLive?"live firebase":"mock data") + " — memuat...");
  try{
    const raw = isLive ? await fetchLiveTrips() : generateMockData();
    // Semua tanggal ditampung tanpa difilter — AI Agent yang nyortir sendiri
    // berdasarkan field "tanggal" tiap trip waktu ada pertanyaan soal tanggal tertentu.
    S.currentTrips = raw.map(normalizeTrip);
        setLoadStatus("mode: " + (isLive?"live firebase":"mock data"));
  }catch(e){
    console.error(e);
    setLoadStatus("gagal ambil data live: " + e.message);
  }

  // Data Rest Time & Asset Usage (prDcMonitoring) — cuma ada versi live, gak
  // ada mock, karena kalau lagi gak login/offline AI-nya emang WAJIB ngaku
  // terus terang gak ada data (bukan ngarang), sama kayak mode DW/Queue Report.
  if (isLive){
    try{
      const mon = await fetchRestAssetData();
      S.currentRestLogs = mon.logs;
      S.currentAssetLogs = mon.assetLogs;
      S.monMasterKaryawan = mon.master;
      S.monPdaStationMap = mon.stationMap;
    }catch(e){
      console.error("gagal ambil data Rest Time/Asset Usage:", e);
      S.currentRestLogs = []; S.currentAssetLogs = []; S.monMasterKaryawan = {}; S.monPdaStationMap = {};
    }
  } else {
    S.currentRestLogs = []; S.currentAssetLogs = []; S.monMasterKaryawan = {}; S.monPdaStationMap = {};
  }

  // Data modul OUTBOUND (Aging & Packer Backlog + Occupancy & Shift) — prDcOutboundMonitoring.
  // Sama kayak Rest Time/Asset Usage: cuma ada versi live, gak ada mock — kalau lagi gak login/offline
  // AI-nya WAJIB ngaku terus terang gak ada data, bukan ngarang.
  if (isLive){
    try{
      const ob = await fetchOutboundData();
      S.currentOutboundRaw = ob.rows;
      S.currentOutboundMeta = ob.meta;
    }catch(e){
      console.error("gagal ambil data Outbound (Aging/Occupancy/Shift):", e);
      S.currentOutboundRaw = []; S.currentOutboundMeta = null;
    }
  } else {
    S.currentOutboundRaw = []; S.currentOutboundMeta = null;
  }

  // Data modul PERFORMANCE BAGGER (produktivitas packer/bagger harian) — prDcPerformanceBagger.
  // Sama kayak Outbound/Rest Time/Asset Usage: cuma ada versi live, gak ada mock — kalau lagi gak
  // login/offline AI-nya WAJIB ngaku terus terang gak ada data, bukan ngarang.
  if (isLive){
    try{
      const pb = await fetchPerformanceBaggerData();
      S.currentPbDailyRecords = pb.dailyRecords;
      S.currentPbImportLogs = pb.importLogs;
    }catch(e){
      console.error("gagal ambil data Performance Bagger:", e);
      S.currentPbDailyRecords = {}; S.currentPbImportLogs = [];
    }
  } else {
    S.currentPbDailyRecords = {}; S.currentPbImportLogs = [];
  }

  // Data modul INVENTORY CONTROL (Stock, Log Activity Usage, Asset IT & NCA, Audit Log) —
  // inventoryControl/SOC. Sama kayak modul lain: cuma ada versi live, gak ada mock — kalau lagi gak
  // login/offline AI-nya WAJIB ngaku terus terang gak ada data, bukan ngarang.
  if (isLive){
    try{
      const inv = await fetchInventoryControlData();
      S.currentInvStock = inv.stock;
      S.currentInvUsageLogs = inv.usageLogs;
      S.currentInvAssetItNca = inv.assetItNca;
      S.currentInvAuditLog = inv.auditLog;
    }catch(e){
      console.error("gagal ambil data Inventory Control:", e);
      S.currentInvStock = {}; S.currentInvUsageLogs = {}; S.currentInvAssetItNca = {}; S.currentInvAuditLog = {};
    }
  } else {
    S.currentInvStock = {}; S.currentInvUsageLogs = {}; S.currentInvAssetItNca = {}; S.currentInvAuditLog = {};
  }
}

export function fmtTime(iso){
  const d = new Date(iso);
  if (isNaN(d)) return "-";
  return d.toTimeString().slice(0,5);
}

export function badgeClassFor(status){
  if (status === "Late Arrival") return "badge-late";
  if (status === "Early Arrived") return "badge-early";
  if (status === "In Transit") return "badge-transit";
  return "badge-ontime";
}



