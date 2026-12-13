// (dikonversi otomatis dari assets/js/report-agent/inventory-actions.js — skrip global lama jadi ES module; logika tidak diubah)
import { rtdb, currentUser } from './rtdb.js';
import { S } from './state.js';
import { FB_INV_ROOT, INV_FACILITY } from './outbound-data.js';
import { INV_DEVISI_LABELS, invGetDevisiForEmail } from './inventory-data.js';
/**
 * assets/js/report-agent/inventory-actions.js — Aksi tulis Inventory (update stock, usage log, audit) + kartu konfirmasi di chat
 * Bagian 7/20 dari report-agent (dulu satu file main.js). Dimuat berurutan oleh report-agent.html;
 * urutan script penting. Cari fungsi lewat docs/CODE-MAP.md.
 *
 */

// ================= INVENTORY CONTROL - AKSI TULIS (Update Stock & Submit Usage Log) =================
// PENTING soal Firebase Rules: kita SENGAJA gak pernah overwrite whole node "stock/{id}" (itu butuh
// whitelist admin di rules). Update qty pakai .transaction() cuma di path "stock/{id}/qty" +
// .update() cuma di "updatedAt"/"updatedBy" — dua-duanya nested rule-nya cuma butuh auth != null &
// bukan email yang di-banned (securty-swat / mmpalangkarayadc), SAMA PERSIS pola proceedSubmitUsageLog()
// di inventory-control.html. Ini bikin fitur ini jalan buat SEMUA user yang emang udah punya akses ke
// modul Inventory Control, gak perlu whitelist tambahan.
export function invLogAudit(module, action, itemName, detail){
  const db = rtdb();
  const facilityRoot = FB_INV_ROOT + "/" + INV_FACILITY;
  const payload = {
    module: module, action: action, itemName: itemName, detail: detail || "",
    changedAt: Date.now(), changedBy: (currentUser() && currentUser().email) || "-"
  };
  return db.ref(facilityRoot + "/auditLog").push().set(payload).catch(function (e) { console.error("invLogAudit gagal:", e); });
}

// Update Stock: nambah/ngurangin qty asset yang UDAH ADA di Stock. delta boleh positif (restock) atau
// negatif (koreksi manual) — beda dari Usage Log yang otomatis ngurangin qty + nyatet history pemakaian.
export async function invUpdateStockQty(assetId, delta, assetNameFallback){
  // Pengaman WAJIB: jangan pernah percaya assetId dari AI mentah-mentah. Kalau ID ini gak beneran ada
  // di Stock saat ini, Firebase .transaction() bakal bikin NODE BARU kosong (cuma field qty doang) —
  // itu row sampah, bukan koreksi ke item yang dimaksud. Makanya divalidasi dulu di sini SEBELUM nulis.
  if (!S.currentInvStock[assetId]){
    throw new Error("Asset ID \"" + assetId + "\" gak ketemu di Stock saat ini — kemungkinan AI salah tangkep/nebak ID, dibatalkan biar gak bikin data sampah. Coba sebutin ulang nama barangnya lebih spesifik.");
  }
  const db = rtdb();
  const facilityRoot = FB_INV_ROOT + "/" + INV_FACILITY;
  const userEmail = (currentUser() && currentUser().email) || "-";
  const txResult = await db.ref(facilityRoot + "/stock/" + assetId + "/qty").transaction(function (curQty) {
    return (Number(curQty) || 0) + delta;
  });
  if (!txResult.committed) throw new Error("Transaction update qty gagal / dibatalkan Firebase.");
  await db.ref(facilityRoot + "/stock/" + assetId).update({ updatedAt: Date.now(), updatedBy: userEmail });
  const newQty = txResult.snapshot.val();
  const assetName = (S.currentInvStock[assetId] && S.currentInvStock[assetId].name) || assetNameFallback || assetId;
  await invLogAudit("Stock", "update", assetName, (delta >= 0 ? "+" : "") + delta + " -> qty jadi " + newQty + " (via Odyssey)");
  return newQty;
}

// Submit Usage Log: bikin entry log baru + otomatis ngurangin qty stock terkait (transaction), niru
// persis proceedSubmitUsageLog() di inventory-control.html — SATU per SATU berurutan biar aman kalau ada
// yang gagal di tengah jalan.
export async function invSubmitUsageLog(items, dateStr, devisi, stockSnapshot){
  const db = rtdb();
  const facilityRoot = FB_INV_ROOT + "/" + INV_FACILITY;
  const userEmail = (currentUser() && currentUser().email) || "-";
  const resolvedDevisi = devisi || invGetDevisiForEmail(userEmail);
  for (const item of items){
    const asset = stockSnapshot[item.assetId];
    if (!asset) throw new Error("Asset ID \"" + item.assetId + "\" gak ketemu di Stock (mungkin udah dihapus).");
    const logPayload = {
      assetId: item.assetId, assetName: asset.name || "-", unit: asset.unit || "-",
      qtyUsed: item.qty, workingDate: dateStr, devisi: resolvedDevisi,
      createdAt: Date.now(), createdBy: userEmail
    };
    const newKey = db.ref(facilityRoot + "/usageLogs").push().key;
    await db.ref(facilityRoot + "/usageLogs/" + newKey).set(logPayload);
    await db.ref(facilityRoot + "/stock/" + item.assetId + "/qty").transaction(function (curQty) {
      return (Number(curQty) || 0) - item.qty;
    });
    await db.ref(facilityRoot + "/stock/" + item.assetId).update({ updatedAt: Date.now(), updatedBy: userEmail });
  }
  const itemNames = items.map(function (it) { return (stockSnapshot[it.assetId].name || it.assetId) + " (" + it.qty + ")"; }).join(", ");
  await invLogAudit("Log Usage", "create", itemNames, "Tanggal: " + dateStr + ", Divisi: " + (INV_DEVISI_LABELS[resolvedDevisi] || resolvedDevisi) + " (via Odyssey)");
}

// Kartu konfirmasi di chat — Odyssey CUMA nyiapin rencana aksi (parsed.inventoryAction dari Gemini),
// TIDAK PERNAH nulis langsung ke Firebase. Baru beneran kesimpen kalau user klik "Konfirmasi & Simpan"
// di sini. Ini pengaman wajib karena AI bisa aja salah tangkep nama barang/qty dari kalimat user.


