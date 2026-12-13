import { useEffect, useRef, useState } from 'react';
import ComboBox from './ComboBox.jsx';
import { createDailyChart, createTrendChart } from './charts.js';
import { devisiOfLog, formatDateTimeShort, legacyStockNames, countStockByNormName, normalizeAssetName, stockOptions } from './logic.js';

const rowStyleLeft = { textAlign: 'left' };

// ============ SUBMENU: LOG ACTIVITY USAGE ============
export function UsagePanel({ active, t, stock, logs, canEdit, devisiBadge, onSubmit, onEditLog, onDeleteLog, showToast }) {
  const seq = useRef(1);
  const newRow = () => ({ id: 'r' + (seq.current++), assetId: '', qty: '' });
  const [rows, setRows] = useState(() => [newRow()]);
  const [dateStr, setDateStr] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [msg, setMsg] = useState({ cls: 'form-msg', text: '' });
  const [fq, setFq] = useState('');
  const [fStart, setFStart] = useState('');
  const [fEnd, setFEnd] = useState('');
  const [applied, setApplied] = useState({ start: '', end: '' });
  const options = stockOptions(stock);

  const setRow = (id, patch) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  async function submit() {
    const res = await onSubmit(rows, dateStr);
    if (!res) return;
    setMsg({ cls: 'form-msg ' + res.cls, text: res.text });
    if (res.reset) setRows([newRow()]);
  }
  function applyFilter() {
    if (fStart && fEnd && fStart > fEnd) { showToast(t('inv.err.startDateAfterEnd'), 'err'); return; }
    setApplied({ start: fStart, end: fEnd });
  }
  function resetFilter() { setFq(''); setFStart(''); setFEnd(''); setApplied({ start: '', end: '' }); }

  const q = fq.trim().toLowerCase();
  let list = logs;
  if (q) list = list.filter((l) => (l.assetName || '').toLowerCase().indexOf(q) !== -1);
  if (applied.start) list = list.filter((l) => (l.workingDate || '') >= applied.start);
  if (applied.end) list = list.filter((l) => (l.workingDate || '') <= applied.end);
  const filtering = !!(q || applied.start || applied.end);
  const recent = list.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, filtering ? 500 : 100);

  // Enter = Simpan Log (di kolom filter = terapkan filter), kecuali di tombol/select/textarea
  function onKeyDown(e) {
    if (e.key !== 'Enter' || e.defaultPrevented) return;
    const tag = e.target.tagName;
    if (tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'SELECT') return;
    e.preventDefault();
    if (e.target.classList.contains('date-range-input')) { applyFilter(); return; }
    submit();
  }

  return (
    <section id="invPanelUsage" className={'inv-panel' + (active ? ' active' : '')} onKeyDown={onKeyDown}>
      <div className="panel-box" style={{ marginBottom: 18 }}>
        <div className="panel-title">➕ <span>{t('inv.usage.formTitle')}</span></div>
        <div className="usage-form-layout">
          <div className="form-item usage-asset-col">
            <label>{t('inv.usage.assetQtyLabel')}</label>
            <div id="usageItemsContainer">
              {rows.map((r) => (
                <div className="usage-item-row" key={r.id}>
                  <ComboBox options={options} value={r.assetId} onChange={(v) => setRow(r.id, { assetId: v })} placeholder={t('inv.combo.placeholder')} noResult={t('inv.combo.noResult')} />
                  <input type="number" className="usage-item-qty" min="1" step="1" placeholder={t('inv.th.qty')} value={r.qty} onChange={(e) => setRow(r.id, { qty: e.target.value })} />
                  <button type="button" className="btn-danger-sm usage-item-remove" style={{ display: rows.length > 1 ? '' : 'none' }} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>✕</button>
                </div>
              ))}
            </div>
            <button type="button" className="btn-secondary" style={{ width: 'fit-content', marginTop: 2 }} onClick={() => setRows((rs) => [...rs, newRow()])}>➕ <span>{t('inv.usage.addAssetBtn')}</span></button>
          </div>
          <div className="usage-rest-grid">
            <div className="form-item"><label>{t('inv.usage.dateLabel')}</label><input type="date" id="usageDateInput" value={dateStr} onChange={(e) => setDateStr(e.target.value)} /></div>
            <div className="form-item" id="devisiFormItem">
              <label>{t('inv.usage.devisiLabel')}</label>
              <div style={{ display: 'flex', alignItems: 'center', height: 38 }}>
                <span id="devisiFormBadge" style={{ fontSize: 12, background: '#000', color: '#fff', padding: '5px 12px', borderRadius: 999, fontWeight: 800 }}>{devisiBadge}</span>
              </div>
            </div>
            <div className="form-item"><label>&nbsp;</label><button type="button" className="btn-primary" onClick={submit}>{t('inv.usage.saveLogBtn')}</button></div>
          </div>
        </div>
        <div className={msg.cls} id="usageFormMsg">{msg.text}</div>
      </div>

      <div className="panel-box">
        <div className="panel-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span>🕒 <span>{t('inv.usage.historyTitle')}</span></span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <input type="text" id="logFilterAssetInput" className="date-range-input" style={{ minWidth: 150 }} placeholder={t('inv.usage.searchAssetPlaceholder')} value={fq} onChange={(e) => setFq(e.target.value)} />
            <input type="date" id="logFilterStartInput" className="date-range-input" value={fStart} onChange={(e) => setFStart(e.target.value)} />
            <span style={{ fontSize: 11, color: '#737373', fontWeight: 700 }}>{t('inv.label.to')}</span>
            <input type="date" id="logFilterEndInput" className="date-range-input" value={fEnd} onChange={(e) => setFEnd(e.target.value)} />
            <button type="button" className="range-tab-btn" onClick={applyFilter}>{t('inv.action.filter')}</button>
            <button type="button" className="range-tab-btn" onClick={resetFilter}>{t('inv.action.reset')}</button>
          </div>
        </div>
        <div className="table-wrapper">
          <table>
            <thead><tr id="usageLogTableHead"><th>{t('inv.th.date')}</th><th>{t('inv.th.asset')}</th><th>{t('inv.th.qty')}</th><th>{t('inv.th.division')}</th><th>{t('inv.th.inputBy')}</th><th>{t('inv.th.action')}</th></tr></thead>
            <tbody id="usageLogBody">
              {!recent.length ? <tr className="empty-row"><td colSpan={6}>{filtering ? t('inv.err.noLogMatchFilter') : t('inv.usage.emptyLog')}</td></tr> : recent.map((log) => (
                <tr key={log._key}>
                  <td>{log.workingDate || '-'}</td>
                  <td style={rowStyleLeft}>{log.assetName || '-'}</td>
                  <td><b>{(log.qtyUsed || 0) + ' ' + (log.unit || '')}</b></td>
                  <td>{t(devisiOfLog(log) === 'EHA' ? 'inv.dash.ehaLabel' : 'inv.dash.socLabel')}</td>
                  <td>{log.createdBy || '-'}</td>
                  <td>{canEdit ? <><button type="button" className="btn-edit-sm" onClick={() => onEditLog(log._key)}>✏️</button> <button type="button" className="btn-danger-sm" onClick={() => onDeleteLog(log._key)}>🗑️</button></> : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

// ============ SUBMENU: HIGHLIGHT USAGE ============
export function DashboardPanel({ active, t, data, devisiFilter, onDevisiFilter, range, onApplyRange, onExportExcel, onExportPdf }) {
  const dailyCanvas = useRef(null), trendCanvas = useRef(null), dailyChart = useRef(null), trendChart = useRef(null), lowRef = useRef(null);
  const [start, setStart] = useState(range.start);
  const [end, setEnd] = useState(range.end);

  useEffect(() => {
    const d = createDailyChart(dailyCanvas.current, data.daily.labels, data.daily.values);
    const tr = createTrendChart(trendCanvas.current, data.trend.labels, data.trend.values);
    dailyChart.current = d; trendChart.current = tr;
    return () => { d.destroy(); tr.destroy(); dailyChart.current = null; trendChart.current = null; };
    // chart dibuat sekali; data diperbarui di efek berikut
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const d = dailyChart.current, tr = trendChart.current;
    if (!d || !tr) return;
    d.data.labels = data.daily.labels; d.data.datasets[0].data = data.daily.values;
    d.options.scales.x.ticks.maxTicksLimit = data.daily.labels.length > 30 ? 15 : 31;
    d.update();
    tr.data.labels = data.trend.labels; tr.data.datasets[0].data = data.trend.values; tr.update();
  }, [data]);
  useEffect(() => { if (active) { if (dailyChart.current) dailyChart.current.resize(); if (trendChart.current) trendChart.current.resize(); } }, [active]);

  const fmtID = (s) => (s ? s.split('-').reverse().join('/') : '-');

  return (
    <section id="invPanelDashboard" className={'inv-panel' + (active ? ' active' : '')}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: '#525252' }}>{t('inv.dash.breakdownLabel')}</span>
        <select id="dashboardDevisiFilter" className="date-range-input" style={{ minWidth: 220 }} value={devisiFilter} onChange={(e) => onDevisiFilter(e.target.value)}>
          <option value="">{t('inv.dash.allDivisions')}</option>
          <option value="SOC">{t('inv.dash.socLabel')}</option>
          <option value="EHA">{t('inv.dash.ehaLabel')}</option>
        </select>
      </div>
      <div className="kpi-grid">
        <div className="kpi-card"><div className="kpi-title">{t('inv.kpi.todayUsage')}</div><div className="kpi-value" id="kpiTodayUsage">{data.todayTotal}</div></div>
        <div className="kpi-card"><div className="kpi-title">{t('inv.kpi.monthUsage')}</div><div className="kpi-value" id="kpiMonthUsage">{data.monthTotal}</div><div className={data.delta.cls} id="kpiMonthDelta">{data.delta.text}</div></div>
        <div className="kpi-card"><div className="kpi-title">{t('inv.kpi.assetTouched')}</div><div className="kpi-value" id="kpiAssetTouched">{data.assetTouched}</div></div>
        <div className="kpi-card warn" onClick={() => lowRef.current && lowRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })}>
          <div className="kpi-title">{t('inv.kpi.lowStock')}</div><div className="kpi-value" id="kpiLowStock">{data.lowStockCount}</div>
        </div>
      </div>
      <div className="grid-2">
        <div className="panel-box">
          <div className="panel-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <span id="dailyUsageChartTitle">{'📊 Highlight Daily Usage (' + fmtID(data.daily.start) + ' – ' + fmtID(data.daily.end) + ')'}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <input type="date" id="dailyRangeStart" className="date-range-input" value={start} onChange={(e) => setStart(e.target.value)} />
              <span style={{ fontSize: 11, color: '#737373', fontWeight: 700 }}>{t('inv.label.to')}</span>
              <input type="date" id="dailyRangeEnd" className="date-range-input" value={end} onChange={(e) => setEnd(e.target.value)} />
              <button type="button" className="range-tab-btn" onClick={() => onApplyRange(start, end)}>{t('inv.action.apply')}</button>
            </div>
          </div>
          <div className="chart-wrap"><canvas ref={dailyCanvas} id="dailyUsageChart" /></div>
        </div>
        <div className="panel-box">
          <div className="panel-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <span>🏆 <span>{t('inv.dash.topAssetTitle')}</span></span>
            <button type="button" className="range-tab-btn" id="btnExportExcel" onClick={onExportExcel}>⬇️ <span>{t('inv.action.exportExcel')}</span></button>
            <button type="button" className="range-tab-btn" id="btnExportPdf" onClick={onExportPdf}>📄 <span>{t('inv.action.exportPdf')}</span></button>
          </div>
          <div className="table-wrapper" style={{ maxHeight: 220 }}>
            <table>
              <thead><tr><th>{t('inv.th.asset')}</th><th>{t('inv.th.totalUsed')}</th></tr></thead>
              <tbody id="monthlyUsageBody">
                {!data.topAsset.length ? <tr className="empty-row"><td colSpan={2}>{t('inv.msg.noDataThisMonth')}</td></tr> : data.topAsset.map((r) => (
                  <tr key={r.name}>
                    <td style={{ textAlign: 'left', whiteSpace: 'nowrap' }}>{r.rank + '. ' + r.name}</td>
                    <td><div className="lb-bar-wrap"><div className="lb-bar-track"><div className="lb-bar-fill" style={{ width: Math.round((r.total / data.maxTop) * 100) + '%' }} /></div><b>{r.total}</b></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div className="panel-box" style={{ marginTop: 18 }}>
        <div className="panel-title">📈 <span>{t('inv.dash.trendTitle')}</span></div>
        <div className="chart-wrap"><canvas ref={trendCanvas} id="monthlyTrendChart" /></div>
      </div>
      <div className="panel-box" id="lowStockDetailPanel" ref={lowRef} style={{ marginTop: 18 }}>
        <div className="panel-title">⚠️ <span>{t('inv.dash.lowStockDetailTitle')}</span></div>
        <div className="table-wrapper" style={{ maxHeight: 280 }}>
          <table>
            <thead><tr><th>{t('inv.th.asset')}</th><th>{t('inv.th.currentStock')}</th><th>{t('inv.th.minStock')}</th><th>{t('inv.th.avgUsagePerDay')}</th><th>{t('inv.th.estDepletion')}</th><th>{t('inv.th.reorderSuggestion')}</th></tr></thead>
            <tbody id="lowStockDetailBody">
              {!data.lowStockItems.length ? <tr className="empty-row"><td colSpan={6}>{t('inv.msg.noLowStock')}</td></tr> : data.lowStockItems.map((it) => (
                <tr key={it.id}>
                  <td style={rowStyleLeft}>{it.name}</td>
                  <td><b>{it.qty + ' ' + it.unit}</b></td>
                  <td>{it.minStock + ' ' + it.unit}</td>
                  <td>{it.avgPerDay > 0 ? it.avgPerDay.toFixed(1) + ' ' + it.unit + '/hari' : '-'}</td>
                  <td>{it.daysRemaining === null ? <span style={{ color: '#a3a3a3' }}>{t('inv.msg.noUsageHistoryShort')}</span>
                    : <span className={'days-left ' + (it.daysRemaining <= 3 ? 'critical' : (it.daysRemaining <= 7 ? 'warn-soon' : ''))}>{it.daysRemaining + ' hari lagi'}</span>}</td>
                  <td>{it.reorderQty > 0 ? <b>{'+' + it.reorderQty + ' ' + it.unit}</b> : <span style={{ color: '#a3a3a3' }}>Cukup</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

// ============ SUBMENU: STOCK ============
export function StockPanel({ active, t, stock, canEdit, onAdd, onImportFile, onTemplate, onEdit, onDelete, onHistory }) {
  const fileRef = useRef(null);
  const ids = Object.keys(stock).sort((a, b) => (stock[a].name || '').localeCompare(stock[b].name || ''));
  return (
    <section id="invPanelStock" className={'inv-panel fit-bottom' + (active ? ' active' : '')}>
      <div className="header-bar">
        <div className="panel-title" style={{ margin: 0 }}>🗄️ <span>{t('inv.stock.title')}</span></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="btn-primary" id="btnAddAsset" style={{ display: canEdit ? '' : 'none' }} onClick={onAdd}>➕ <span>{t('inv.action.addAsset')}</span></button>
          <button type="button" className="btn-secondary" id="btnImportStock" style={{ display: canEdit ? '' : 'none' }} onClick={() => fileRef.current && fileRef.current.click()}>📥 <span>{t('inv.action.importExcel')}</span></button>
          <button type="button" className="btn-secondary" id="btnBulkTemplate" style={{ display: canEdit ? '' : 'none' }} onClick={onTemplate}>📄 <span>{t('inv.action.bulkTemplate')}</span></button>
          <input type="file" id="stockImportFileInput" accept=".xlsx,.xls" style={{ display: 'none' }} ref={fileRef} onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) onImportFile(f); }} />
        </div>
      </div>
      <p className="readonly-note" id="stockReadonlyNote" style={{ display: canEdit ? 'none' : 'block' }}>{t('inv.stock.readonlyNote')}</p>
      <div className="table-wrapper">
        <table>
          <thead><tr><th>{t('inv.th.asset')}</th><th>{t('inv.th.category')}</th><th>{t('inv.th.unit')}</th><th>{t('inv.th.qty')}</th><th>{t('inv.th.minStock')}</th><th>{t('inv.th.note')}</th><th>{t('inv.th.lastUpdate')}</th><th>{t('inv.th.action')}</th></tr></thead>
          <tbody id="stockBody">
            {!ids.length ? <tr className="empty-row"><td colSpan={8}>{t('inv.stock.emptyFacility', { facility: 'SOC' }) + ' ' + (canEdit ? t('inv.msg.clickToStart') : t('inv.msg.contactAdmin'))}</td></tr> : ids.map((id) => {
              const a = stock[id];
              const qty = Number(a.qty) || 0, minStock = Number(a.minStock) || 0;
              const isLow = minStock > 0 && qty <= minStock;
              return (
                <tr key={id} className={isLow ? 'low-stock' : ''}>
                  <td style={rowStyleLeft}>{a.name || '-'}{isLow && <span className="badge-lowstock">Menipis</span>}</td>
                  <td>{a.category || '-'}</td><td>{a.unit || '-'}</td><td><b>{qty}</b></td><td>{minStock}</td><td>{a.note || '-'}</td>
                  <td>{a.updatedAt ? <>{formatDateTimeShort(new Date(a.updatedAt))}<br /><small>{a.updatedBy || '-'}</small></> : '-'}</td>
                  <td>
                    <button type="button" className="btn-edit-sm" onClick={() => onHistory(id)}>🕘 {t('inv.btn.history')}</button>{' '}
                    {canEdit && <><button type="button" className="btn-edit-sm" onClick={() => onEdit(id)}>✏️ Edit</button>{' '}<button type="button" className="btn-danger-sm" onClick={() => onDelete(id)}>🗑️</button></>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ============ SUBMENU: MASTER NAMA ASSET ============
export function MasterPanel({ active, t, master, stock, canEdit, onAdd, onSeed, onEdit, onDelete, onAddLegacy }) {
  const [search, setSearch] = useState('');
  const ids = Object.keys(master).sort((a, b) => (master[a].name || '').localeCompare(master[b].name || ''));
  const tokens = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = ids.filter((id) => { const low = ((master[id].name || '') + ' ' + (master[id].category || '')).toLowerCase(); return tokens.every((tk) => low.indexOf(tk) !== -1); });
  const counts = countStockByNormName(stock);
  const legacy = canEdit ? legacyStockNames(stock, master) : [];
  return (
    <section id="invPanelAssetMaster" className={'inv-panel fit-bottom' + (active ? ' active' : '')}>
      <div className="header-bar">
        <div className="panel-title" style={{ margin: 0 }}>🏷️ <span>{t('inv.master.title')}</span></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input type="text" id="assetMasterSearch" className="date-range-input" style={{ minWidth: 180 }} placeholder={t('inv.master.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="button" className="btn-primary" id="btnAddMaster" style={{ display: canEdit ? '' : 'none' }} onClick={onAdd}>➕ <span>{t('inv.master.add')}</span></button>
          <button type="button" className="btn-secondary" id="btnSeedMaster" style={{ display: canEdit && !ids.length ? '' : 'none' }} onClick={onSeed}>📋 <span>{t('inv.master.seed')}</span></button>
        </div>
      </div>
      <p className="readonly-note" style={{ margin: '0 0 8px 0' }}>{t('inv.master.hint')}</p>
      <p className="readonly-note" id="assetMasterReadonlyNote" style={{ display: canEdit ? 'none' : 'block' }}>{t('inv.master.readonlyNote')}</p>
      <div id="assetMasterLegacyBox" style={{ display: legacy.length ? 'block' : 'none', margin: '10px 0', padding: '10px 12px', border: '1px dashed #000', borderRadius: 8, fontSize: 12 }}>
        {legacy.length > 0 && <>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>{t('inv.master.legacyTitle', { n: legacy.length })}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {legacy.map((n) => <button type="button" key={n} className="btn-edit-sm" onClick={() => onAddLegacy(n)}>➕ {n}</button>)}
          </div>
        </>}
      </div>
      <div className="table-wrapper">
        <table>
          <thead><tr><th>#</th><th>{t('inv.th.assetName')}</th><th>{t('inv.th.category')}</th><th>{t('inv.th.unit')}</th><th>{t('inv.master.thInStock')}</th><th>{t('inv.th.action')}</th></tr></thead>
          <tbody id="assetMasterBody">
            {!shown.length ? <tr className="empty-row"><td colSpan={6}>{t('inv.master.emptyTable')}</td></tr> : shown.map((id, i) => {
              const m = master[id];
              const cnt = counts[normalizeAssetName(m.name)] || 0;
              return (
                <tr key={id}>
                  <td>{i + 1}</td><td><b>{m.name || '-'}</b></td><td>{m.category || '-'}</td><td>{m.unit || '-'}</td>
                  <td>{cnt === 0 ? t('inv.master.stockNo') : (cnt === 1 ? t('inv.master.stockYes') : <b>{t('inv.master.stockDup', { n: cnt })}</b>)}</td>
                  <td>{canEdit ? <><button type="button" className="btn-edit-sm" onClick={() => onEdit(id)}>✏️ Edit</button>{' '}<button type="button" className="btn-danger-sm" onClick={() => onDelete(id)}>🗑️</button></> : '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ============ SUBMENU: AUDIT LOG ============
export function AuditPanel({ active, t, audit }) {
  const [q, setQ] = useState('');
  const [mod, setMod] = useState('');
  const ql = q.trim().toLowerCase();
  let rows = audit;
  if (ql) rows = rows.filter((r) => (r.itemName || '').toLowerCase().indexOf(ql) !== -1 || (r.changedBy || '').toLowerCase().indexOf(ql) !== -1);
  if (mod) rows = rows.filter((r) => r.module === mod);
  rows = rows.slice().sort((a, b) => (b.changedAt || 0) - (a.changedAt || 0));
  const actionLabel = { create: t('inv.audit.action.create'), update: t('inv.audit.action.update'), delete: t('inv.audit.action.delete') };
  return (
    <section id="invPanelAuditLog" className={'inv-panel fit-bottom' + (active ? ' active' : '')}>
      <div className="header-bar"><div className="panel-title" style={{ margin: 0 }}>📜 <span>{t('inv.audit.title')}</span></div></div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        <input type="text" id="auditLogFilterInput" className="date-range-input" style={{ minWidth: 180 }} placeholder={t('inv.audit.searchPlaceholder')} value={q} onChange={(e) => setQ(e.target.value)} />
        <select id="auditLogModuleFilter" className="date-range-input" value={mod} onChange={(e) => setMod(e.target.value)}>
          <option value="">{t('inv.audit.allModules')}</option><option value="Stock">Stock</option><option value="Log Usage">Log Usage</option><option value="Master Asset">Master Asset</option>
        </select>
        <button type="button" className="range-tab-btn" onClick={() => { setQ(''); setMod(''); }}>{t('inv.action.reset')}</button>
      </div>
      <p className="readonly-note">{t('inv.audit.readonlyNote')}</p>
      <div className="table-wrapper">
        <table>
          <thead><tr><th>{t('inv.th.time')}</th><th>{t('inv.th.module')}</th><th>{t('inv.th.auditAction')}</th><th>{t('inv.th.item')}</th><th>{t('inv.th.detail')}</th><th>{t('inv.th.changedBy')}</th></tr></thead>
          <tbody id="auditLogBody">
            {!rows.length ? <tr className="empty-row"><td colSpan={6}>{ql || mod ? t('inv.audit.emptyFiltered') : t('inv.audit.emptyFacility', { facility: 'SOC' })}</td></tr> : rows.slice(0, 300).map((r) => (
              <tr key={r._key}>
                <td>{r.changedAt ? formatDateTimeShort(new Date(r.changedAt)) : '-'}</td>
                <td>{r.module || '-'}</td>
                <td><span className={'audit-action-badge ' + (r.action || '')}>{actionLabel[r.action] || r.action || '-'}</span></td>
                <td style={rowStyleLeft}>{r.itemName || '-'}</td>
                <td style={{ textAlign: 'left', whiteSpace: 'normal' }}>{r.detail || '-'}</td>
                <td>{r.changedBy || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
