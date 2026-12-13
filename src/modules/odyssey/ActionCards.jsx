import { useMemo, useState } from 'react';
import { S } from './engine/state.js';
import { currentUser } from './engine/rtdb.js';
import { scheduleSaveSession } from './engine/sessions.js';
import { playChatSound } from './engine/sound.js';
import { invSubmitUsageLog, invUpdateStockQty } from './engine/inventory-actions.js';
import { fetchInventoryControlData, invTodayStrLocal } from './engine/inventory-data.js';
import { fetchRestAssetData, monDeleteActivity, monUpdateLogTime } from './engine/rest-time-data.js';

// Kartu konfirmasi aksi tulis. Odyssey CUMA menyiapkan rencana aksi (dari AI); TIDAK ADA yang tersimpan ke Firebase
// sebelum user klik tombol konfirmasi di kartu ini. (Dulu renderInventoryActionConfirmCard / renderRestActionConfirmCard.)
function Card({ title, danger, lines, warn, okLabel, busyLabel, okDisabled, onConfirm, avatar }) {
  const [st, setSt] = useState({ phase: 'idle', suffix: '', error: '' }); // idle | busy | done | cancelled
  async function ok() {
    setSt((s) => ({ ...s, phase: 'busy', error: '' }));
    try {
      const suffix = await onConfirm();
      const fullTitle = title + suffix;
      setSt({ phase: 'done', suffix, error: '' });
      S.chatHistory.push({ role: 'assistant', content: '[' + fullTitle + ']' });
      scheduleSaveSession();
      playChatSound('received');
    } catch (e) {
      console.error(e);
      setSt({ phase: 'idle', suffix: '', error: (e && e.message) ? e.message : String(e) });
    }
  }
  const finished = st.phase === 'done' || st.phase === 'cancelled';
  const border = danger ? '1px solid #ef4444' : '1px solid #f5a623';
  const bg = danger ? 'rgba(239,68,68,0.10)' : 'rgba(245,166,35,0.10)';
  return (
    <div className="msg agent">
      <div className="msg-row">
        <div className="avatar avatar-agent"><img src={avatar} alt="Odyssey" /></div>
        <div className="bubble" style={{ border, background: bg }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>{title}{st.phase === 'done' ? st.suffix : st.phase === 'cancelled' ? ' — Dibatalkan' : ''}</div>
          <div style={{ fontSize: 14, marginBottom: 10, lineHeight: 1.7 }}>{lines.map((l, i) => <div key={i}>{l}</div>)}</div>
          {warn && !finished && <div style={{ color: '#ff6b6b', fontSize: 13, marginBottom: 10 }}>{warn}</div>}
          {!finished && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="quick-reply-chip" disabled={okDisabled || st.phase === 'busy'} onClick={ok}>{st.phase === 'busy' ? busyLabel : okLabel}</button>
              <button type="button" className="quick-reply-chip" disabled={st.phase === 'busy'} onClick={() => setSt({ phase: 'cancelled', suffix: '', error: '' })}>❌ Batal</button>
            </div>
          )}
          {st.error && <div style={{ color: '#ff6b6b', marginTop: 8, fontSize: 13 }}>Gagal: {st.error}</div>}
        </div>
      </div>
    </div>
  );
}

function buildInvLines(action, isUsage) {
  const lines = [];
  if (isUsage && action.date) lines.push('Tanggal: ' + action.date);
  let invalid = false;
  action.items.forEach((it) => {
    const known = S.currentInvStock[it.assetId];
    if (!known) invalid = true;
    const label = '• ' + (known ? known.name : (it.assetName || it.assetId)) + (known ? '' : ' ⚠️ (ID gak ketemu di Stock — kemungkinan salah tangkep AI)');
    lines.push(isUsage ? label + ' — qty terpakai: ' + it.qty
      : label + ' — ' + (it.delta >= 0 ? '+' : '') + it.delta + (it.expectedNewQty !== undefined && it.expectedNewQty !== null ? ' (qty jadi ±' + it.expectedNewQty + ')' : ''));
  });
  return { lines, invalid };
}

