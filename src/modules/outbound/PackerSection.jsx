import { useMemo } from 'react';
import { PACKER_TOP_N, agingBuckets } from './aggregate.js';
import { getSeries } from './history.js';
import { ChartCanvas, agingChartConfig, trendChartConfig } from './charts.jsx';
import { splitOperator } from './packer.js';
import { PackerName, RankBadge, Nz, nf } from './ui.jsx';

function KpiBox({ label, children, icon, tone }) {
  return (
    <div className="group bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex items-center justify-between">
      <div><p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">{label}</p>{children}</div>
      <div className={'p-2.5 rounded-xl group-hover:scale-105 transition-transform ' + tone}><i className={'fa-solid ' + icon + ' text-xl'} /></div>
    </div>
  );
}
const Panel = ({ icon, title, badge, children }) => (
  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow duration-200 flex flex-col overflow-hidden">
    <div className="p-2 px-3 bg-slate-800 dark:bg-slate-950 font-bold text-white flex justify-between items-center flex-shrink-0">
      <span className="flex items-center gap-2">{icon}<span>{title}</span></span>
      <span className="text-[9px] bg-slate-700 dark:bg-slate-800 px-2.5 py-0.5 rounded-full text-slate-300 font-mono">{badge}</span>
    </div>
    {children}
  </div>
);

