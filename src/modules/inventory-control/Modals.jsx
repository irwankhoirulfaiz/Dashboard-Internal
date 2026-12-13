import { useState } from 'react';
import ComboBox from './ComboBox.jsx';
import { calcSuggestedMinStock, findMasterByName, formatDateTimeShort, masterSortedNames, stockOptions } from './logic.js';

// Enter = Simpan (kecuali di textarea/select/tombol) — dulu handler keydown global di dialogs-and-shortcuts.js
const enterToSave = (save) => (e) => {
  if (e.key !== 'Enter' || e.defaultPrevented) return;
  const tag = e.target.tagName;
  if (tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'SELECT') return;
  e.preventDefault();
  save();
};

// Modal tidak menutup saat klik di luar kotak (sama seperti versi lama): tutup lewat Batal / Esc.
function Backdrop({ id, children }) {
  return <div className="modal-backdrop open" id={id}>{children}</div>;
}

// ===== Tambah / Edit Asset (Stock) =====
export function AssetModal({ t, id, data, stock, master, onClose, onSave }) {
  const isEdit = !!(id && data);
  const [name, setName] = useState(isEdit ? (data.name || '') : '');
  const [category, setCategory] = useState(isEdit ? (data.category || '') : '');
  const [unit, setUnit] = useState(isEdit ? (data.unit || '') : 'pcs');
  const [qty, setQty] = useState(isEdit && data.qty != null ? String(data.qty) : '');
  const [minStock, setMinStock] = useState(isEdit && data.minStock != null ? String(data.minStock) : '');
  const [note, setNote] = useState(isEdit ? (data.note || '') : '');
  const [msg, setMsg] = useState('');
  // Kalau minStock yang tersimpan BEDA dari hasil 35% Qty, anggap sudah pernah di-override manual -> jangan auto-timpa
  const [touched, setTouched] = useState(isEdit && data.qty != null && data.minStock != null && Number(data.minStock) !== calcSuggestedMinStock(Number(data.qty)));

  const names = masterSortedNames(master);
  const options = [{ value: '', label: t('inv.master.pickName') }].concat(names.map((n) => ({ value: n, label: n })));
  if (isEdit && data.name && !findMasterByName(master, data.name)) options.push({ value: data.name, label: t('inv.master.legacyOpt', { name: data.name }) });

  function pickName(v) {
    setName(v);
    if (isEdit) return;
    const m = findMasterByName(master, v); // kategori & unit ikut terisi dari Master (cuma buat asset baru)
    if (!m) return;
    if (m.category) setCategory(m.category);
    if (m.unit) setUnit(m.unit);
  }
  const qtyNum = Number(qty);
  const hint = !qtyNum || isNaN(qtyNum) || qtyNum <= 0 ? t('inv.hint.minStock') : t('inv.hint.minStockSuggested', { suggested: calcSuggestedMinStock(qtyNum), qty: qtyNum });

  async function save() {
    const res = await onSave(id, { name, category, unit, qty, minStock, note });
    if (res && res.error) setMsg(res.error);
  }

  return (
    <Backdrop id="assetModalBackdrop">
      <div className="modal-box" onKeyDown={enterToSave(save)}>
        <h3 id="assetModalTitle">{isEdit ? '✏️ Edit Asset' : '➕ Tambah Asset Baru'}</h3>
        <div className="form-item"><label>{t('inv.th.assetName')}</label>
          <ComboBox options={options} value={name} onChange={pickName} placeholder={t('inv.combo.placeholder')} noResult={t('inv.combo.noResult')} /></div>
        <div className="form-item"><label>{t('inv.label.categoryOptional')}</label><input type="text" id="assetCategoryInput" placeholder={t('inv.placeholder.categoryExample')} value={category} onChange={(e) => setCategory(e.target.value)} /></div>
        <div className="form-item"><label>{t('inv.th.unit')}</label><input type="text" id="assetUnitInput" placeholder={t('inv.placeholder.unitExample')} value={unit} onChange={(e) => setUnit(e.target.value)} /></div>
        <div className="form-item"><label>{t('inv.label.currentQty')}</label>
          <input type="number" id="assetQtyInput" min="0" step="1" placeholder="0" value={qty}
            onChange={(e) => { setQty(e.target.value); if (!touched) setMinStock(String(calcSuggestedMinStock(Number(e.target.value)))); }} /></div>
        <div className="form-item"><label>{t('inv.label.minStockAlert')}</label>
          <input type="number" id="assetMinStockInput" min="0" step="1" placeholder="0" value={minStock} onChange={(e) => { setMinStock(e.target.value); setTouched(true); }} />
          <small id="minStockHint">{hint}</small></div>
        <div className="form-item"><label>{t('inv.label.noteOptional')}</label><input type="text" id="assetNoteInput" placeholder={t('inv.placeholder.noteExtra')} value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <div className={'form-msg' + (msg ? ' err' : '')} id="assetModalMsg">{msg}</div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('inv.action.cancel')}</button>
          <button type="button" className="btn-primary" onClick={save}>{t('inv.action.save')}</button>
        </div>
      </div>
    </Backdrop>
  );
}

