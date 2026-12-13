import { useMemo } from 'react';
import { INNER_ROUTE_CAPACITY, getOccupancyLevel, getOccupancyPct, getRouteAlert, routeRowMetrics } from './aggregate.js';
import { departInfo, nextDeparture } from './schedule.js';
import { OccBadge, RouteChain, nf } from './ui.jsx';

const FILTERS = ['all', 'busy', 'hv', 'aging', 'soon'];

function AgeCell({ val, tone, onClick, t }) {
  if (!(val > 0)) return <td className="text-center text-slate-300 dark:text-slate-700 font-normal px-0.5">–</td>;
  return <td className="text-center px-0.5"><button type="button" className={'occ-age ' + tone} onClick={onClick} title={t('ob.occ.openTo')}>{nf(val)}</button></td>;
}

function InnerTable({ t, rows, occ, onOcc, onRoute, onRouteTo }) {
  const q = occ.query.trim().toLowerCase();
  const tests = { all: () => true, busy: (r) => r.m.pct > 50, hv: (r) => r.row.hv > 0, aging: (r) => r.m.old > 0, soon: (r) => !!(r.dep && r.dep.soon) };
  const searched = rows.filter((r) => !q || r.row.label.toLowerCase().includes(q));
  const counts = {}; FILTERS.forEach((f) => { counts[f] = searched.filter(tests[f]).length; });
  const byTotal = (a, b) => b.row.total - a.row.total;
  const cmps = {
    total: byTotal,
    depart: (a, b) => ((a.dep ? a.dep.nx.mins + a.dep.nx.off * 1440 : Infinity) - (b.dep ? b.dep.nx.mins + b.dep.nx.off * 1440 : Infinity)) || byTotal(a, b),
    hv: (a, b) => (b.row.hv - a.row.hv) || byTotal(a, b),
    aging: (a, b) => (b.m.old - a.m.old) || byTotal(a, b),
    name: (a, b) => a.row.label.toLowerCase().localeCompare(b.row.label.toLowerCase()),
  };
  const vis = searched.filter(tests[occ.filter]).sort(cmps[occ.sort] || byTotal);
  const info = vis.length === rows.length ? t('ob.occ.totalRoutes', { n: rows.length }) : t('ob.occ.showing', { v: vis.length, n: rows.length });
  const fl = { all: 'ob.occ.f.all', busy: 'ob.occ.f.busy', hv: 'ob.occ.f.hv', aging: 'ob.occ.f.aging', soon: 'ob.occ.f.soon' };
  const ths = 'bg-slate-800 dark:bg-slate-950';
  return (
    <div className="col-span-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow duration-200 flex flex-col overflow-hidden">
      <div className="p-2 bg-slate-800 dark:bg-slate-950 font-bold text-white flex justify-between items-center flex-shrink-0 px-3">
        <span className="flex items-center gap-2"><i className="fa-solid fa-route text-amber-400" /> <span>{t('ob.occ.innerTitle')}</span></span>
        <span className="text-[9px] bg-white/20 px-2 py-0.5 rounded-full font-mono" id="routeTotalInfo">{info}</span>
      </div>
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center gap-2">
        <div className="relative">
          <i className="fa-solid fa-magnifying-glass absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 pointer-events-none" />
          <input type="text" autoComplete="off" value={occ.query} onChange={(e) => onOcc({ ...occ, query: e.target.value })} placeholder={t('ob.occ.search')}
            className="text-[11px] pl-6 pr-2 py-1 w-52 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-amber-400" />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {FILTERS.map((f) => <button key={f} type="button" className={'occ-chip' + (occ.filter === f ? ' active' : '')} onClick={() => onOcc({ ...occ, filter: f })}><span>{t(fl[f])}</span><b>{counts[f]}</b></button>)}
        </div>
        <label className="ml-auto flex items-center gap-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400"><span>{t('ob.occ.sortBy')}</span>
          <select value={occ.sort} onChange={(e) => onOcc({ ...occ, sort: e.target.value })} className="text-[11px] font-normal rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-1.5 py-1 outline-none focus:border-amber-400">
            {['total', 'depart', 'hv', 'aging', 'name'].map((s) => <option key={s} value={s}>{t('ob.occ.s.' + s)}</option>)}
          </select>
        </label>
      </div>
      <div id="occScroll"><div id="occScrollInner" className="custom-scrollbar">
        <table className="w-full text-[11px] text-slate-600 dark:text-slate-300 dynamic-table">
          <thead className="text-white font-bold border-b border-slate-200 dark:border-slate-700">
            <tr className={ths}>
              <th rowSpan={2} className={'occ-st-no ' + ths}>{t('ob.th.no')}</th>
              <th rowSpan={2} className={'occ-st-route text-left pl-2 ' + ths}>{t('ob.th.listRoute')}</th>
              <th colSpan={2} className="bg-sky-800 dark:bg-sky-900 text-[10px] tracking-wide">{t('ob.occ.grp.schedule')}</th>
              <th colSpan={6} className="bg-slate-600 dark:bg-slate-700 text-[10px] tracking-wide">{t('ob.occ.grp.volume')}</th>
              <th colSpan={6} className="bg-rose-800 dark:bg-rose-900 text-[10px] tracking-wide">{t('ob.occ.grp.aging')}</th>
            </tr>
            <tr className={ths}>
              <th className={'w-36 ' + ths} data-slot-h title={t('ob.th.nextSlot')}>{t('ob.th.nextSlot')}</th>
              <th className={'w-44 ' + ths} title={t('ob.th.nextDepart')}>{t('ob.th.nextDepart')}</th>
              <th className="w-12 bg-amber-600 border-x border-amber-700 text-white">{t('ob.th.hv')}</th>
              <th className={'w-12 ' + ths}>{t('ob.th.liquid')}</th>
              <th className={'w-14 ' + ths} title={t('ob.th.bulkyTitle')}>{t('ob.th.bulky')}</th>
              <th className={'w-16 ' + ths} title={t('ob.th.nonBulkyTitle')}>{t('ob.th.nonBulky')}</th>
              <th className={'w-16 ' + ths}>{t('ob.th.totalParcel')}</th>
              <th className={'w-36 ' + ths} title={t('ob.occ.capTitle')}>{t('ob.th.capPct')}</th>
              {['D-Day', 'D-1', 'D-2', 'D-3', 'D-4', 'D-5+'].map((l) => <th key={l} className={'w-12 ' + ths}>{l}</th>)}
            </tr>
          </thead>
          <tbody id="routeTableBody" className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
            {rows.length === 0 ? <tr><td colSpan={16} className="text-center py-6 text-slate-400 dark:text-slate-500 font-sans">{t('ob.emptyPleaseImport')}</td></tr>
              : vis.length === 0 ? <tr><td colSpan={16} className="text-center py-6 text-slate-400 dark:text-slate-500 font-sans">{t('ob.occ.noMatch')}</td></tr>
              : vis.map(({ row, m, dep }, i) => {
                const pctTxt = m.pct > 100 ? 'text-rose-600 dark:text-rose-400' : m.pct > 50 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-600 dark:text-slate-300';
                const dCls = !dep ? '' : dep.urgent ? 'text-rose-600 dark:text-rose-400' : dep.soon ? 'text-amber-600 dark:text-amber-400' : 'text-sky-700 dark:text-sky-300';
                const cdCls = !dep ? '' : dep.urgent ? 'text-rose-600 dark:text-rose-400' : dep.soon ? 'text-amber-600 dark:text-amber-400' : 'text-slate-700 dark:text-slate-200';
                const num = (v, cls) => <td className={'occ-num ' + cls}>{v > 0 ? nf(v) : <span className="nz">–</span>}</td>;
                return (
                  <tr key={row.label} className={'bg-white dark:bg-slate-900 hover:bg-amber-50/70 dark:hover:bg-slate-800 transition' + ((i + 1) % 2 === 0 ? ' occ-zebra' : '')}>
                    <td className="occ-st-no text-center text-slate-400 dark:text-slate-500">{i + 1}</td>
                    <td className={'occ-st-route ' + m.stripe + ' font-sans text-slate-800 dark:text-slate-200 font-bold text-left pl-2 cursor-pointer hover:text-shopee dark:hover:text-orange-400 transition'} onClick={() => onRoute(row.label)} title={t('ob.route.clickBreakdown', { r: row.label })}><RouteChain label={row.label} /></td>
                    {dep ? (<>
                      <td className="text-center font-bold text-amber-600 dark:text-amber-400"><span className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap"><span className="text-[15px] font-extrabold">{dep.nx.slot || '-'}</span>{dep.golden && <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-[10px] font-sans font-bold"><i className="fa-solid fa-star text-[8px]" />Golden</span>}</span></td>
                      <td className={'text-center font-bold whitespace-nowrap ' + dCls}><span className="text-[14px] font-extrabold">{dep.nx.etd}</span> <span className={'text-[12px] font-sans font-bold ' + cdCls}>· {dep.dayPrefix}{dep.cd}</span></td>
                    </>) : (<><td className="text-center font-bold text-slate-400 dark:text-slate-600">-</td><td className="text-center font-bold text-slate-400 dark:text-slate-600">-</td></>)}
                    {num(row.hv, 'font-extrabold text-amber-600 dark:text-amber-400 bg-amber-50/50 dark:bg-amber-950/30')}
                    {num(row.liquid, 'font-bold text-sky-600 dark:text-sky-400')}
                    {num(row.bulky, 'font-bold text-slate-800 dark:text-slate-200')}
                    {num(row.parcel, 'font-bold text-slate-800 dark:text-slate-200')}
                    <td className="occ-num bg-orange-50 dark:bg-orange-950/50 font-black text-shopee dark:text-orange-400">{nf(row.total)}</td>
                    <td title={nf(row.total) + ' / ' + nf(m.cap) + ' parcel · ' + m.alert.level}>
                      <div className="flex items-center gap-1.5"><div className="occ-bar"><div className={m.alert.bar} style={{ width: Math.min(m.pct, 100).toFixed(0) + '%' }} /></div><span className={'font-mono font-bold w-11 text-right shrink-0 ' + pctTxt}>{m.pct.toFixed(1)}%</span></div>
                    </td>
                    <AgeCell val={row.d0} tone="occ-age-ok" t={t} onClick={() => onRouteTo(row.label, 'd0')} />
                    <AgeCell val={row.d1} tone="occ-age-ok" t={t} onClick={() => onRouteTo(row.label, 'd1')} />
                    <AgeCell val={row.d2} tone="occ-age-warn" t={t} onClick={() => onRouteTo(row.label, 'd2')} />
                    <AgeCell val={row.d3} tone="occ-age-bad" t={t} onClick={() => onRouteTo(row.label, 'd3')} />
                    <AgeCell val={row.d4} tone="occ-age-bad" t={t} onClick={() => onRouteTo(row.label, 'd4')} />
                    <AgeCell val={m.d5plus} tone="occ-age-bad" t={t} onClick={() => onRouteTo(row.label, 'd5')} />
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div></div>
      <div className="px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-[10px] text-slate-500 dark:text-slate-400 font-sans flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /><span>{t('ob.occ.legend.ok')}</span></span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400" /><span>{t('ob.occ.legend.watch')}</span></span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" /><span>{t('ob.occ.legend.urgent')}</span></span>
        </span>
        <span>{t('ob.occ.hint')}</span>
      </div>
    </div>
  );
}

function OuterTable({ t, outer, total, settings, onDest }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow duration-200 flex flex-col overflow-hidden">
      <div className="p-2 bg-slate-800 dark:bg-slate-950 font-bold text-white flex justify-between items-center flex-shrink-0 px-3">
        <span className="flex items-center gap-2"><i className="fa-solid fa-plane-departure text-sky-400" /> <span>{t('ob.occ.outerTitle')}</span></span>
        <span className="text-[9px] bg-sky-600 px-2 py-0.5 rounded-full font-mono font-bold">{t('ob.occ.totalLabel', { n: nf(total) })}</span>
      </div>
      <div className="overflow-x-auto custom-scrollbar">
        <table className="w-full text-[11px] text-slate-600 dark:text-slate-300 dynamic-table">
          <thead className="bg-sky-50 dark:bg-slate-800 text-sky-900 dark:text-sky-300 font-bold border-b border-slate-200 dark:border-slate-700 sticky top-0 z-10">
            <tr>
              <th className="w-10">{t('ob.th.no')}</th><th className="text-left pl-2">{t('ob.th.receiverName')}</th>
              <th className="w-20 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">{t('ob.th.parcel')}</th>
              <th className="w-20 bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300">{t('ob.th.total')}</th>
              <th className="w-20" title={t('ob.occ.capTitle')}>{t('ob.th.capPct')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
            {outer.length === 0 ? <tr><td colSpan={5} className="text-center py-6 text-slate-400 dark:text-slate-500 font-sans">{t('ob.emptyNoOuterIsland')}</td></tr> : outer.map((row, i) => {
              const pct = getOccupancyPct(row.total, settings.destinationCapacity), lvl = getOccupancyLevel(pct);
              const capCls = lvl === 'critical' ? 'text-center font-black text-white bg-rose-600 dark:bg-rose-700' : lvl === 'warn' ? 'text-center font-bold text-slate-950 bg-amber-300 dark:bg-amber-500/80' : 'text-center font-bold text-slate-700 dark:text-slate-300';
              return (
                <tr key={row.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition">
                  <td className="text-center text-slate-400 dark:text-slate-500">{i + 1}</td>
                  <td className="font-sans text-slate-800 dark:text-slate-200 font-bold text-left pl-2 cursor-pointer hover:text-shopee dark:hover:text-orange-400 hover:underline transition" onClick={() => onDest(row.name)} title={t('ob.dest.clickDetail', { n: row.name })}>{row.name}<OccBadge pct={pct} capacity={settings.destinationCapacity} t={t} /></td>
                  <td className="text-center text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-50/30 dark:bg-emerald-950/20">{nf(row.parcel)}</td>
                  <td className="text-center font-black text-sky-600 dark:text-sky-400 bg-sky-50/40 dark:bg-sky-950/20">{nf(row.total)}</td>
                  <td className={capCls}>{pct.toFixed(1)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Mini({ icon, label, val, tone = '' }) {
  return <span className={'occ-mini ' + tone}><i className={icon} />{label} <b>{nf(val)}</b></span>;
}

function Top5({ t, top5, schedRows, routes, now, onRoute, onDest }) {
  const empty = top5.length === 0 || top5.every((r) => r.total === 0);
  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow duration-200 flex flex-col overflow-hidden flex-1">
      <div className="p-2 px-3 bg-gradient-to-r from-rose-600 via-red-600 to-amber-600 dark:from-rose-800 dark:via-red-800 dark:to-amber-800 font-bold text-white flex justify-between items-center flex-shrink-0">
        <span className="flex items-center gap-2"><i className="fa-solid fa-bolt text-yellow-300" /> <span>{t('ob.occ.actionCenterTitle')}</span></span>
        <span className="text-[9px] bg-black/30 px-2.5 py-0.5 rounded-full font-mono flex items-center gap-1.5 border border-white/20"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /><span>{t('ob.occ.liveMonitoring')}</span></span>
      </div>
      <div className="p-2 grid grid-cols-1 gap-2 overflow-y-auto custom-scrollbar flex-1" style={{ gridAutoRows: '1fr' }}>
        {empty ? <div className="text-center text-slate-400 dark:text-slate-500 py-3 font-sans">{t('ob.occ.emptyAnalysis')}</div> : top5.map((item, index) => {
          const alert = getRouteAlert(item.pct), diff = item.total - item.cap, inner = item.category === 'Inner';
          const route = inner ? routes.find((r) => r.label === item.label) : null;
          const dep = route ? departInfo(nextDeparture(schedRows, item.label, route.hubs, now)) : null;
          const depTone = !dep ? '' : dep.urgent ? 'occ-mini-bad' : dep.soon ? 'occ-mini-warn' : 'occ-mini-info';
          return (
            <div key={item.label} className={'occ-card p-2 rounded-xl border bg-slate-50/80 dark:bg-slate-800/60 text-[10px] shadow-sm flex flex-col justify-between gap-1 ' + alert.ring} title={item.label} onClick={() => (inner ? onRoute(item.label) : onDest(item.label))}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-1.5 min-w-0">
                  {index < 3 ? <RankChip idx={index} /> : <span className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-black text-[10px] flex items-center justify-center shrink-0">{index + 1}</span>}
                  <span className={'text-[8px] font-bold px-1.5 py-0.5 rounded-md border shrink-0 ' + (inner ? 'bg-orange-100 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800' : 'bg-sky-100 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800')}>{inner ? 'INNER' : 'OUTER'}</span>
                  <span className="font-bold text-[11px] leading-snug text-slate-800 dark:text-slate-100 break-words">{inner ? <RouteChain label={item.label} /> : item.label}</span>
                </div>
                <span className={'font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0 text-[9px] ' + alert.badge}><i className={alert.icon} />{alert.level}</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden"><div className={alert.bar + ' h-full rounded-full transition-all duration-500'} style={{ width: Math.min(Math.round(item.pct), 100) + '%' }} /></div>
                <span className="font-mono font-bold text-slate-700 dark:text-slate-200 shrink-0 w-12 text-right">{item.pct.toFixed(1)}%</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-slate-700 dark:text-slate-200 font-bold"><i className="fa-solid fa-box mr-1" />{nf(item.total)} <span className="font-normal text-slate-400">/ {nf(item.cap)} Paket</span></span>
                {diff > 0 ? <span className="font-bold text-rose-600 dark:text-rose-400">{t('ob.occ.card.over', { n: nf(diff) })}</span> : <span className="text-slate-500 dark:text-slate-400">{t('ob.occ.card.left', { n: nf(Math.max(-diff, 0)) })}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <Mini icon="fa-solid fa-gem" label={t('ob.th.hv')} val={item.hv} tone={item.hv > 0 ? 'occ-mini-warn' : ''} />
                <Mini icon="fa-solid fa-box-open" label={t('ob.th.bulky')} val={item.bulky} />
                <Mini icon="fa-solid fa-boxes-stacked" label={t('ob.th.nonBulky')} val={item.nonBulky} />
                <Mini icon="fa-solid fa-hourglass-half" label="Aging D-2+" val={item.old} tone={item.old > 0 ? 'occ-mini-bad' : ''} />
                {inner && (dep
                  ? <span className={'occ-mini ' + depTone}><i className="fa-regular fa-clock" />{dep.golden && <i className="fa-solid fa-star text-amber-500" title="Golden Hours" />}{dep.nx.slot ? dep.nx.slot + ' · ' : ''}{dep.nx.etd} <b>{dep.dayPrefix}{dep.cd}</b></span>
                  : <span className="occ-mini"><i className="fa-regular fa-clock" />Next Depart <b>-</b></span>)}
              </div>
              <div className="text-slate-500 dark:text-slate-400 italic flex items-start gap-1"><i className="fa-solid fa-circle-info mt-0.5 shrink-0" /><span>{alert.text}</span></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
const RANK = ['bg-amber-400 text-slate-950', 'bg-slate-300 text-slate-800', 'bg-amber-700 text-white'];
function RankChip({ idx }) {
  return <span className={'w-5 h-5 rounded-full font-black text-[10px] flex items-center justify-center shadow-sm shrink-0 ' + RANK[idx]}>{idx === 0 ? <i className="fa-solid fa-crown text-[9px]" /> : idx + 1}</span>;
}

// Occupancy: tabel Inner Island (kiri) + Outer Island & Priority Action Center (kanan)
export default function Occupancy({ t, routeData, top5, settings, schedRows, routes, now, occ, onOcc, onRoute, onRouteTo, onDest }) {
  const rows = useMemo(() => routeData.routeVolumes.map((row) => {
    const m = routeRowMetrics(row);
    const dep = departInfo(nextDeparture(schedRows, row.label, row.hubs, now));
    return { row, m: { ...m, cap: INNER_ROUTE_CAPACITY }, dep };
  }), [routeData, schedRows, now]);
  return (
    <section id="occupancySection" className="flex flex-col gap-3">
      <div className="flex items-center gap-3 pt-4 pb-1">
        <i className="fa-solid fa-warehouse text-amber-500" />
        <h2 className="text-base font-extrabold text-slate-800 dark:text-slate-100 whitespace-nowrap">{t('ob.jump.occupancy')}</h2>
        <div className="flex-1 h-px bg-slate-300 dark:bg-slate-700" />
      </div>
      <div className="grid grid-cols-5 gap-3 items-stretch">
        <InnerTable t={t} rows={rows} occ={occ} onOcc={onOcc} onRoute={onRoute} onRouteTo={onRouteTo} />
        <div className="col-span-2 flex flex-col gap-2">
          <OuterTable t={t} outer={routeData.outerSorted} total={routeData.totalOuterIslandCount} settings={settings} onDest={onDest} />
          <Top5 t={t} top5={top5} schedRows={schedRows} routes={routes} now={now} onRoute={onRoute} onDest={onDest} />
        </div>
      </div>
    </section>
  );
}
