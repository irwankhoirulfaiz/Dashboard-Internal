import { useMemo, useState } from 'react';
import { computeDestinationStats, getAgingStatus, getOccupancyLevel } from './aggregate.js';
import { ChartCanvas, agingChartConfig } from './charts.jsx';
import { formatDateTime, formatDateTimeShort } from './data.js';
import { getDestinationHistory } from './history.js';
import {
  TO_TYPE_RANK, agingBorderClass, agingLabelFromDays, agingPillClass, buildToRows, modalAgingTypeLabel, packTimeInfo, splitOperator, toModalSummary, visibleToRows,
} from './packer.js';
import { getSortCode } from './sortCodes.js';
import { CloseFooter, ModalHeader, ModalShell, ToTypeBadge, nf } from './ui.jsx';

function useFlash() {
  const [on, setOn] = useState(null);
  return [on, (k) => { setOn(k); setTimeout(() => setOn(null), 2000); }];
}

// ===== Daftar TO (klik angka aging di grid / rute / packer) =====
export function ToModal({ data, t, onClose }) {
  const [term, setTerm] = useState(''), [sort, setSort] = useState('oldest');
  const [flash, setFlash] = useFlash();
  const [copied, setCopied] = useState(null);
  const all = useMemo(() => (data ? buildToRows(data.matches) : []), [data]);
  if (!data) return null;
  const rows = visibleToRows(all, term, sort);
  const sum = toModalSummary(all, data.matches);
  const repDays = { d0: 0, d1: 1, d2: 2, d3: 3, d4: 4 }[data.agingType];
  const copy = (text, key) => navigator.clipboard.writeText(text).then(() => setFlash(key));
  const copyOne = (toNo) => navigator.clipboard.writeText(toNo).then(() => { setCopied(toNo); setTimeout(() => setCopied(null), 1200); });
  const copyTable = () => rows.length && copy(['TO Number\tTO Type\tParcel\tAging\tOperator\tComplete Time'].concat(rows.map((r) => [r.toNo, r.toType, r.parcelCount, agingLabelFromDays(r.agingDays), r.lastPacker, r.completeTimeStr].join('\t'))).join('\n'), 'table');
  const stat = (label, val) => <div className="flex items-baseline gap-1.5"><span className="text-xs text-slate-500 dark:text-slate-400">{label}</span><span className="text-lg font-black text-slate-800 dark:text-slate-100">{val}</span></div>;
  return (
    <ModalShell open onClose={onClose} maxW="max-w-6xl">
      <div className="bg-slate-900 text-white px-5 py-4 flex justify-between items-start gap-3 border-b dark:border-slate-800 rounded-t-2xl">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="font-extrabold text-lg tracking-wide truncate">{data.title}</h3>
            <span className={'text-xs font-extrabold px-2.5 py-0.5 rounded-full border ' + agingPillClass(repDays === undefined ? 5 : repDays)}>{modalAgingTypeLabel(data.agingType)}</span>
          </div>
          <p className="text-xs text-slate-400 mt-1">{nf(data.matches.length)} parcel dalam {all.length} nomor TO</p>
        </div>
        <button type="button" onClick={onClose} title="Tutup (Esc)" className="text-slate-400 hover:text-white transition-all text-2xl leading-none w-9 h-9 rounded-lg hover:bg-slate-800 shrink-0">&times;</button>
      </div>
      <div className="px-5 py-3 flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {stat('Total TO', sum.totalTo)}{stat('Total Parcel', nf(sum.parcels))}{stat('Operator', sum.operators)}{stat('Terlama', agingLabelFromDays(sum.oldest))}
        <div className="flex items-center gap-2 flex-wrap">
          {Object.keys(sum.typeParcels).sort((a, b) => TO_TYPE_RANK[a] - TO_TYPE_RANK[b]).map((k) => <span key={k} className="inline-flex items-center gap-1"><ToTypeBadge type={k} t={t} /><b className="text-sm text-slate-700 dark:text-slate-200">{sum.typeParcels[k]}</b></span>)}
        </div>
      </div>
      <div className="px-5 py-2.5 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between gap-3 flex-wrap border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 flex-1 min-w-[280px]">
          <div className="relative flex-1 max-w-sm">
            <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
            <input type="text" autoComplete="off" autoFocus value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Cari nomor TO atau operator..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-sans focus:outline-none focus:ring-2 focus:ring-amber-400" />
          </div>
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-sans focus:outline-none focus:ring-2 focus:ring-amber-400">
            <option value="oldest">Urut: Terlama dulu</option><option value="parcel">Urut: Parcel terbanyak</option><option value="operator">Urut: Operator A–Z</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-slate-500 dark:text-slate-400 mr-1">{rows.length === all.length ? rows.length + ' TO' : rows.length + ' dari ' + all.length + ' TO'}</span>
          <button type="button" onClick={() => rows.length && copy(rows.map((r) => r.toNo).join('\n'), 'to')} className="bg-slate-800 hover:bg-slate-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition shadow-sm border border-slate-700"><i className="fa-solid fa-copy" /> <span>{flash === 'to' ? t('ob.to.copySuccess') : t('ob.to.copyUnique')}</span></button>
          <button type="button" onClick={copyTable} title="Salin sebagai tabel (bisa langsung paste ke Excel)" className="bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 border border-slate-300 dark:border-slate-700 transition"><i className="fa-solid fa-table" /> <span>{flash === 'table' ? t('ob.to.copySuccess') : 'Copy Tabel'}</span></button>
        </div>
      </div>
      <div className="px-5 py-2 bg-slate-100 dark:bg-slate-800/80 text-xs font-bold text-slate-600 dark:text-slate-300 grid grid-cols-12 gap-3 border-b dark:border-slate-700">
        <span className="col-span-3 text-left">NOMOR TO</span><span className="col-span-2 text-center">TIPE</span><span className="col-span-1 text-center">PARCEL</span>
        <span className="col-span-1 text-center">AGING</span><span className="col-span-3 text-left">OPERATOR</span><span className="col-span-2 text-right">SELESAI PACK</span>
      </div>
      <div className="px-3 py-1 overflow-y-auto custom-scrollbar flex-1 bg-white dark:bg-slate-900 font-sans divide-y divide-slate-100 dark:divide-slate-800">
        {rows.length === 0 ? <div className="py-12 text-center text-sm text-slate-400 dark:text-slate-500"><i className="fa-regular fa-face-frown-open text-3xl mb-2 block" />Tidak ada TO atau operator yang cocok dengan pencarian.</div> : rows.map((item, i) => {
          const op = splitOperator(item.lastPacker), pt = packTimeInfo(item.completeTimeStr);
          return (
            <div key={item.toNo + i} className={'grid grid-cols-12 gap-3 px-2 py-2.5 items-center border-l-[3px] hover:bg-slate-50 dark:hover:bg-slate-800/70 transition ' + agingBorderClass(item.agingDays)}>
              <div className="col-span-3 flex items-center min-w-0 gap-2">
                <span className="text-slate-400 dark:text-slate-500 text-xs w-6 shrink-0 text-right">{i + 1}</span>
                <button type="button" onClick={() => copyOne(item.toNo)} title="Klik untuk menyalin" className="group flex items-center gap-2 min-w-0 font-mono text-sm font-semibold text-slate-800 dark:text-slate-100 hover:text-amber-600 dark:hover:text-amber-400">
                  <span className="truncate">{item.toNo}</span>
                  <i className={copied === item.toNo ? 'fa-solid fa-check text-emerald-500 text-xs' : 'fa-regular fa-copy text-slate-300 group-hover:text-slate-500 dark:group-hover:text-slate-300 text-xs'} />
                </button>
              </div>
              <div className="col-span-2 text-center"><ToTypeBadge type={item.toType} t={t} /></div>
              <div className="col-span-1 text-center font-bold text-sm text-slate-700 dark:text-slate-200">{item.parcelCount}</div>
              <div className="col-span-1 text-center"><span className={'text-xs font-extrabold px-2 py-0.5 rounded-full border ' + agingPillClass(item.agingDays)}>{agingLabelFromDays(item.agingDays)}</span></div>
              <div className="col-span-3 min-w-0">
                {!item.lastPacker || item.lastPacker === '-' ? <span className="text-slate-400">N/A</span> : !op.id
                  ? <div className="font-semibold text-sm text-slate-800 dark:text-slate-100 truncate" title={item.lastPacker}>{item.lastPacker}</div>
                  : <div className="leading-tight min-w-0"><div className="font-bold text-sm text-slate-800 dark:text-slate-100 truncate" title={op.name}>{op.name}</div><div className="font-mono text-xs text-slate-400 dark:text-slate-500">{op.id}</div></div>}
              </div>
              <div className="col-span-2 text-right">{pt ? <div className="leading-tight"><div className={'font-mono text-sm font-bold ' + pt.tone}>{pt.time}</div><div className="text-[11px] text-slate-500 dark:text-slate-400">{pt.date}</div><div className={'text-[11px] font-semibold ' + pt.tone}>{pt.rel}</div></div> : <span className="text-slate-400">-</span>}</div>
            </div>
          );
        })}
      </div>
      <div className="bg-slate-50 dark:bg-slate-900 px-5 py-2.5 border-t dark:border-slate-800 flex items-center justify-between rounded-b-2xl">
        <span className="text-xs text-slate-400 dark:text-slate-500 font-sans"><i className="fa-regular fa-hand-pointer mr-1" />Klik nomor TO untuk menyalin &middot; Esc untuk menutup</span>
        <button type="button" onClick={onClose} className="bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold px-5 py-1.5 rounded-lg text-sm transition">{t('ob.btn.close')}</button>
      </div>
    </ModalShell>
  );
}

