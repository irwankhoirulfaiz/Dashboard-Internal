import { useEffect, useMemo, useRef, useState } from 'react';
import ModuleLayout from '../../shared/components/ModuleLayout.jsx';
import { useToast } from '../../shared/components/ToastProvider.jsx';
import { useShell } from '../../shared/context/ShellContext.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useT } from '../../shared/i18n/I18nProvider.jsx';
import dict from './i18n.json';
import {
  DEFAULT_ASSET_MASTER, calcSuggestedMinStock, cleanAssetName, computeHighlight, countStockByNormName, devisiOfLog, findMasterByName,
  getDevisiForEmail, itemHistory, lowStockBanner, masterSortedNames, normalizeAssetName, todayStr,
} from './logic.js';
import * as db from './db.js';
import { downloadStockTemplate, exportDashboardPdf, exportUsageExcel, readStockExcel } from './reports.js';
import { useConfirm } from './Confirm.jsx';
import { AuditPanel, DashboardPanel, MasterPanel, StockPanel, UsagePanel } from './Panels.jsx';
import { AssetModal, EditLogModal, ItemHistoryModal, MasterModal } from './Modals.jsx';
import './inventory-control.css';
import './frame.css';

const TABS = [
  ['usage', '📝', 'inv.tab.usage'], ['dashboard', '📊', 'inv.tab.dashboard'], ['stock', '🗄️', 'inv.tab.stock'],
  ['auditLog', '📜', 'inv.tab.auditLog'], ['assetMaster', '🏷️', 'inv.tab.assetMaster'],
];
const FIT_TABS = ['stock', 'auditLog', 'assetMaster'];

const withKeys = (map) => Object.keys(map).map((id) => Object.assign({ _key: id }, map[id]));
const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
function defaultRange() {
  const end = new Date(), start = new Date();
  start.setDate(start.getDate() - 13); // default: 14 hari terakhir
  return { start: ymd(start), end: ymd(end) };
}

