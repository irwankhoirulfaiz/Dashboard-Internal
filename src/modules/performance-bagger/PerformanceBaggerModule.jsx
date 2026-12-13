import { useCallback, useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import ModuleLayout, { useModuleUi } from '../../shared/components/ModuleLayout.jsx';
import { useToast } from '../../shared/components/ToastProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useI18n, useT } from '../../shared/i18n/I18nProvider.jsx';
import dict from './i18n.json';
import { MONTH_NAMES, STATUS_I18N_KEY } from './months.js';
import { ACHIEVEMENT_THRESHOLD } from './roster.js';
import {
  agencyTotals, allRows, computeAggregates, currentMonthRange, exportData, filterAndSort,
  getYesterdayDateStr, sparkline, statusMeta, summarize, targetOf,
} from './aggregates.js';
import { FB_PB_ROOT, multiUpdate, subscribeMonth, writeResetLog } from './db.js';
import { importPdvtFile, importRosterFile } from './imports.js';
import DetailModal from './DetailModal.jsx';
import StatsModal from './StatsModal.jsx';
import LogModal from './LogModal.jsx';
import './tailwind.css';
import './performance-bagger.css';

// Tombol Reset Data & hapus log cuma tampil untuk email ini. Itu cuma lapisan UI; yang BENAR-BENAR
// menolak akun lain adalah Firebase Rules.
const PB_RESET_ALLOWED_EMAIL = 'irwan.faiz@spxexpress.com';
const AGENCY_COLORS = { MYROBIN: '#7c6bb0', UGBM: '#3b82f6', IPI: '#f59e0b' };
const fmt = (n) => Number(n).toLocaleString('id-ID');
const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const fileStamp = () => new Date().toISOString().split('T')[0];

function initialDark() {
  try {
    return localStorage.getItem('theme') === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch { return false; }
}

function PbPage({ dark, onToggleDark }) {
  const showToast = useToast();
  const { email } = useAuth();
  const { lang } = useI18n();
  const t = useT(dict);
  const { toggleSidebar, closeSidebar } = useModuleUi();
  const names = MONTH_NAMES[lang] || MONTH_NAMES.id;
  const statusLabel = (st) => { const k = STATUS_I18N_KEY[st]; return k ? t(k) : st; };
  const formatTanggalId = useCallback((ds) => { const p = ds.split('-').map(Number); return p[2] + '-' + names[p[1] - 1] + '-' + p[0]; }, [names]);
  const isAdmin = String(email || '').trim().toLowerCase() === PB_RESET_ALLOWED_EMAIL;

  const [monthStr, setMonthStr] = useState(() => currentMonthRange().monthStr);
  const [records, setRecords] = useState({});
  const [search, setSearch] = useState('');
  const [agency, setAgency] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [d1, setD1] = useState(false);
  const [redFlag, setRedFlag] = useState(false);
  const [sort, setSort] = useState({ col: 'total', dir: 'desc' });
  const [exportStart, setExportStart] = useState('');
  const [exportEnd, setExportEnd] = useState('');
  const [importDate, setImportDate] = useState(todayStr);
  const [fileLabel, setFileLabel] = useState(null);
  const [detailOps, setDetailOps] = useState(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [hourlyTick, setHourlyTick] = useState(0);
  const [printTs, setPrintTs] = useState('');
  const [resetting, setResetting] = useState(false);

  const range = useMemo(() => currentMonthRange(monthStr), [monthStr]);

  // Data bulan yang dipilih (real-time)
  useEffect(() => subscribeMonth(range, setRecords, (err) => console.error('Gagal baca data Performance Bagger:', err)), [range]);

  const agg = useMemo(() => computeAggregates(records), [records]);
  const rows = useMemo(() => allRows(agg), [agg]);
  const filtered = useMemo(() => filterAndSort(rows, { search, agency, status, d1, redFlag }, sort), [rows, search, agency, status, d1, redFlag, sort]);
  const summary = useMemo(() => summarize(rows), [rows]);
  const agTotals = useMemo(() => agencyTotals(rows), [rows]);
  const podium = useMemo(() => rows.slice().sort((a, b) => b.total - a.total).slice(0, 3), [rows]);

  function sortBy(col) {
    setSort((s) => (s.col === col ? { col, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { col, dir: (col === 'total' || col === 'avg') ? 'desc' : 'asc' }));
  }
  function quickD1() {
    const y = getYesterdayDateStr();
    setExportStart(y); setExportEnd(y);
    setD1(true);
  }
  function triggerPrint() {
    flushSync(() => setPrintTs(new Date().toLocaleString('id-ID')));
    window.print();
  }

  const ctx = useMemo(() => ({
    showToast, email, setFileName: setFileLabel, onHourlyDone: () => setHourlyTick((n) => n + 1),
  }), [showToast, email]);

  function onPickPdvt(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) importPdvtFile(file, importDate, ctx);
  }
  function onPickRoster(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) importRosterFile(file, records, ctx);
  }

  async function resetData() {
    if (!isAdmin) { showToast('⛔ Reset Data cuma bisa dipakai oleh admin yang ditentukan.', 'err'); return; }
    const typed = window.prompt(
      '⚠️ RESET DATA\n\nIni akan MENGHAPUS PERMANEN semua data Performance Bagger di database online (BUKAN cuma bulan yang lagi dibuka):\n' +
      '• Data harian semua tanggal\n• Data per jam\n• Riwayat import\n\nTidak bisa di-undo.\n\nKetik RESET untuk lanjut:');
    if (typed === null) return;
    if (typed.trim() !== 'RESET') { showToast('Reset dibatalkan, kata konfirmasi gak sesuai.', 'info'); return; }
    setResetting(true);
    const updates = {};
    ['dailyRecords', 'hourlyRecords', 'hourlyCoverage', 'importLogs'].forEach((k) => { updates[FB_PB_ROOT + '/' + k] = null; });
    try {
      await multiUpdate(updates);
      setRecords({}); setDetailOps(null); setFileLabel(null);
      showToast('🗑️ Semua data berhasil direset.', 'ok');
      // catatan audit, best-effort (kalau rules nolak, reset tetap sukses)
      writeResetLog({ resetAt: new Date().toISOString(), resetBy: email || 'unknown' }).catch(() => {});
    } catch (err) {
      const denied = err && (err.code === 'PERMISSION_DENIED' || /permission_denied/i.test(err.message || ''));
      showToast(denied ? '⛔ Kamu gak punya izin buat reset data.' : '❌ Gagal reset: ' + err.message, 'err');
    } finally {
      setResetting(false);
    }
  }

  async function exportExcel() {
    const data = exportData(filtered, exportStart, exportEnd);
    if (!data.length) return showToast('Tidak ada data untuk diexport!', 'err');
    const XLSX = await import('xlsx');
    const sheet = data.map((r, i) => ({
      Rank: i + 1, Nama: r.name, OpsID: r.opsId, Agency: r.agency, Status: r.status,
      'Total Packed': r.total, 'Rata-Rata/Hari': r.avg, 'Hari Tercapai': `${r.achievedDays}/${r.days}`,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet), 'Performance Bagger');
    XLSX.writeFile(wb, `Performance_Bagger_${fileStamp()}.xlsx`);
    return undefined;
  }

  async function exportPdf() {
    const data = exportData(filtered, exportStart, exportEnd);
    if (!data.length) return showToast('Tidak ada data untuk diexport!', 'err');
    const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
    const doc = new jsPDF();
    doc.text('Laporan Performance Bagger - Palangka Raya DC', 14, 15);
    doc.setFontSize(10);
    doc.text(`Dicetak pada: ${new Date().toLocaleString('id-ID')}`, 14, 22);
    autoTable(doc, {
      startY: 28,
      head: [['Rank', 'Nama', 'OpsID', 'Agency', 'Status', 'Total Packed', 'Avg/Hari', 'Achieved']],
      body: data.map((r, i) => [i + 1, r.name, r.opsId, r.agency, r.status, r.total.toLocaleString('id-ID'), r.avg.toLocaleString('id-ID'), `${r.achievedDays}/${r.days}`]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [122, 18, 36] },
    });
    doc.save(`Performance_Bagger_${fileStamp()}.pdf`);
    return undefined;
  }

  const sortTh = (col, label, extra) => {
    const active = sort.col === col;
    return (
      <th onClick={() => sortBy(col)} data-col={col} className={active ? 'sort-active' : ''} {...extra}>
        {label} <i className={'fa-solid ' + (active ? (sort.dir === 'desc' ? 'fa-sort-down' : 'fa-sort-up') : 'fa-sort') + ' sort-icon'} />
      </th>
    );
  };

  const yest = getYesterdayDateStr();
  const idleLabel = t('pb.header.noImport');

  return (
    <>
      <div className="bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-100 h-full flex flex-col overflow-hidden transition-colors duration-200" id="pbContent">
        <div className="print-title text-center p-2">
          <h1 className="text-xl font-bold uppercase">Laporan Performance Bagger DC Palangka Raya</h1>
          <p className="text-xs">Dicetak Pada: <span>{printTs}</span></p>
        </div>

        {/* TOP HEADER */}
        <header className="bg-gradient-to-r from-shopee-dark via-shopee to-shopee-light text-white shadow-lg flex-shrink-0 z-30">
          <div className="max-w-full mx-auto px-4 py-2.5 flex justify-between items-center gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <button type="button" onClick={toggleSidebar} className="pbx-hbtn pbx-hbtn-ghost" style={{ width: 34, padding: 0, justifyContent: 'center' }} title="Buka Menu" aria-label="Buka Menu">
                <i className="fa-solid fa-bars text-base" />
              </button>
              <div className="pbx-logo"><i className="fa-solid fa-trophy text-white" /></div>
              <div>
                <h1 className="text-sm md:text-base font-black tracking-tight uppercase leading-none">{t('pb.header.title')}</h1>
                <p className="text-[10px] text-amber-100 font-medium opacity-90 mt-1">{t('pb.header.subtitle')}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" onClick={onToggleDark} className="pbx-hbtn pbx-hbtn-ghost" title="Ganti Mode Gelap/Terang">
                <i className={dark ? 'fa-solid fa-sun text-amber-400' : 'fa-solid fa-moon text-amber-300'} />
                <span className="hidden md:inline">{t('pb.header.mode')}</span>
              </button>
              <button type="button" onClick={triggerPrint} className="pbx-hbtn pbx-hbtn-ghost" title="Cetak Laporan">
                <i className="fa-solid fa-print" /><span className="hidden md:inline">{t('pb.header.print')}</span>
              </button>

              <span className="pbx-hsep" aria-hidden="true" />

              <input type="date" className="pbx-date" title="Pilih Tanggal Import PDVT" aria-label="Tanggal import PDVT" value={importDate} onChange={(e) => setImportDate(e.target.value)} />

              <label htmlFor="pbExcelFile" className="pbx-hbtn pbx-hbtn-amber" title="Import Data Packer PDVT">
                <i className="fa-solid fa-file-import" /> <span>{t('pb.header.importPdvt')}</span>
              </label>
              <input type="file" id="pbExcelFile" accept=".xlsx, .xls, .csv" className="hidden" onChange={onPickPdvt} />

              <label htmlFor="pbRosterFile" className="pbx-hbtn pbx-hbtn-sky" title="Import Data Roster (Auto-Fill Status)">
                <i className="fa-solid fa-calendar-days" /> <span>{t('pb.header.importRoster')}</span>
              </label>
              <input type="file" id="pbRosterFile" accept=".xlsx, .xls, .csv" className="hidden" onChange={onPickRoster} />

              <span className="pbx-import-status" role="status" title={fileLabel || idleLabel}>
                <i className={'pbx-import-dot' + (fileLabel ? ' on' : '')} aria-hidden="true" />
                <span>{fileLabel || idleLabel}</span>
              </span>

              <button type="button" onClick={() => { closeSidebar(); setLogOpen(true); }} className="pbx-hbtn pbx-hbtn-ghost" title={t('pb.log.title')} aria-label="Log Update">
                <i className="fa-solid fa-clock-rotate-left text-amber-300" /><span className="hidden md:inline">{t('pb.log.btn')}</span>
              </button>

              {isAdmin && <span className="pbx-hsep" aria-hidden="true" />}
              {isAdmin && (
                <button type="button" onClick={resetData} disabled={resetting} className="pbx-hbtn pbx-hbtn-danger" title="Hapus SEMUA data Performance Bagger (dashboard + database online)">
                  <i className="fa-solid fa-trash-can" /> Reset Data
                </button>
              )}
            </div>
          </div>
        </header>

        {/* MAIN CONTENT */}
        <main className="pbx-main flex-1 p-4 flex flex-col gap-4 overflow-y-auto custom-scrollbar">
          {/* Hall of Fame */}
          <section className="pbx-hof" role="button" tabIndex={0} aria-label="Buka statistik Top 20 operator" onClick={() => setStatsOpen(true)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setStatsOpen(true); } }}>
            <div className="flex items-center gap-3.5 shrink-0">
              <div className="pbx-hof-ico"><i className="fa-solid fa-crown" /></div>
              <div>
                <h3 className="pbx-hof-title">{t('pb.hof.title')}</h3>
                <p className="pbx-hof-sub">{t('pb.hof.subtitle')}</p>
                <p className="pbx-hof-hint"><i className="fa-solid fa-chart-column" /><span>{t('pb.hof.hint')}</span></p>
              </div>
            </div>
            <div className="pbx-pods">
              {!podium.length || podium[0].total === 0 ? <span className="text-xs text-slate-400 italic">{t('pb.hof.empty')}</span> : podium.map((item, idx) => (
                <div key={item.opsId} className={'pbx-pod pbx-pod-' + (idx + 1)}>
                  <span className={'pbx-medal pbx-m' + (idx + 1)}>{idx + 1}</span>
                  <div className="min-w-0">
                    <p className="pbx-pod-name" title={item.name}>{item.name}</p>
                    <p className="pbx-pod-pcs"><b>{fmt(item.total)}</b> {t('pb.unit.pcs')}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* SUMMARY CARDS */}
          <section className="pbx-kpis">
            <div className="pbx-card pbx-kpi">
              <div className="pbx-kpi-head"><span className="pbx-kpi-ico pbx-ico-indigo"><i className="fa-regular fa-calendar" /></span><span className="pbx-kpi-lbl">{t('pb.summary.month')}</span></div>
              <div className="pbx-kpi-body">
                <p id="pbSummaryMonth" className="hidden">{range.label}</p>
                <input type="month" className="pbx-month" aria-label="Pilih bulan" value={monthStr} onChange={(e) => setMonthStr(e.target.value || currentMonthRange().monthStr)} />
              </div>
            </div>
            <div className="pbx-card pbx-kpi">
              <div className="pbx-kpi-head"><span className="pbx-kpi-ico pbx-ico-sky"><i className="fa-regular fa-user" /></span><span className="pbx-kpi-lbl">{t('pb.summary.staff')}</span></div>
              <div className="pbx-kpi-body">
                <p className="pbx-kpi-val">{summary.withData + ' / ' + summary.total}</p>
                <div className="pbx-prog"><div className="pbx-prog-track"><i style={{ width: summary.staffPct + '%' }} /></div><span className="pbx-pct">{summary.staffPct + '%'}</span></div>
              </div>
            </div>
            <div className="pbx-card pbx-kpi">
              <div className="pbx-kpi-head"><span className="pbx-kpi-ico pbx-ico-emerald"><i className="fa-solid fa-chart-line" /></span><span className="pbx-kpi-lbl">{t('pb.summary.rate')}</span></div>
              <div className="pbx-kpi-body">
                <p className="pbx-kpi-val big pbx-rate">{summary.rate + '%'}</p>
                <span className="pbx-kpi-sub">{summary.totalDays > 0 ? t('pb.summary.rateDetail', { done: summary.totalAchieved, total: summary.totalDays }) : t('pb.table.noDataYet')}</span>
              </div>
            </div>
            <div className="pbx-card pbx-kpi">
              <div className="pbx-kpi-head"><span className="pbx-kpi-ico pbx-ico-violet"><i className="fa-solid fa-crown" /></span><span className="pbx-kpi-lbl">{t('pb.summary.top')}</span></div>
              <div className="pbx-kpi-body">
                <div className="pbx-top"><i className="fa-solid fa-crown" aria-hidden="true" /><p className="pbx-top-name">{summary.top ? summary.top.name + ' (' + fmt(summary.top.total) + ')' : '-'}</p></div>
              </div>
            </div>
            <div className="pbx-card pbx-kpi col-span-2 md:col-span-1">
              <div className="pbx-kpi-head"><span className="pbx-kpi-lbl">{t('pb.summary.agency')}</span></div>
              <div className="pbx-kpi-body">
                <div className="pbx-ag">
                  {Object.keys(agTotals).map((ag) => {
                    const val = agTotals[ag];
                    const grand = agTotals.MYROBIN + agTotals.UGBM + agTotals.IPI;
                    const maxVal = Math.max(agTotals.MYROBIN, agTotals.UGBM, agTotals.IPI, 1);
                    const widthPct = Math.max((val / maxVal) * 100, val > 0 ? 4 : 0);
                    const share = grand > 0 ? Math.round((val / grand) * 100) : 0;
                    return (
                      <div key={ag}>
                        <div className="pbx-ag-top">
                          <span className="pbx-ag-name"><i style={{ backgroundColor: AGENCY_COLORS[ag] }} />{ag}</span>
                          <span className="pbx-ag-val">{fmt(val) + ' ' + t('pb.unit.pcs') + ' · ' + share + '%'}</span>
                        </div>
                        <div className="pbx-prog-track"><i style={{ width: widthPct + '%', backgroundColor: AGENCY_COLORS[ag] }} /></div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* FILTER & ACTION BAR */}
          <section className="pbx-card pbx-filters">
            <div className="pbx-fgroup pbx-fgroup-main">
              <div className="pbx-search">
                <i className="fa-solid fa-magnifying-glass" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('pb.filter.searchPlaceholder')} aria-label="Cari nama atau OpsID" className="pbx-field" />
              </div>
              <select value={agency} onChange={(e) => setAgency(e.target.value)} className="pbx-field" aria-label="Filter agency">
                <option value="ALL" className="dark:bg-slate-800">{t('pb.filter.allAgency')}</option>
                {['MYROBIN', 'UGBM', 'IPI'].map((a) => <option key={a} value={a} className="dark:bg-slate-800">{a}</option>)}
              </select>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="pbx-field" aria-label="Filter status">
                <option value="ALL" className="dark:bg-slate-800">{t('pb.filter.allStatus')}</option>
                {Object.keys(ACHIEVEMENT_THRESHOLD).map((s) => <option key={s} value={s} className="dark:bg-slate-800">{statusLabel(s)}</option>)}
              </select>

              <span className="pbx-vsep" aria-hidden="true" />

              <button type="button" onClick={() => setD1((v) => !v)} aria-pressed={d1}
                className={'pbx-chip bg-indigo-100 hover:bg-indigo-200 border-indigo-300 text-indigo-800 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300' + (d1 ? ' pbx-on' : '')}>
                <i className="fa-solid fa-calendar-check text-indigo-600 dark:text-indigo-400" /><span>{t('pb.filter.quickViewD1')}</span>
              </button>
              <button type="button" onClick={() => setRedFlag((v) => !v)} aria-pressed={redFlag}
                className={'pbx-chip bg-rose-100 hover:bg-rose-200 border-rose-300 text-rose-700 dark:bg-rose-950/60 dark:border-rose-800 dark:text-rose-300' + (redFlag ? ' pbx-on' : '')}>
                <i className="fa-solid fa-triangle-exclamation text-rose-600 dark:text-rose-400" /><span>{t('pb.filter.redFlag')}</span>
              </button>
            </div>

            <div className="pbx-fgroup">
              <div className="pbx-range" title="Range ini cuma dipakai buat Excel/PDF export, bukan buat pindah bulan tabel utama">
                <i className="fa-regular fa-calendar" />
                <span className="pbx-range-lbl">{t('pb.filter.rangeExport')}</span>
                <input type="date" aria-label="Tanggal mulai export" value={exportStart} onChange={(e) => setExportStart(e.target.value)} />
                <span className="pbx-range-lbl">-</span>
                <input type="date" aria-label="Tanggal akhir export" value={exportEnd} onChange={(e) => setExportEnd(e.target.value)} />
              </div>
              <button type="button" onClick={quickD1} className="pbx-btn pbx-btn-quick" title="Set range filter ke Kemarin (D+1 View)">{t('pb.filter.quickD1Btn')}</button>

              <span className="pbx-vsep" aria-hidden="true" />

              <button type="button" onClick={exportExcel} className="pbx-btn pbx-btn-excel"><i className="fa-solid fa-file-excel" /> <span>{t('pb.export.excel')}</span></button>
              <button type="button" onClick={exportPdf} className="pbx-btn pbx-btn-pdf"><i className="fa-solid fa-file-pdf" /> <span>{t('pb.export.pdf')}</span></button>
            </div>
          </section>

          {/* TABLE */}
          <section className="pbx-card pbx-tablecard">
            <div className="overflow-auto custom-scrollbar flex-1">
              <table className="dynamic-table pbx-table">
                <thead>
                  <tr className="bg-shopee text-white">
                    <th className="pbx-rank">{t('pb.table.rank')}</th>
                    {sortTh('name', <span>{t('pb.table.name')}</span>)}
                    {sortTh('opsId', <span>{t('pb.table.opsId')}</span>)}
                    {sortTh('agency', <span>{t('pb.table.agency')}</span>)}
                    {sortTh('status', <span>{t('pb.table.status')}</span>)}
                    {sortTh('total', d1 ? <><span>{t('pb.table.d1Packed')}</span> ({yest})</> : <span>{t('pb.table.totalTarget')}</span>)}
                    {sortTh('avg', <span>{t('pb.table.avgDay')}</span>)}
                    <th>{t('pb.table.growthTrend')}</th>
                    <th className="pbx-chev" aria-hidden="true" />
                  </tr>
                </thead>
                <tbody>
                  {!filtered.length ? (
                    <tr className="pbx-empty-row"><td colSpan={9} className="pbx-empty">{t('pb.table.noMatch')}</td></tr>
                  ) : filtered.map((r, idx) => {
                    const achRate = r.days > 0 ? (r.achievedDays / r.days) : 1;
                    const isLow = r.days > 0 && achRate < 0.5;
                    const dailyTarget = targetOf(r.status);
                    const displayVolume = d1 ? r.d1Packed : r.total;
                    const targetMonthly = d1 ? dailyTarget : (dailyTarget * (r.days || 1));
                    const targetPct = Math.min(100, Math.round((displayVolume / targetMonthly) * 100));
                    const barCls = (d1 && r.d1Packed < dailyTarget) ? 'pbx-bar-low' : (targetPct >= 100 ? 'pbx-bar-ok' : (targetPct >= 90 ? 'pbx-bar-mid' : 'pbx-bar-low'));
                    const subtext = d1
                      ? (r.d1Packed >= dailyTarget ? ' ' + t('pb.table.achievedD1') : ' ' + t('pb.table.underD1'))
                      : (r.days > 0 ? t('pb.table.daysAchieved', { done: r.achievedDays, total: r.days }) : t('pb.table.noDataYet'));
                    const sm = statusMeta(r.status);
                    const spark = sparkline(r.dailyData);
                    return (
                      <tr key={r.opsId} className={isLow ? 'pbx-low' : ''} onClick={() => setDetailOps(r.opsId)}>
                        <td className="pbx-rank"><span className={'pbx-medal ' + (idx < 3 ? 'pbx-m' + (idx + 1) : 'pbx-medal-n')}>{idx + 1}</span></td>
                        <td>
                          <span className="pbx-name">{r.name}</span>
                          {r.isSpeedDemon && <span title={t('pb.badge.speedDemon')} className="ml-1 text-[11px] cursor-help">🚀</span>}
                          {r.days >= 3 && r.achievedDays === r.days && <span title={t('pb.badge.mostConsistent')} className="ml-1 text-[11px] cursor-help">🛡️</span>}
                          {r.overStreak >= 3 && <span title={t('pb.badge.onFire')} className="ml-1 text-[11px] cursor-help">🔥</span>}
                          {r.underStreak >= 3 && <span title={t('pb.badge.underTargetWarn', { n: r.underStreak })} className="ml-1 text-[11px] cursor-help">⚠️</span>}
                        </td>
                        <td className="pbx-ops">{r.opsId}</td>
                        <td>{r.agency}</td>
                        <td><span className={'pbx-st ' + sm.cls}><i className={'fa-solid ' + sm.icon} />{statusLabel(r.status)}</span></td>
                        <td className="pbx-tt">
                          <div className="pbx-tt-top">
                            <button type="button" onClick={(e) => { e.stopPropagation(); setDetailOps(r.opsId); }} className="pbx-tt-val">{fmt(displayVolume)}</button>
                            <span className="pbx-tt-of">{'/ ' + fmt(targetMonthly)}</span>
                          </div>
                          <div className="pbx-bar-row"><div className="pbx-bar"><i className={barCls} style={{ width: targetPct + '%' }} /></div><span className="pbx-pct">{targetPct + '%'}</span></div>
                          <div className="pbx-sub">{subtext}</div>
                        </td>
                        <td className="pbx-avg">{fmt(r.avg) + t('pb.table.perDay')}</td>
                        <td>
                          <div className="pbx-trend">
                            {r.growth > 0 ? <span className="pbx-gr pbx-up"><i className="fa-solid fa-arrow-up" />{r.growth + '%'}</span>
                              : r.growth < 0 ? <span className="pbx-gr pbx-down"><i className="fa-solid fa-arrow-down" />{Math.abs(r.growth) + '%'}</span>
                                : <span className="pbx-gr pbx-flat">&ndash;</span>}
                            {spark ? (
                              <svg width={spark.width} height={spark.height} className="inline-block">
                                <polyline fill="none" stroke={spark.color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" points={spark.points} />
                              </svg>
                            ) : <span className="text-slate-300 text-[9px]">-</span>}
                          </div>
                        </td>
                        <td className="pbx-chev"><i className="fa-solid fa-chevron-right text-[10px]" /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      </div>

      {detailOps && (
        <DetailModal opsId={detailOps} agg={agg} records={records} monthStr={monthStr} refreshKey={hourlyTick} dark={dark} lang={lang} t={t}
          names={names} statusLabel={statusLabel} formatTanggalId={formatTanggalId} onClose={() => setDetailOps(null)} />
      )}
      <StatsModal open={statsOpen} onClose={() => setStatsOpen(false)} records={records} agg={agg} monthLabel={range.label} t={t} names={names}
        statusLabel={statusLabel} formatTanggalId={formatTanggalId} onPickOperator={(ops) => { setStatsOpen(false); setDetailOps(ops); }} />
      <LogModal open={logOpen} onClose={() => setLogOpen(false)} t={t} lang={lang} names={names} canDelete={isAdmin} showToast={showToast} />
    </>
  );
}

export default function PerformanceBaggerModule() {
  const [dark, setDark] = useState(initialDark);
  const toggleDark = useCallback(() => {
    setDark((d) => {
      const next = !d;
      try { localStorage.setItem('theme', next ? 'dark' : 'light'); } catch { /* abaikan */ }
      return next;
    });
  }, []);
  // Mode gelap per-modul: kelas "dark" dipasang di wrapper modul ini (bukan di <html>), jadi tidak menular ke modul lain.
  return (
    <ModuleLayout moduleKey="performance-bagger" dict={dict} className={'mod-performance-bagger' + (dark ? ' dark' : '')}
      hideHamburger feedback={{ taggable: false, focusOnOpen: false }}>
      <PbPage dark={dark} onToggleDark={toggleDark} />
    </ModuleLayout>
  );
}