// ===== Tambah / Edit Nama Asset (Master) =====
export function MasterModal({ t, id, data, onClose, onSave }) {
  const isEdit = !!(id && data);
  const [name, setName] = useState(isEdit ? (data.name || '') : '');
  const [category, setCategory] = useState(isEdit ? (data.category || '') : '');
  const [unit, setUnit] = useState(isEdit ? (data.unit || '') : '');
  const [msg, setMsg] = useState('');
  async function save() {
    const res = await onSave(id, { name, category, unit });
    if (res && res.error) setMsg(res.error);
  }
  return (
    <Backdrop id="assetMasterModalBackdrop">
      <div className="modal-box" onKeyDown={enterToSave(save)}>
        <h3 id="assetMasterModalTitle">{isEdit ? '✏️ ' + t('inv.master.modalEdit') : '🏷️ ' + t('inv.master.modalAdd')}</h3>
        <div className="form-item"><label>{t('inv.th.assetName')}</label><input type="text" id="assetMasterNameInput" autoFocus placeholder="Contoh: Lakban Coklat" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="form-item"><label>{t('inv.label.categoryOptional')}</label><input type="text" id="assetMasterCategoryInput" placeholder="Contoh: Consumable" value={category} onChange={(e) => setCategory(e.target.value)} /></div>
        <div className="form-item"><label>{t('inv.th.unit')}</label><input type="text" id="assetMasterUnitInput" placeholder="Contoh: pcs, roll, pack" value={unit} onChange={(e) => setUnit(e.target.value)} /></div>
        <div className={'form-msg' + (msg ? ' err' : '')} id="assetMasterModalMsg">{msg}</div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('inv.action.cancel')}</button>
          <button type="button" className="btn-primary" onClick={save}>{t('inv.action.save')}</button>
        </div>
      </div>
    </Backdrop>
  );
}

// ===== Edit Log Penggunaan =====
export function EditLogModal({ t, id, log, stock, onClose, onSave }) {
  const [assetId, setAssetId] = useState(log.assetId || '');
  const [qty, setQty] = useState(log.qtyUsed != null ? String(log.qtyUsed) : '');
  const [dateStr, setDateStr] = useState(log.workingDate || new Date().toLocaleDateString('en-CA'));
  const [devisi, setDevisi] = useState(log.devisi || 'SOC');
  const [msg, setMsg] = useState('');
  async function save() {
    const res = await onSave(id, { assetId, qty, dateStr, devisi });
    if (res && res.error) setMsg(res.error);
  }
  return (
    <Backdrop id="logModalBackdrop">
      <div className="modal-box" onKeyDown={enterToSave(save)}>
        <h3>✏️ <span>{t('inv.modal.editLogTitle')}</span></h3>
        <div className="form-item"><label>{t('inv.th.asset')}</label>
          <ComboBox options={stockOptions(stock)} value={assetId} onChange={setAssetId} placeholder={t('inv.combo.placeholder')} noResult={t('inv.combo.noResult')} /></div>
        <div className="form-item"><label>{t('inv.label.qtyUsed')}</label><input type="number" id="logModalQtyInput" min="1" step="1" placeholder="0" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
        <div className="form-item"><label>{t('inv.usage.dateLabel')}</label><input type="date" id="logModalDateInput" value={dateStr} onChange={(e) => setDateStr(e.target.value)} /></div>
        <div className="form-item" id="logModalDevisiItem"><label>{t('inv.usage.devisiLabel')}</label>
          <select id="logModalDevisiInput" value={devisi} onChange={(e) => setDevisi(e.target.value)}>
            <option value="SOC">{t('inv.dash.socLabel')}</option><option value="EHA">{t('inv.dash.ehaLabel')}</option>
          </select></div>
        <div className={'form-msg' + (msg ? ' err' : '')} id="logModalMsg">{msg}</div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('inv.action.cancel')}</button>
          <button type="button" className="btn-primary" onClick={save}>{t('inv.action.save')}</button>
        </div>
      </div>
    </Backdrop>
  );
}

// ===== Riwayat pemakaian per item =====
export function ItemHistoryModal({ t, asset, hist, onClose, getDevisiLabel }) {
  const { logs, topBorrower, topCount } = hist;
  return (
    <Backdrop id="itemHistoryModalBackdrop">
      <div className="modal-box" style={{ maxWidth: 560 }}>
        <h3 id="itemHistoryModalTitle">{'🕘 ' + t('inv.modal.historyUsageTitleWithName', { name: asset.name })}</h3>
        <div id="itemHistoryInfoBox" style={{ fontSize: 11.5, color: '#525252', marginBottom: 10, lineHeight: 1.6 }}>
          {asset.createdAt
            ? <span dangerouslySetInnerHTML={{ __html: t('inv.msg.addedByOn', { date: formatDateTimeShort(new Date(asset.createdAt)), by: escapeHtml(asset.createdBy || '-') }) }} />
            : <i>{t('inv.msg.addedLegacyData')}</i>}
          <br />
          {topBorrower
            ? <span dangerouslySetInnerHTML={{ __html: t('inv.msg.topBorrower', { who: escapeHtml(topBorrower), count: topCount, total: logs.length }) }} />
            : t('inv.msg.noUsageHistory')}
        </div>
        <div className="table-wrapper" style={{ maxHeight: 320 }}>
          <table>
            <thead><tr><th>{t('inv.th.date')}</th><th>{t('inv.th.qty')}</th><th>{t('inv.th.division')}</th><th>{t('inv.th.inputBy')}</th></tr></thead>
            <tbody id="itemHistoryBody">
              {!logs.length ? <tr className="empty-row"><td colSpan={4}>{t('inv.msg.noUsageHistory')}</td></tr> : logs.map((l) => (
                <tr key={l._key}><td>{l.workingDate || '-'}</td><td><b>{(l.qtyUsed || 0) + ' ' + (l.unit || '')}</b></td><td>{getDevisiLabel(l)}</td><td>{l.createdBy || '-'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="modal-actions"><button type="button" className="btn-secondary" onClick={onClose}>{t('inv.action.close')}</button></div>
      </div>
    </Backdrop>
  );
}

// Teks kamus ini memuat tag <b> dari kamus kita sendiri; nilai dinamis (email) di-escape dulu.
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
