import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ModuleLayout from '../../shared/components/ModuleLayout.jsx';
import { useToast } from '../../shared/components/ToastProvider.jsx';
import { useShell } from '../../shared/context/ShellContext.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useI18n, useT } from '../../shared/i18n/I18nProvider.jsx';
import dict from './i18n.json';
import { applyJourneyFilter, processRows } from './data.js';
import { buildReceivers, buildTop5, computeExecutive, computeKpis, computeRouteVolumes, loadSettings } from './aggregate.js';
import { appendSnapshot, buildSnapshot, prevSnapshot, readHistory, writeHistory } from './history.js';
import { buildFallbackRoutes, buildRoutesFromSchedule, routeHasHub } from './routes.js';
import { computePackerBoard, matchByAging, packerLabel } from './packer.js';
import { deleteLog, pushImport, subscribeLatestImport, subscribeLogs } from './db.js';
import { exportGridXlsx, readExcelRows } from './excel.js';
import { useNow, useSchedule } from './hooks.js';
import Header from './Header.jsx';
import ExecSummary from './ExecSummary.jsx';
import Kpi from './Kpi.jsx';
import Grids from './Grids.jsx';
import Occupancy from './Occupancy.jsx';
import PackerSection from './PackerSection.jsx';
import ScheduleSection from './ScheduleSection.jsx';
import { ScheduleHistoryModal, useScheduleBackup } from './ScheduleHistory.jsx';
import { DestModal, LogModal, RouteModal, ToModal } from './Modals.jsx';
import './tailwind.css';
import './outbound.css';
import './frame.css';

function initialDark() {
  try { return localStorage.getItem('theme') === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches); } catch { return false; }
}

const INITIAL_GRID = { term: '', sortField: 'total', sortDir: 'desc', pageSize: 100, page: 1 };