// ===== Detail satu destination =====
export function DestModal({ name, fromRoute, filtered, settings, history, dark, t, onClose, onBack }) {
  const stats = useMemo(() => (name ? computeDestinationStats(filtered, name, settings, t('ob.packer.unassigned')) : null), [name, filtered, settings, t]);
  const cfg = useMemo(() => (stats ? agingChartConfig([stats.d0, stats.d1, stats.d2, stats.d3, stats.d4, stats.d5, stats.d6, stats.dMore], dark, { small: true }) : null), [stats, dark]);
  if (!name) return null;
  const lvl = getOccupancyLevel(stats.occupancyPct);
  const lv = { critical: ['bg-rose-600', 'fa-solid fa-triangle-exclamation', 'ob.badge.penuh', 'text-rose-500', 'bg-rose-600'], warn: ['bg-amber-400 text-slate-950', 'fa-regular fa-clock', 'ob.badge.warn', 'text-amber-500', 'bg-amber-400'], safe: ['bg-emerald-500', 'fa-solid fa-circle-check', 'ob.badge.aman', 'text-emerald-500', 'bg-emerald-500'] }[lvl];
  const packers = Object.entries(stats.packerMap).sort((a, b) => b[1] - a[1]);
  const hist = getDestinationHistory(history, name, 8);
  const head = (icon, text) => <div className="p-2 px-3 bg-slate-800 dark:bg-slate-950 font-bold text-white flex items-center gap-2 text-[11px] flex-shrink-0"><i className={'fa-solid ' + icon + ' text-amber-400 text-xs'} /> {text}</div>;
  const box = 'bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col';
  const stat = 'bg-slate-50 dark:bg-slate-800/60 rounded-xl p-2.5 border border-slate-200/80 dark:border-slate-800';
  return (
    <ModalShell open onClose={onClose} maxW="max-w-4xl" className="overflow-hidden">
      <ModalHeader icon="fa-location-dot" onClose={onClose}
        title={<div className="flex items-center gap-2 min-w-0"><h3 className="font-extrabold text-sm tracking-wide truncate">{name}</h3><span className={'text-[9px] font-extrabold px-2 py-0.5 rounded-full text-white inline-flex items-center gap-1 shrink-0 ' + lv[0]}><i className={lv[1]} />{t(lv[2])}</span></div>}
        subtitle={<p className="text-[10px] text-slate-400 mt-0.5">{t('ob.dest.sortCode', { code: getSortCode(name) })}</p>}>
        {fromRoute && <button type="button" onClick={onBack} className="text-slate-300 hover:text-white transition-all text-[10px] font-bold px-2.5 py-1.5 rounded-lg hover:bg-slate-800 border border-slate-700 inline-flex items-center gap-1.5"><i className="fa-solid fa-arrow-left text-[9px]" /> {t('ob.btn.previous')}</button>}
      </ModalHeader>
      <div className="overflow-y-auto custom-scrollbar flex-1 bg-white dark:bg-slate-900 p-3 space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <div className={stat}><p className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wide">{t('ob.dest.totalParcel')}</p><p className="text-base font-black text-slate-800 dark:text-slate-100 font-mono mt-0.5">{nf(stats.total)} Parcel</p></div>
          <div className={stat}>
            <div className="flex justify-between items-center mb-1"><p className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wide">{t('ob.dest.occupancy')}</p><span className={'text-[10px] font-extrabold ' + lv[3]}>{stats.occupancyPct.toFixed(1)}%</span></div>
            <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden"><div className={'h-full rounded-full transition-all duration-500 ' + lv[4]} style={{ width: Math.min(stats.occupancyPct, 100) + '%' }} /></div>
          </div>
          <div className={stat}><p className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wide">{t('ob.dest.lastPacked')}</p><p className="text-xs font-black text-slate-800 dark:text-slate-100 font-mono mt-0.5">{stats.lastPackedDate ? formatDateTime(stats.lastPackedDate) : t('ob.emptyNoData')}</p></div>
        </div>
        <div className={box}>{head('fa-chart-column', t('ob.dest.agingChartTitle'))}<div className="p-2 h-[150px] relative"><ChartCanvas config={cfg} /></div></div>
        <div className="grid grid-cols-2 gap-3">
          <div className={box}>{head('fa-user-gear', t('ob.dest.packerHeldTitle'))}
            <div className="max-h-[180px] overflow-y-auto custom-scrollbar">{packers.length ? packers.map(([n, c]) => (
              <div key={n} className="flex justify-between items-center py-1.5 px-3 border-b border-slate-100 dark:border-slate-800 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"><span className="font-sans font-semibold text-slate-700 dark:text-slate-200 truncate pr-2">{n}</span><span className="font-mono font-bold text-slate-500 dark:text-slate-400 shrink-0">{t('ob.dest.pcsUnit', { n: nf(c) })}</span></div>
            )) : <div className="text-center text-slate-400 dark:text-slate-500 py-4 text-[11px] font-sans">{t('ob.dest.noPackerData')}</div>}</div>
          </div>
          <div className={box}>{head('fa-timeline', t('ob.dest.historicalTrend'))}
            <div className="max-h-[180px] overflow-y-auto custom-scrollbar">{hist.length === 0 ? <div className="text-center text-slate-400 dark:text-slate-500 py-4 text-[11px] font-sans px-2">{t('ob.dest.noHistory')}</div> : (<>
              <div className="grid grid-cols-4 gap-1 py-1 px-3 bg-slate-100 dark:bg-slate-800/80 text-[9px] font-bold text-slate-600 dark:text-slate-300 sticky top-0"><span>{t('ob.dest.trendSnapshot')}</span><span className="text-center">{t('ob.dest.trendTotal')}</span><span className="text-center">{t('ob.dest.trendD4')}</span><span className="text-center">{t('ob.dest.trendTrendD4')}</span></div>
              {hist.map((h, i) => {
                const d = i > 0 ? h.dMore - hist[i - 1].dMore : null;
                return (
                  <div key={i} className="grid grid-cols-4 gap-1 py-1.5 px-3 border-b border-slate-100 dark:border-slate-800 text-[10px] items-center hover:bg-slate-50 dark:hover:bg-slate-800/60 transition">
                    <span className="font-mono text-slate-500 dark:text-slate-400 truncate" title={h.dateLabel}>{h.dateLabel}</span>
                    <span className="text-center font-bold text-slate-700 dark:text-slate-200">{nf(h.total)}</span>
                    <span className="text-center font-bold text-rose-600 dark:text-rose-400">{nf(h.dMore)}</span>
                    <span className="text-center">{d === null ? <span className="text-slate-400">-</span> : d > 0 ? <span className="text-rose-500 font-bold"><i className="fa-solid fa-arrow-up" /> +{d}</span> : d < 0 ? <span className="text-emerald-500 font-bold"><i className="fa-solid fa-arrow-down" /> {d}</span> : <span className="text-slate-400 font-bold">=</span>}</span>
                  </div>
                );
              })}</>)}</div>
          </div>
        </div>
      </div>
      <CloseFooter onClose={onClose} t={t} />
    </ModalShell>
  );
}