export default function InventoryControlModule() {
  const t = useT(dict);
  const showToast = useToast();
  const { email, canDelete } = useAuth();
  const { activeTab, submenuReq } = useShell();
  const active = activeTab === 'inventory-control';

  const [tab, setTab] = useState('usage');
  const [stock, setStock] = useState({});
  const [logsMap, setLogsMap] = useState({});
  const [master, setMaster] = useState({});
  const [auditMap, setAuditMap] = useState({});
  const [devisiFilter, setDevisiFilter] = useState('');
  const [range, setRange] = useState(defaultRange);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [assetModal, setAssetModal] = useState(null);   // { id }
  const [masterModal, setMasterModal] = useState(null); // { id }
  const [logModal, setLogModal] = useState(null);       // { id }
  const [historyId, setHistoryId] = useState(null);
  const [confirm, confirmDialog, confirmOpen] = useConfirm(t);
  const rootRef = useRef(null);
  const savingRef = useRef({ asset: false, master: false });

  // Sync Firebase (modul ini baru di-mount setelah login, jadi aman dari permission-denied)
  useEffect(() => db.subscribeAll({ onStock: setStock, onLogs: setLogsMap, onMaster: setMaster, onAudit: setAuditMap }), []);

  // Shell minta buka sub menu tertentu (link lintas-modul)
  useEffect(() => {
    if (submenuReq && submenuReq.tab === 'inventory-control' && TABS.some((x) => x[0] === submenuReq.submenu)) setTab(submenuReq.submenu);
  }, [submenuReq]);

  const logs = useMemo(() => withKeys(logsMap), [logsMap]);
  const audit = useMemo(() => withKeys(auditMap), [auditMap]);
  const highlight = useMemo(() => {
    const arr = devisiFilter ? logs.filter((l) => devisiOfLog(l) === devisiFilter) : logs;
    return computeHighlight(arr, stock, range.start, range.end);
  }, [logs, stock, devisiFilter, range]);
  const banner = lowStockBanner(stock);
  const showBanner = !!banner && !bannerDismissed;
  const devisiLabel = (code) => t(code === 'EHA' ? 'inv.dash.ehaLabel' : 'inv.dash.socLabel');

  // ===== Tabel Stock / Audit / Master dibuat memanjang sampai bawah area modul =====
  const fit = FIT_TABS.indexOf(tab) !== -1;
  const bannerRef = useRef(null);
  useEffect(() => {
    const scroll = rootRef.current && rootRef.current.closest('.mod-scroll');
    if (!scroll) return undefined;
    const run = () => {
      scroll.querySelectorAll('.inv-panel.fit-bottom .table-wrapper').forEach((w) => w.style.removeProperty('--fit-h'));
      const wrap = scroll.querySelector('.inv-panel.active.fit-bottom .table-wrapper');
      if (!wrap) return;
      const top = wrap.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
      wrap.style.setProperty('--fit-h', Math.max(240, scroll.clientHeight - top - 16) + 'px');
    };
    run();
    window.addEventListener('resize', run);
    const ro = new ResizeObserver(() => requestAnimationFrame(run));
    ro.observe(scroll);
    if (bannerRef.current) ro.observe(bannerRef.current);
    return () => { window.removeEventListener('resize', run); ro.disconnect(); };
  }, [tab, showBanner, active, Object.keys(stock).length, Object.keys(master).length, canDelete]); // eslint-disable-line react-hooks/exhaustive-deps

  // Esc menutup modal paling atas (konfirmasi ditangani sendiri oleh useConfirm)
  useEffect(() => {
    if (!active) return undefined;
    function onKey(e) {
      if (e.key !== 'Escape' && e.key !== 'Esc') return;
      if (confirmOpen) return;
      if (historyId) setHistoryId(null);
      else if (logModal) setLogModal(null);
      else if (assetModal) setAssetModal(null);
      else if (masterModal) setMasterModal(null);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active, confirmOpen, historyId, logModal, assetModal, masterModal]);

  const noAccess = (key) => showToast('🚫 ' + t(key), 'err');
  const audit_ = (module, action, name, detail) => db.logAudit(email, module, action, name, detail);

  // ===== Stock =====
  function openAssetModal(id) {
    if (!canDelete) { noAccess('inv.err.noAccessEditStock'); return; }
    // Asset baru wajib dipilih dari Master — kalau Master masih kosong, arahkan dulu ke tab Master
    if (!id && !Object.keys(master).length) { showToast(t('inv.err.masterEmpty'), 'err', 6000); setTab('assetMaster'); return; }
    setAssetModal({ id: id || '' });
  }

  async function saveAsset(id, v) {
    if (!canDelete) { noAccess('inv.err.noAccessEditStock'); return {}; }
    const name = v.name.trim(), category = v.category.trim(), unit = v.unit.trim() || 'pcs';
    const qty = Number(v.qty), minStock = Number(v.minStock) || 0, note = v.note.trim();
    if (!name) return { error: t('inv.err.assetNameRequired') };
    if (isNaN(qty) || qty < 0) return { error: t('inv.err.qtyInvalid') };

    const normNew = normalizeAssetName(name);
    const dupId = Object.keys(stock).find((k) => k !== id && normalizeAssetName(stock[k].name) === normNew);
    if (dupId) return { error: t('inv.err.assetDuplicate', { name: stock[dupId].name }) };
    // Nama wajib ada di Master (kecuali edit data lama yang namanya tidak diubah)
    const oldNorm = id && stock[id] ? normalizeAssetName(stock[id].name) : null;
    if (!findMasterByName(master, name) && oldNorm !== normNew) return { error: t('inv.err.assetNotInMaster', { name }) };

    if (savingRef.current.asset) return {}; // cegah klik Simpan 2x
    savingRef.current.asset = true;
    const oldData = id ? stock[id] : null;
    const payload = {
      name, category, unit, qty, minStock, note,
      updatedAt: Date.now(), updatedBy: email || '-',
      createdAt: (oldData && oldData.createdAt) || Date.now(),
      createdBy: (oldData && oldData.createdBy) || email || '-',
    };
    try {
      await db.saveStock(id || null, payload);
      audit_('Stock', id ? 'update' : 'create', name, t('inv.audit.detail.qtyMinStock', { qty, unit, minStock }));
      setAssetModal(null);
      return {};
    } catch (e) {
      return { error: t('inv.err.savePrefix') + e.message };
    } finally {
      savingRef.current.asset = false;
    }
  }

  async function deleteAsset(id) {
    if (!canDelete) { noAccess('inv.err.noAccessDelete'); return; }
    const name = (stock[id] || {}).name || id;
    if (!(await confirm(t('inv.confirm.deleteAssetFromStockText', { name, facility: 'SOC' }), t('inv.confirm.yesDelete')))) return;
    await db.removeStock(id);
    audit_('Stock', 'delete', name, t('inv.audit.assetDeletedStock'));
  }

  async function importStock(file) {
    if (!canDelete) { showToast(t('inv.err.noAccessImportStock'), 'err'); return; }
    let rows;
    try { rows = await readStockExcel(file); } catch (err) { showToast(t('inv.err.readExcelFailed') + err.message, 'err'); return; }
    if (!rows.length) { showToast(t('inv.err.emptyFile'), 'err'); return; }

    const toImport = [], errors = [];
    const existing = {};
    Object.keys(stock).forEach((k) => { existing[normalizeAssetName(stock[k].name)] = true; });
    rows.forEach((row, idx) => {
      // 'Asset' = judul kolom pada template yang diunduh dari tombol Bulk Template (versi lama hanya menerima 'Nama Asset' / 'Nama')
      const name = String(row['Nama Asset'] || row['Nama'] || row['Asset'] || '').trim();
      if (!name) return;
      const hit = findMasterByName(master, name);
      if (!hit) { errors.push(t('inv.err.rowNotInMaster', { row: idx + 2, name })); return; }
      const canon = hit.name; // otomatis dikoreksi ke nama resmi Master
      const norm = normalizeAssetName(canon);
      if (existing[norm]) { errors.push(t('inv.err.rowDuplicate', { row: idx + 2, name })); return; }
      existing[norm] = true; // sekalian cegah dobel di dalam file itu sendiri
      const category = String(row['Kategori'] || '').trim();
      const unit = String(row['Unit'] || '').trim() || 'pcs';
      const qty = Number(row['Qty']);
      let minStock = Number(row['Min Stock'] || 0);
      const note = String(row['Catatan'] || '').trim();
      if (isNaN(qty) || qty < 0) { errors.push(t('inv.err.rowQtyInvalid', { row: idx + 2, name })); return; }
      if (!minStock) minStock = calcSuggestedMinStock(qty);
      toImport.push({ name: canon, category, unit, qty, minStock, note });
    });

    if (errors.length) { showToast(t('inv.err.importCancelledErrors') + errors.join('\n'), 'err', 9000); return; }
    if (!toImport.length) { showToast(t('inv.err.noValidRowsStock'), 'err'); return; }
    if (!(await confirm(t('inv.confirm.importToStockText', { count: toImport.length, facility: 'SOC' }), t('inv.confirm.yesImport')))) return;
    try {
      await db.importStockItems(toImport, email);
      showToast(t('inv.toast.importSuccessStock', { count: toImport.length, facility: 'SOC' }), 'ok');
    } catch (err) {
      showToast(t('inv.err.saveImportFailed') + err.message, 'err');
    }
  }

  async function stockTemplate() {
    if (!canDelete) { showToast(t('inv.err.noAccessFeature'), 'err'); return; }
    await downloadStockTemplate(t, masterSortedNames(master));
    showToast(t('inv.toast.templateDownloaded', { name: 'Import Stock SOC' }), 'ok');
  }

  // ===== Master Nama Asset =====
  function openMasterModal(id) {
    if (!canDelete) { noAccess('inv.err.noAccessEditStock'); return; }
    setMasterModal({ id: id || '' });
  }

  async function saveMaster(id, v) {
    if (!canDelete) { noAccess('inv.err.noAccessEditStock'); return {}; }
    const name = cleanAssetName(v.name), category = v.category.trim(), unit = v.unit.trim();
    if (!name) return { error: t('inv.err.assetNameRequired') };
    const norm = normalizeAssetName(name);
    const dupId = Object.keys(master).find((k) => k !== id && normalizeAssetName(master[k].name) === norm);
    if (dupId) return { error: t('inv.err.masterDuplicate', { name: master[dupId].name }) };
    // Ganti nama cuma boleh kalau belum dipakai di Stock (riwayat usage menyimpan nama asset)
    const old = id ? master[id] : null;
    if (old && normalizeAssetName(old.name) !== norm && (countStockByNormName(stock)[normalizeAssetName(old.name)] || 0) > 0) {
      return { error: t('inv.err.masterInUseRename', { name: old.name }) };
    }
    if (savingRef.current.master) return {};
    savingRef.current.master = true;
    const payload = {
      name, category, unit, updatedAt: Date.now(), updatedBy: email || '-',
      createdAt: (old && old.createdAt) || Date.now(), createdBy: (old && old.createdBy) || email || '-',
    };
    try {
      await db.saveMaster(id || null, payload);
      audit_('Master Asset', id ? 'update' : 'create', name, [category, unit].filter(Boolean).join(' · ') || '-');
      setMasterModal(null);
      showToast(t('inv.toast.masterSaved'), 'ok');
      return {};
    } catch (e) {
      return { error: t('inv.err.savePrefix') + e.message };
    } finally {
      savingRef.current.master = false;
    }
  }

  async function deleteMaster(id) {
    if (!canDelete) { noAccess('inv.err.noAccessDelete'); return; }
    const m = master[id];
    if (!m) return;
    if ((countStockByNormName(stock)[normalizeAssetName(m.name)] || 0) > 0) { showToast(t('inv.err.masterInUseDelete', { name: m.name }), 'err', 6000); return; }
    if (!(await confirm(t('inv.confirm.masterDelete', { name: m.name })))) return;
    try {
      await db.removeMaster(id);
      audit_('Master Asset', 'delete', m.name, '-');
      showToast(t('inv.toast.masterDeleted'), 'ok');
    } catch (e) { showToast(t('inv.err.savePrefix') + e.message, 'err'); }
  }

  async function seedMaster() {
    if (!canDelete) { noAccess('inv.err.noAccessEditStock'); return; }
    const todo = DEFAULT_ASSET_MASTER.filter((n) => !findMasterByName(master, n));
    if (!todo.length) { showToast(t('inv.toast.masterNothingToSeed'), 'ok'); return; }
    if (!(await confirm(t('inv.confirm.masterSeed', { count: todo.length })))) return;
    try {
      await db.seedMaster(todo, email);
      audit_('Master Asset', 'create', todo.length + ' nama asset', 'Daftar awal');
      showToast(t('inv.toast.masterSeeded', { count: todo.length }), 'ok');
    } catch (e) { showToast(t('inv.err.savePrefix') + e.message, 'err'); }
  }

  // Satu klik: masukkan nama dari Stock (data lama) ke Master, bawa kategori & unit-nya
  async function addMasterFromStock(name) {
    if (!canDelete) { noAccess('inv.err.noAccessEditStock'); return; }
    if (findMasterByName(master, name)) return;
    const k = Object.keys(stock).find((x) => normalizeAssetName(stock[x].name) === normalizeAssetName(name));
    const src = k ? stock[k] : {};
    try {
      await db.saveMaster(null, {
        name: cleanAssetName(name), category: src.category || '', unit: src.unit || '',
        createdAt: Date.now(), createdBy: email || '-', updatedAt: Date.now(), updatedBy: email || '-',
      });
      audit_('Master Asset', 'create', name, 'Dari data Stock');
      showToast(t('inv.toast.masterSaved'), 'ok');
    } catch (e) { showToast(t('inv.err.savePrefix') + e.message, 'err'); }
  }

  // ===== Log Activity Usage =====
  async function submitUsage(rows, dateStr0) {
    const dateStr = dateStr0 || todayStr();
    const devisi = getDevisiForEmail(email);
    const items = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.assetId && !r.qty) continue; // baris kosong dilewati
      const qty = Number(r.qty);
      if (!r.assetId || !stock[r.assetId]) return { cls: 'err', text: t('inv.err.rowSelectAssetFirst', { row: i + 1 }) };
      if (!qty || qty <= 0) return { cls: 'err', text: t('inv.err.rowQtyMustBePositive', { row: i + 1 }) };
      items.push({ assetId: r.assetId, qty });
    }
    if (!items.length) return { cls: 'err', text: t('inv.err.fillAtLeastOneAsset') };

    const over = items.filter((it) => it.qty > (Number(stock[it.assetId].qty) || 0));
    if (over.length) {
      const names = over.map((it) => stock[it.assetId].name).join(', ');
      if (!(await confirm(t('inv.confirm.qtyExceedsStockText', { names }), t('inv.confirm.yesContinue')))) return null;
    }
    try {
      await db.createUsageLogs(items, stock, dateStr, devisi, email);
      const itemNames = items.map((it) => stock[it.assetId].name + ' (' + it.qty + ')').join(', ');
      audit_('Log Usage', 'create', itemNames, t('inv.audit.detail.dateDivision', { date: dateStr, division: devisiLabel(devisi) }));
      return { cls: 'ok', text: t('inv.toast.logsSaved', { count: items.length }), reset: true };
    } catch (e) {
      return { cls: 'err', text: t('inv.err.savePrefix') + e.message };
    }
  }

  async function deleteLog(id) {
    if (!canDelete) { noAccess('inv.err.noAccessDelete'); return; }
    const log = logsMap[id];
    if (!log) return;
    const restore = !!(log.assetId && stock[log.assetId]);
    const restoreNote = restore
      ? t('inv.confirm.stockWillBeRestored', { qty: (log.qtyUsed || 0) + ' ' + (log.unit || '') + ' ' + (log.assetName || '-') })
      : t('inv.msg.assetGoneNoRestore', { name: log.assetName || '-' });
    if (!(await confirm(t('inv.confirm.deleteLogPrefix') + restoreNote, t('inv.confirm.yesDelete')))) return;
    try {
      await db.deleteUsageLog(id, log, restore, email);
      audit_('Log Usage', 'delete', log.assetName || '-', t('inv.audit.detail.qtyDeletedDate', { qty: log.qtyUsed || 0, unit: log.unit || '', date: log.workingDate || '-' }));
    } catch (e) { showToast(t('inv.err.savePrefix') + e.message, 'err'); }
  }

  function openEditLog(id) {
    if (!canDelete) { noAccess('inv.err.noAccessEditData'); return; }
    if (!logsMap[id]) { showToast(t('inv.err.logNotFound'), 'err'); return; }
    setLogModal({ id });
  }

  async function saveEditLog(id, v) {
    if (!canDelete) { noAccess('inv.err.noAccessEditData'); return {}; }
    const oldLog = logsMap[id];
    if (!oldLog) return { error: t('inv.err.logNotFound') };
    const newQty = Number(v.qty);
    const dateStr = v.dateStr || todayStr();
    const newAsset = stock[v.assetId];
    if (!v.assetId || !newAsset) return { error: t('inv.err.selectAssetFirst') };
    if (!newQty || newQty <= 0) return { error: t('inv.err.qtyMustBePositive') };
    const payload = {
      assetId: v.assetId, assetName: newAsset.name || '-', unit: newAsset.unit || '-',
      qtyUsed: newQty, workingDate: dateStr, devisi: v.devisi || 'SOC',
      createdAt: oldLog.createdAt || Date.now(), createdBy: oldLog.createdBy || '-',
      updatedAt: Date.now(), updatedBy: email || '-',
    };
    try {
      await db.updateUsageLog(id, oldLog, stock, payload, email);
      audit_('Log Usage', 'update', newAsset.name || '-', t('inv.audit.detail.qtyDateChanged', { qty: newQty, date: dateStr }));
      setLogModal(null);
      return {};
    } catch (e) { return { error: t('inv.err.savePrefix') + e.message }; }
  }

  // ===== Highlight Usage =====
  function applyRange(start, end) {
    if (!start || !end) { showToast(t('inv.err.fillDateRangeFirst'), 'err'); return; }
    if (start > end) { showToast(t('inv.err.startDateAfterEnd'), 'err'); return; }
    setRange({ start, end });
  }

  const submenu = TABS.map(([key, icon, i18n]) => ({ tab: key, icon, i18n, text: key, active: tab === key, onClick: () => setTab(key) }));
  const historyAsset = historyId ? stock[historyId] : null;

  return (
    <ModuleLayout moduleKey="inventory-control" dict={dict} className={'mod-inventory-control' + (fit ? ' fit-page' : '')} frameClassName="mod-ic-frame" submenu={submenu}>
      <div ref={rootRef}>
        <div className="container">
          <div className="header-bar"><h2>📦 <span>{t('inv.header.title')}</span></h2></div>
          <div className="header-bar">
            <div className="inv-tabs">
              {TABS.map(([key, icon, i18n]) => (
                <button key={key} type="button" className={'inv-tab-btn' + (tab === key ? ' active' : '')} data-tab={key} onClick={() => setTab(key)}>{icon} <span>{t(i18n)}</span></button>
              ))}
            </div>
          </div>

          {/* Banner stok menipis (global, tampil terus di semua tab) */}
          <div className={'lowstock-banner' + (showBanner ? ' show level-' + banner.level : '')} id="lowStockBanner" ref={bannerRef}>
            <span className="lowstock-banner-icon" id="lowStockBannerIcon">{banner && banner.level === 'danger' ? '🛑' : '⚠️'}</span>
            <span className="lowstock-banner-text" id="lowStockBannerText">{banner ? banner.text : ''}</span>
            <button type="button" className="lowstock-banner-close" title={t('inv.banner.closeTitle')} onClick={() => setBannerDismissed(true)}>✕</button>
          </div>

          <UsagePanel active={tab === 'usage'} t={t} stock={stock} logs={logs} canEdit={canDelete} showToast={showToast}
            devisiBadge={devisiLabel(getDevisiForEmail(email))} onSubmit={submitUsage} onEditLog={openEditLog} onDeleteLog={deleteLog} />
          <DashboardPanel active={tab === 'dashboard'} t={t} data={highlight} devisiFilter={devisiFilter} onDevisiFilter={setDevisiFilter}
            range={range} onApplyRange={applyRange} onExportExcel={() => exportUsageExcel(highlight, t)} onExportPdf={() => exportDashboardPdf(highlight, t)} />
          <MasterPanel active={tab === 'assetMaster'} t={t} master={master} stock={stock} canEdit={canDelete}
            onAdd={() => openMasterModal(null)} onSeed={seedMaster} onEdit={openMasterModal} onDelete={deleteMaster} onAddLegacy={addMasterFromStock} />
          <StockPanel active={tab === 'stock'} t={t} stock={stock} canEdit={canDelete} onAdd={() => openAssetModal(null)}
            onImportFile={importStock} onTemplate={stockTemplate} onEdit={openAssetModal} onDelete={deleteAsset} onHistory={setHistoryId} />
          <AuditPanel active={tab === 'auditLog'} t={t} audit={audit} />
        </div>

        {masterModal && <MasterModal t={t} id={masterModal.id} data={masterModal.id ? master[masterModal.id] : null} onClose={() => setMasterModal(null)} onSave={saveMaster} />}
        {assetModal && <AssetModal t={t} id={assetModal.id} data={assetModal.id ? stock[assetModal.id] : null} stock={stock} master={master} onClose={() => setAssetModal(null)} onSave={saveAsset} />}
        {logModal && logsMap[logModal.id] && <EditLogModal t={t} id={logModal.id} log={logsMap[logModal.id]} stock={stock} onClose={() => setLogModal(null)} onSave={saveEditLog} />}
        {historyAsset && <ItemHistoryModal t={t} asset={historyAsset} hist={itemHistory(logs, historyId)} onClose={() => setHistoryId(null)} getDevisiLabel={(l) => devisiLabel(devisiOfLog(l))} />}
        {confirmDialog}
      </div>
    </ModuleLayout>
  );
}