export default function OutboundModule() {
  const t = useT(dict);
  const { lang } = useI18n();
  const showToast = useToast();
  const { email, user } = useAuth();
  const { activeTab, submenuReq } = useShell();
  const active = activeTab === 'outbound';

  const [dark, setDark] = useState(initialDark);
  const [journey, setJourney] = useState('ALL');
  const [rawRows, setRawRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [fileName, setFileName] = useState(null);
  const [history, setHistory] = useState(() => readHistory(localStorage));
  const [logs, setLogs] = useState(null);
  const [grid, setGrid] = useState(INITIAL_GRID);
  const [occ, setOcc] = useState({ filter: 'all', sort: 'total', query: '' });
  const [packerShowAll, setPackerShowAll] = useState(false);
  const [section, setSection] = useState('aging');
  const [toData, setToData] = useState(null);        // { title, agingType, matches }
  const [destModal, setDestModal] = useState(null);  // { name, fromRoute }
  const [routeModal, setRouteModal] = useState(null); // label rute
  const [logOpen, setLogOpen] = useState(false);
  const [histOpen, setHistOpen] = useState(false);

  const settings = useMemo(() => loadSettings(localStorage), []);
  const sched = useSchedule();
  const now = useNow(30000);
  const backup = useScheduleBackup(sched.rows, {
    by: (user && (user.displayName || user.email)) || 'user',
    onChange: (e) => showToast('📅 ' + t('ob.hist.toastChange', { a: e.summary.added, r: e.summary.removed, c: e.summary.changed }), 'info'),
  });
  const mainRef = useRef(null), searchRef = useRef(null), claimRef = useRef(null);
  const unassigned = t('ob.packer.unassigned');

  // ===== Sinkron Firebase (modul baru di-mount setelah login) =====
  useEffect(() => {
    const sub = subscribeLatestImport({ onMeta: (m) => { setMeta(m); setFileName(m.fileName || '-'); }, onRows: setRawRows });
    claimRef.current = sub.claim;
    const unLogs = subscribeLogs(setLogs);
    return () => { sub.unsub(); unLogs(); };
  }, []);

  // ===== Turunan data =====
  const filtered = useMemo(() => applyJourneyFilter(rawRows, journey), [rawRows, journey]);
  const kpis = useMemo(() => computeKpis(filtered), [filtered]);
  const { sorted: receivers, criticalParcels } = useMemo(() => buildReceivers(filtered, settings), [filtered, settings]);
  const routes = useMemo(() => buildRoutesFromSchedule(sched.rows) || buildFallbackRoutes(), [sched.rows]);
  const routeData = useMemo(() => computeRouteVolumes(filtered, routes), [filtered, routes]);
  const top5 = useMemo(() => buildTop5(routeData.routeVolumes, routeData.outerSorted, settings), [routeData, settings]);
  const prev = useMemo(() => prevSnapshot(history), [history]);
  const exec = useMemo(() => computeExecutive({ filtered, total: filtered.length, criticalParcels, top5, prev, settings, unassignedLabel: unassigned }), [filtered, criticalParcels, top5, prev, settings, unassigned]);
  const board = useMemo(() => computePackerBoard(filtered, unassigned, packerShowAll), [filtered, unassigned, packerShowAll]);

  // ===== Import Excel =====
  const importFile = useCallback(async (file) => {
    setFileName(file.name);
    try {
      const rows = processRows(await readExcelRows(file));
      setRawRows(rows);
      const nextHist = appendSnapshot(history, buildSnapshot(rows, settings.maxStaging));
      writeHistory(localStorage, nextHist);
      setHistory(nextHist);
      pushImport(rows, file.name, email, claimRef.current).catch((e) => { console.error('Gagal sync import ke Firebase:', e); showToast('⚠️ ' + t('toast.err.notConnected'), 'info'); });
    } catch (e) {
      console.error('Gagal baca file import:', e);
      showToast('❌ ' + (e.message || e), 'err');
    }
  }, [history, settings, email, showToast, t]);

  async function onDeleteLog(log) {
    if (!window.confirm(t('ob.log.confirmDelete', { f: log.fileName }))) return;
    try {
      if (await deleteLog(log)) { setRawRows([]); setMeta(null); setFileName(null); }
    } catch (e) { showToast('❌ ' + t('toast.err.deleteLog') + ' ' + e.message, 'err'); }
  }

  // ===== Modal =====
  const openTo = useCallback((kind, name, type) => {
    let items;
    if (kind === 'hub') items = filtered.filter((d) => d.receiverName === name);
    else if (kind === 'route') { const r = routes.find((x) => x.label === name); if (!r) return; items = filtered.filter((d) => routeHasHub(r, d.receiverName)); }
    else items = filtered.filter((d) => packerLabel(d, unassigned) === name);
    const matches = matchByAging(items, type, kind);
    if (!matches.length) return;
    setToData({ title: name, agingType: type === 'd5' && kind !== 'packer' ? 'd5plus' : type, matches });
  }, [filtered, routes, unassigned]);
  const closeAll = useCallback(() => { setToData(null); setDestModal(null); setRouteModal(null); setLogOpen(false); setHistOpen(false); }, []);

  // Esc tutup modal; Ctrl/Cmd+F fokus ke kolom cari grid (hanya saat tab Outbound aktif)
  useEffect(() => {
    if (!active) return undefined;
    function onKey(e) {
      if (e.key === 'Escape' || e.key === 'Esc') closeAll();
      if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F') && searchRef.current) {
        e.preventDefault(); searchRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' }); searchRef.current.focus(); searchRef.current.select();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, closeAll]);

  // ===== Lompat section Aging / Occupancy =====
  const jump = useCallback((which) => {
    const main = mainRef.current;
    setSection(which);
    if (!main) return;
    if (which === 'occupancy') {
      const sec = main.querySelector('#occupancySection');
      if (sec) main.scrollTo({ top: Math.max(main.scrollTop + sec.getBoundingClientRect().top - main.getBoundingClientRect().top - 8, 0), behavior: 'smooth' });
    } else main.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);
  useEffect(() => {
    if (submenuReq && submenuReq.tab === 'outbound') jump(submenuReq.submenu === 'occupancy' ? 'occupancy' : 'aging');
  }, [submenuReq, jump]);
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return undefined;
    let ticking = false;
    function onScroll() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const sec = main.querySelector('#occupancySection');
        if (!sec) return;
        const top = sec.getBoundingClientRect().top - main.getBoundingClientRect().top;
        const atBottom = main.scrollTop + main.clientHeight >= main.scrollHeight - 4;
        setSection(top <= main.clientHeight * 0.35 || atBottom ? 'occupancy' : 'aging');
      });
    }
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => main.removeEventListener('scroll', onScroll);
  }, []);

  function toggleDark() {
    setDark((d) => {
      const next = !d;
      try { localStorage.setItem('theme', next ? 'dark' : 'light'); } catch { /* abaikan */ }
      return next;
    });
  }

  async function onExport(rows) {
    if (!rows.length) { showToast(t('toast.err.noExportData'), 'info'); return; }
    await exportGridXlsx(rows);
  }

  const submenu = [{ id: 'obMenuAging', tab: 'aging', icon: '📦', labelKey: 'link.outbound', active: true, onClick: () => jump('aging') }];

  return (
    <ModuleLayout moduleKey="outbound" dict={dict} className={'mod-outbound' + (dark ? ' dark' : '')} frameClassName="mod-ob-frame" hideHamburger submenu={submenu}>
      <div className="bg-slate-100 text-slate-800 dark:bg-[#090d16] dark:text-slate-100 h-full flex flex-col overflow-hidden transition-colors duration-200">
        <Header t={t} dark={dark} onToggleDark={toggleDark} journey={journey} onJourney={setJourney} section={section} onJump={jump}
          onImportFile={importFile} fileName={fileName} meta={meta} onOpenLog={() => setLogOpen(true)} />
        <main ref={mainRef} className="flex-1 p-3 flex flex-col gap-3 overflow-y-auto custom-scrollbar">
          <ExecSummary t={t} exec={exec} />
          <section id="agingSection" className="flex flex-col gap-3">
            <Kpi t={t} lang={lang} kpis={kpis} prev={prev} />
            <Grids ref={searchRef} t={t} receivers={receivers} grid={grid} onGrid={setGrid} onShowTo={(name, type) => openTo('hub', name, type)} onExport={onExport} />
          </section>
          <Occupancy t={t} routeData={routeData} top5={top5} settings={settings} schedRows={sched.rows} routes={routes} now={now} occ={occ} onOcc={setOcc}
            onRoute={setRouteModal} onRouteTo={(label, type) => openTo('route', label, type)} onDest={(name) => setDestModal({ name, fromRoute: null })} />
          <ScheduleSection t={t} sched={sched} backup={backup} onOpenHistory={() => setHistOpen(true)} />
          <PackerSection t={t} board={board} filtered={filtered} history={history} dark={dark} showAll={packerShowAll}
            onShowAll={() => setPackerShowAll((v) => !v)} onPackerTo={(name, type) => openTo('packer', name, type)} />
        </main>

        <ToModal data={toData} t={t} onClose={() => setToData(null)} />
        <RouteModal label={routeModal} routes={routes} filtered={filtered} settings={settings} t={t} onClose={() => setRouteModal(null)}
          onHub={(name) => { const r = routeModal; setRouteModal(null); setDestModal({ name, fromRoute: r }); }} />
        <DestModal name={destModal && destModal.name} fromRoute={destModal && destModal.fromRoute} filtered={filtered} settings={settings} history={history} dark={dark} t={t}
          onClose={() => setDestModal(null)} onBack={() => { const r = destModal.fromRoute; setDestModal(null); setRouteModal(r); }} />
        <ScheduleHistoryModal open={histOpen} onClose={() => setHistOpen(false)} t={t} backup={backup} showToast={showToast} />
        <LogModal open={logOpen} logs={logs} onDelete={onDeleteLog} t={t} onClose={() => setLogOpen(false)} />
      </div>
    </ModuleLayout>
  );
}
