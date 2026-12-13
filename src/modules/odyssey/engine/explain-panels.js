// (dikonversi otomatis dari assets/js/report-agent/explain-panels.js — skrip global lama jadi ES module; logika tidak diubah)
import { S } from './state.js';
import { formatDateYYYYMMDDLocal } from './inbound-logic.js';
/**
 * assets/js/report-agent/explain-panels.js — Fitur "Explain Why?" & "Details"
 * Bagian 10/20 dari report-agent (dulu satu file main.js). Dimuat berurutan oleh report-agent.html;
 * urutan script penting. Cari fungsi lewat docs/CODE-MAP.md.
 *
 */

// ===== Fitur "Explain Why?" & "Details" (fitur baru) =====
// Tujuannya: user bisa AUDIT reasoning AI tanpa nge-prompt ulang. Caranya —
// begitu balasan agent kelar, kita gak nanya AI lagi, tapi nyisir ULANG teks
// balasan itu buat nyari entity (vendor/driver/trip) yang paling relevan
// disebut di situ, lalu hitung breakdown status-nya LANGSUNG dari currentTrips
// (data yang emang jadi sumber balasan AI tadi) — sama kayak filosofi
// computeConvoyGroups()/buildDailyBriefingText(): angka dihitung sekali di JS
// biar konsisten, bukan diserahin ke AI buat diitung ulang & bisa ngarang.
export function buildExplainData(replyText){
  const trips = (typeof S.currentTrips !== "undefined" && S.currentTrips) || [];
  if (!trips.length) return null;
  const lower = (replyText || "").toLowerCase();

  // Prioritas deteksi entity yang disebut di balasan: Vendor > Driver > No Trip.
  // Vendor didahuluin karena paling sering jadi subjek pertanyaan performa
  // ("Vendor mana yang paling sering telat?").
  let entityLabel = null, entityValue = null, matchTrips = null;

  const vendorNames = [...new Set(trips.map(t => t.vendorName).filter(v => v && v !== "-"))];
  const matchedVendor = vendorNames.find(v => lower.includes(v.toLowerCase()));
  if (matchedVendor){
    entityLabel = "Vendor"; entityValue = matchedVendor;
    matchTrips = trips.filter(t => t.vendorName === matchedVendor);
  }
  if (!matchTrips){
    const driverNames = [...new Set(trips.map(t => t.driver).filter(v => v && v !== "-"))];
    const matchedDriver = driverNames.find(v => lower.includes(v.toLowerCase()));
    if (matchedDriver){
      entityLabel = "Driver"; entityValue = matchedDriver;
      matchTrips = trips.filter(t => t.driver === matchedDriver);
    }
  }
  if (!matchTrips){
    const matchedTrip = trips.find(t => t.tripNum && t.tripNum !== "-" && lower.includes(t.tripNum.toLowerCase()));
    if (matchedTrip){
      entityLabel = "Trip"; entityValue = matchedTrip.tripNum;
      matchTrips = trips.filter(t => t.tripNum === matchedTrip.tripNum);
    }
  }

  // Scope waktu: dibaca dari kata kunci yang kesebut di balasan sendiri, biar
  // breakdown-nya konsisten sama periode yang lagi dibahas AI ("bulan ini",
  // "hari ini", "minggu ini"/"7 hari"). Default: semua data yang lagi kemuat.
  let scopeLabel = "yang tercatat";
  let scopeTrips = matchTrips || trips;
  const now = new Date();
  const todayStr = formatDateYYYYMMDDLocal(now);
  if (/bulan ini/.test(lower)){
    const ym = todayStr.slice(0,7);
    scopeTrips = scopeTrips.filter(t => t.tanggal && t.tanggal.slice(0,7) === ym);
    scopeLabel = "bulan ini";
  } else if (/hari ini/.test(lower)){
    scopeTrips = scopeTrips.filter(t => t.tanggal === todayStr);
    scopeLabel = "hari ini";
  } else if (/minggu ini|7 hari/.test(lower)){
    const weekAgo = new Date(todayStr + "T00:00:00");
    weekAgo.setDate(weekAgo.getDate() - 7);
    scopeTrips = scopeTrips.filter(t => t.tanggal && new Date(t.tanggal + "T00:00:00") >= weekAgo);
    scopeLabel = "7 hari terakhir";
  }

  if (!scopeTrips.length) return null;

  const counts = { "Late Arrival":0, "On Time":0, "Early Arrived":0, "In Transit":0 };
  scopeTrips.forEach(t => { if (counts[t.status] !== undefined) counts[t.status]++; });
  const finished = counts["Late Arrival"] + counts["On Time"] + counts["Early Arrived"];
  const lateRate = finished ? ((counts["Late Arrival"] / finished) * 100).toFixed(1) : "0.0";

  return {
    entityLabel: entityLabel || "Semua trip",
    entityValue: entityValue || "",
    scopeLabel, scopeTrips,
    total: scopeTrips.length,
    counts, lateRate
  };
}