// ===== Breakdown per hub dalam satu rute =====
export function RouteModal({ label, routes, filtered, settings, t, onClose, onHub }) {
  const route = label ? routes.find((r) => r.label === label) : null;
  const hubStats = useMemo(() => (route ? route.hubs.map((h) => computeDestinationStats(filtered, h, settings, '')).filter((s) => s.total > 0).sort((a, b) => b.total - a.total) : []), [route, filtered, settings]);
  if (!route) return null;
  const total = hubStats.reduce((s, x) => s + x.total, 0);
  return (
    <ModalShell open onClose={onClose} maxW="max-w-2xl" className="overflow-hidden">
      <ModalHeader icon="fa-route" onClose={onClose}
        title={<h3 className="font-extrabold text-sm tracking-wide truncate">{label}</h3>}
        subtitle={<p className="text-[10px] text-slate-400 mt-0.5">{t('ob.route.hubActiveParcel', { h: hubStats.length, n: nf(total) })}</p>} />
      <div className="overflow-y-auto custom-scrollbar flex-1 bg-white dark:bg-slate-900 p-3 space-y-2">
        <p className="text-[10px] text-slate-500 dark:text-slate-400 font-sans px-0.5">{t('ob.route.clickForHub')}</p>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="grid grid-cols-12 gap-1 px-3 py-1.5 bg-slate-800 dark:bg-slate-950 text-white text-[10px] font-bold sticky top-0 z-10">
            <span className="col-span-1">{t('ob.th.no')}</span><span className="col-span-5">{t('ob.th.namaHub')}</span><span className="col-span-2 text-center">{t('ob.th.total')}</span><span className="col-span-2 text-center">{t('ob.th.status')}</span><span className="col-span-2 text-right">{t('ob.th.action')}</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 font-mono text-[11px]">
            {hubStats.length === 0 ? <div className="text-center text-slate-400 dark:text-slate-500 py-6 font-sans">{t('ob.route.emptyHub')}</div> : hubStats.map((s, i) => {
              const st = getAgingStatus(s);
              return (
                <div key={s.name} className="grid grid-cols-12 gap-1 px-3 py-2 items-center hover:bg-slate-50 dark:hover:bg-slate-800/60 transition">
                  <span className="col-span-1 text-slate-400 dark:text-slate-500">{i + 1}</span>
                  <span className="col-span-5 font-sans font-semibold text-slate-800 dark:text-slate-100 truncate" title={s.name}>{s.name}</span>
                  <span className="col-span-2 text-center font-bold text-shopee dark:text-orange-400">{nf(s.total)}</span>
                  <span className="col-span-2 text-center"><span className={'inline-flex items-center gap-1 text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ' + st.cls}><i className={st.icon} />{st.label}</span></span>
                  <span className="col-span-2 text-right"><button type="button" onClick={() => onHub(s.name)} className="text-[9px] font-bold px-2 py-1 rounded-lg bg-slate-800 dark:bg-slate-700 text-white hover:bg-shopee dark:hover:bg-shopee transition">{t('ob.btn.detail')}</button></span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <CloseFooter onClose={onClose} t={t} />
    </ModalShell>
  );
}

// ===== Log Update (riwayat import) =====
export function LogModal({ open, logs, onDelete, t, onClose }) {
  return (
    <ModalShell open={open} onClose={onClose} maxW="max-w-2xl" className="overflow-hidden">
      <ModalHeader icon="fa-clock-rotate-left" onClose={onClose}
        title={<h3 className="font-extrabold text-sm tracking-wide truncate">{t('ob.log.title')}</h3>}
        subtitle={<p className="text-[10px] text-slate-400 mt-0.5">{t('ob.log.subtitle')}</p>} />
      <div className="overflow-y-auto custom-scrollbar flex-1 bg-white dark:bg-slate-900 p-3 space-y-2">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="grid grid-cols-12 gap-1 px-3 py-1.5 bg-slate-800 dark:bg-slate-950 text-white text-[10px] font-bold sticky top-0 z-10">
            <span className="col-span-5">{t('ob.th.namaFile')}</span><span className="col-span-3">{t('ob.th.jamImport')}</span><span className="col-span-3">{t('ob.th.diimportOleh')}</span><span className="col-span-1 text-right">{t('ob.th.aksi')}</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 font-mono text-[11px]">
            {logs === null ? <div className="p-4 text-center text-slate-400 dark:text-slate-500 font-sans">{t('ob.log.loading')}</div>
              : logs.length === 0 ? <div className="p-4 text-center text-slate-400 dark:text-slate-500 font-sans">{t('ob.log.empty')}</div> : logs.map((log) => {
                const d = log.importedAt ? new Date(log.importedAt) : null;
                return (
                  <div key={log._key} className="grid grid-cols-12 gap-1 px-3 py-2 items-center hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <span className="col-span-5 text-left truncate font-sans font-semibold text-slate-700 dark:text-slate-200" title={log.fileName || '-'}>{log.fileName || '-'}</span>
                    <span className="col-span-3">{d && !isNaN(d) ? formatDateTimeShort(d) : '-'}</span>
                    <span className="col-span-3 truncate" title={log.importedBy || '-'}>{log.importedBy || '-'}</span>
                    <span className="col-span-1 text-right"><button type="button" onClick={() => onDelete(log)} className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-400 transition" title={t('ob.log.deleteTitle')}><i className="fa-solid fa-trash-can" /></button></span>
                  </div>
                );
              })}
          </div>
        </div>
        <p className="text-[10px] text-slate-400 dark:text-slate-500 font-sans px-1"><i className="fa-solid fa-circle-info mr-1" />{t('ob.log.footerNote')}</p>
      </div>
      <CloseFooter onClose={onClose} t={t} />
    </ModalShell>
  );
}