function buildRestLines(action, isDelete) {
  const known = S.monMasterKaryawan[action.opsId];
  let invalid = !known;
  const lines = ['• OpsID: ' + action.opsId + (known ? ' (' + known.name + ')' : ' ⚠️ (gak ketemu di Master Karyawan)'), '• Tanggal: ' + action.date];
  if (isDelete) {
    lines.push('• Modul: ' + (action.module === 'asset' ? 'Asset Usage (PDA)' : 'Rest Time'));
    lines.push('• ⚠️ Aksi ini HAPUS SEMUA aktivitas opsId ini di tanggal itu, gak bisa dibatalin lagi.');
    if (!S.authCanDelete) { invalid = true; lines.push('• 🚫 Kamu gak punya akses hapus data (cuma admin tertentu).'); }
  } else {
    lines.push('• Jenis Status: ' + action.breakType);
    lines.push('• Jam Baru: ' + action.newTime);
  }
  return { lines, invalid };
}

export function InventoryActionCard({ action, avatar }) {
  const isUsage = action.type === 'usage_log';
  // Isi kartu dihitung SEKALI saat muncul (data stok setelah konfirmasi tidak boleh mengubah apa yang user lihat waktu setuju)
  const { lines, invalid } = useMemo(() => buildInvLines(action, isUsage), []); // eslint-disable-line react-hooks/exhaustive-deps
  async function confirm() {
    if (!currentUser()) throw new Error('Belum login.');
    if (isUsage) await invSubmitUsageLog(action.items, action.date || invTodayStrLocal(), action.devisi, S.currentInvStock);
    else for (const it of action.items) await invUpdateStockQty(it.assetId, it.delta, it.assetName);
    try {
      const fresh = await fetchInventoryControlData();
      S.currentInvStock = fresh.stock; S.currentInvUsageLogs = fresh.usageLogs; S.currentInvAssetItNca = fresh.assetItNca; S.currentInvAuditLog = fresh.auditLog;
    } catch { /* gagal refresh tidak fatal, data sudah tersimpan */ }
    return ' — Tersimpan ✅';
  }
  return <Card avatar={avatar} title={isUsage ? '📋 Konfirmasi Submit Usage Log' : '📦 Konfirmasi Update Stock'} lines={lines}
    warn={invalid ? '⚠️ Ada item yang ID-nya gak valid — tombol Konfirmasi dimatiin biar gak kebentuk data sampah. Coba sebutin ulang nama barangnya.' : ''}
    okLabel="✅ Konfirmasi & Simpan" busyLabel="⏳ Menyimpan..." okDisabled={invalid} onConfirm={confirm} />;
}

export function RestActionCard({ action, avatar }) {
  const isDelete = action.type === 'delete_activity';
  const { lines, invalid } = useMemo(() => buildRestLines(action, isDelete), []); // eslint-disable-line react-hooks/exhaustive-deps
  async function confirm() {
    if (!currentUser()) throw new Error('Belum login.');
    let suffix;
    if (isDelete) suffix = ' — ' + (await monDeleteActivity(action.opsId, action.date, action.module)) + ' entry terhapus ✅';
    else { await monUpdateLogTime(action.opsId, action.breakType, action.date, action.newTime); suffix = ' — Tersimpan ✅'; }
    try {
      const fresh = await fetchRestAssetData();
      S.currentRestLogs = fresh.logs; S.currentAssetLogs = fresh.assetLogs; S.monMasterKaryawan = fresh.master; S.monPdaStationMap = fresh.stationMap;
    } catch { /* gagal refresh tidak fatal */ }
    return suffix;
  }
  return <Card avatar={avatar} danger={isDelete} title={isDelete ? '🗑️ Konfirmasi Delete Activity' : '🕒 Konfirmasi Edit Jam'} lines={lines}
    okLabel={isDelete ? '✅ Ya, Hapus' : '✅ Konfirmasi & Simpan'} busyLabel="⏳ Memproses..." okDisabled={invalid} onConfirm={confirm} />;
}