// Section Aging Packer: KPI operator, leaderboard backlog (klik angka = daftar TO), grafik distribusi aging & tren antar import
export default function PackerSection({ t, board, filtered, history, dark, showAll, onShowAll, onPackerTo }) {
  const totalBacklog = board.totalBacklogD2 || 1;
  const hasTable = board.tablePackers.length > 0;
  const cfgAging = useMemo(() => agingChartConfig(agingBuckets(filtered), dark, { label: t('ob.chart.jumlahParcel') }), [filtered, dark, t]);
  const series = getSeries(history, 15);
  const cfgTrend = useMemo(() => (series.length < 2 ? null : trendChartConfig(series, dark, { totalLabel: t('ob.chart.totalVolume'), criticalLabel: t('ob.chart.backlogKritis') })), [history, dark, t]); // eslint-disable-line react-hooks/exhaustive-deps
  const trendBadge = series.length === 0 ? t('ob.chart.noHistory') : series.length < 2 ? t('ob.chart.needMinSnapshot') : t('ob.chart.lastSnapshots', { n: series.length });
  const total = board.tablePackers.length, shown = board.visible.length, extra = Math.max(shown - PACKER_TOP_N, 0);
  const showMoreInfo = showAll ? t('ob.packer.viewAll', { total }) : extra > 0 ? t('ob.packer.viewTopCritical', { n: PACKER_TOP_N, x: extra, total }) : t('ob.packer.viewTop', { n: PACKER_TOP_N, total });
  const click = (p, f, v, cls) => (v > 0
    ? <td className={'text-center font-bold cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700 underline text-slate-600 dark:text-slate-300 transition ' + cls} onClick={() => onPackerTo(p.name, f)}>{nf(v)}</td>
    : <td className="text-center text-slate-400 dark:text-slate-600 font-normal"><span className="nz">–</span></td>);
  const msg = (text) => <tr><td colSpan={11} className="text-center py-6 text-slate-400 dark:text-slate-500 font-sans">{text}</td></tr>;

  return (
    <section id="agingPackerSection" className="flex flex-col gap-3">
      <div className="grid grid-cols-4 gap-3 flex-shrink-0">
        <KpiBox label={t('ob.packer.totalOperator')} icon="fa-users" tone="bg-slate-100 dark:bg-slate-800 text-slate-400"><h3 className="text-xl font-black text-slate-800 dark:text-slate-100 font-mono mt-0.5">{t('ob.packer.personUnit', { n: board.packersCount })}</h3></KpiBox>
        <KpiBox label={t('ob.packer.topOperator')} icon="fa-trophy" tone="bg-amber-500/10 text-amber-500"><h3 className="text-sm font-black text-emerald-600 dark:text-emerald-400 truncate max-w-[180px] mt-0.5" title={board.top ? board.top.name : ''}>{board.top ? splitOperator(board.top.name).name + ' (' + nf(board.top.total) + ')' : '-'}</h3></KpiBox>
        <KpiBox label={t('ob.packer.avgOutput')} icon="fa-calculator" tone="bg-indigo-500/10 text-indigo-500"><h3 className="text-xl font-black text-indigo-600 dark:text-indigo-400 font-mono mt-0.5">{t('ob.packer.parcelUnit', { n: nf(board.avg) })}</h3></KpiBox>
        <KpiBox label={t('ob.packer.criticalBacklog')} icon="fa-user-ninja" tone="bg-rose-500/10 text-rose-500"><h3 className="text-xl font-black text-rose-600 dark:text-rose-400 font-mono mt-0.5">{t('ob.packer.personUnit', { n: board.criticalPackers })}</h3></KpiBox>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow duration-200 flex flex-col overflow-hidden">
        <div className="p-2 px-3 bg-slate-800 dark:bg-slate-950 font-bold text-white flex justify-between items-center flex-shrink-0">
          <span className="flex items-center gap-2"><i className="fa-solid fa-ranking-star text-amber-400 text-sm" /><span>{t('ob.leaderboard.title')}</span></span>
          <span className="text-[9px] bg-slate-700 dark:bg-slate-800 px-2.5 py-0.5 rounded-full text-slate-300 font-mono">{t('ob.leaderboard.sortedBy')}</span>
        </div>
        {board.rootCause && (
          <div className="px-3 py-1.5 bg-rose-50 dark:bg-rose-950/30 border-b border-rose-200 dark:border-rose-900/60 text-[10px] font-sans text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-1.5">
            <i className="fa-solid fa-magnifying-glass-chart" /><span>{t('ob.leaderboard.rootCause', { name: board.rootCause.name, count: nf(board.rootCause.count), pct: board.rootCause.pct, total: nf(board.rootCause.total) })}</span>
          </div>
        )}
        <div className={'overflow-x-auto custom-scrollbar' + (showAll && total > PACKER_TOP_N ? ' packer-scroll' : '')}>
          <table className="w-full text-[11px] text-slate-700 dark:text-slate-200 dynamic-table">
            <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 font-bold sticky top-0 z-10 border-b dark:border-slate-700">
              <tr>
                <th className="w-10">{t('ob.th.rank')}</th><th className="text-left pl-3">{t('ob.th.operatorName')}</th>
                <th className="w-24 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">{t('ob.th.totalBacklogD2')}</th>
                {['D-2', 'D-3', 'D-4', 'D-5', 'D-6+'].map((l) => <th key={l} className="w-14">{l}</th>)}
                <th className="w-24 text-rose-600 dark:text-rose-400">{t('ob.th.criticalD4')}</th>
                <th className="w-32 text-rose-600 dark:text-rose-400 text-left pl-2" title={t('ob.th.criticalContribTitle')}>{t('ob.th.criticalContrib')}</th>
                <th className="w-40 text-left pl-2">{t('ob.th.shareVolume')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
              {!board.hasData ? msg(t('ob.emptyImportExcel')) : !hasTable ? msg(t('ob.packer.emptyBacklog')) : board.visible.map(({ p, idx }) => {
                const contrib = board.totalCriticalAll > 0 ? (p.criticalD6 / board.totalCriticalAll) * 100 : 0;
                return (
                  <tr key={p.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition">
                    <td className="text-center"><div className="flex justify-center items-center py-1.5"><RankBadge idx={idx} /></div></td>
                    <td className="font-sans text-left pl-3"><PackerName raw={p.name} /></td>
                    <td className="text-center font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/20">{nf(p.total)}</td>
                    {click(p, 'd2', p.d2, '')}{click(p, 'd3', p.d3, '')}{click(p, 'd4', p.d4, '')}{click(p, 'd5', p.d5, '')}{click(p, 'd6', p.d6, '')}
                    {p.criticalD6 > 0
                      ? <td className="text-center font-bold text-rose-600 dark:text-rose-400 bg-rose-50/50 dark:bg-rose-950/30 font-black cursor-pointer hover:bg-rose-100 dark:hover:bg-rose-900 underline" onClick={() => onPackerTo(p.name, 'dMore')}>{nf(p.criticalD6)}</td>
                      : <td className="text-center font-bold text-slate-400 dark:text-slate-600"><Nz v={0} /></td>}
                    <td className="text-left pl-2 pr-2">{p.criticalD6 === 0 ? <span className="text-[10px] text-slate-400 dark:text-slate-600">-</span> : (
                      <div className="flex items-center gap-2"><div className="flex-1 bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden"><div className="bg-rose-500 h-full rounded-full transition-all duration-300" style={{ width: Math.min(Math.round(contrib), 100) + '%' }} /></div><span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 w-10 text-right">{contrib.toFixed(1)}%</span></div>)}</td>
                    <td className="text-left pl-2 pr-3"><div className="flex items-center gap-2"><div className="flex-1 bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden"><div className="bg-amber-500 h-full rounded-full transition-all duration-300" style={{ width: Math.min(Math.round((p.total / board.maxQty) * 100), 100) + '%' }} /></div><span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 w-10 text-right">{((p.total / totalBacklog) * 100).toFixed(1)}%</span></div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {total > PACKER_TOP_N && (
          <div className="flex items-center justify-between gap-3 px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex-shrink-0">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">{showMoreInfo}</span>
            <button type="button" onClick={onShowAll} className="text-[11px] font-bold px-3 py-1 rounded-lg bg-slate-800 text-white hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 transition">{showAll ? t('ob.packer.btnLess') : t('ob.packer.btnAll', { total })}</button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2">
        <Panel icon={<i className="fa-solid fa-chart-column text-amber-400 text-sm" />} title={t('ob.chart.agingDistTitle')} badge={t('ob.chart.parcelUnit', { n: nf(filtered.length) })}>
          <div className="p-2.5 h-[220px] relative"><ChartCanvas config={cfgAging} /></div>
        </Panel>
        <Panel icon={<i className="fa-solid fa-chart-line text-emerald-400 text-sm" />} title={t('ob.chart.trendTitle')} badge={trendBadge}>
          <div className="p-2.5 h-[220px] relative">{cfgTrend && <ChartCanvas config={cfgTrend} />}</div>
        </Panel>
      </div>
    </section>
  );
}
