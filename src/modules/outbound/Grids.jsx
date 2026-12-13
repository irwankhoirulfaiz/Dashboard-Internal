import { Fragment, forwardRef } from 'react';
import { getSortCode } from './sortCodes.js';
import { defaultSortDir, gridView } from './packer.js';
import { AgingStatusBadge, Nz, nf } from './ui.jsx';

const AGE_COLS = [['d0', 'D-Day'], ['d1', 'D-1'], ['d2', 'D-2'], ['d3', 'D-3'], ['d4', 'D-4'], ['d5', 'D-5+']];

function GridTable({ title, rows, maxQty, sortField, sortDir, onSort, onShowTo, emptyText, t }) {
  const cols = [
    ['sortcode', t('ob.th.sortCode'), 'w-[8%] !text-center'],
    ['status', t('ob.th.agingStatus'), 'w-[9%] !text-center bg-slate-700 border-x border-slate-600', t('ob.th.agingStatusTitle')],
    ['name', t('ob.th.receiverName'), 'w-[16%]'],
    ['hv', t('ob.th.hv'), 'w-[7%] bg-amber-600 border-x border-amber-700'],
    ['liquid', t('ob.th.liquid'), 'w-[6%]'],
    ['individual', t('ob.th.bulky'), 'w-[6%]', t('ob.th.bulkyTitle')],
    ['assisted', t('ob.th.nonBulky'), 'w-[7%]', t('ob.th.nonBulkyTitle')],
    ['total', t('ob.th.totalParcel'), 'w-[9%]'],
    ...AGE_COLS.map(([f, l]) => [f, l, 'w-[5%]']),
  ];
  const age = (row, f) => (row[f] > 0
    ? <td className="text-center font-bold cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700 underline text-slate-800 dark:text-slate-200 transition px-0.5" onClick={() => onShowTo(row.name, f)}>{nf(row[f])}</td>
    : <td className="text-center text-slate-400 dark:text-slate-600 font-normal px-0.5"><span className="nz">–</span></td>);
  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow duration-200 flex flex-col overflow-hidden">
      <div className="p-2 px-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 font-bold text-slate-700 dark:text-slate-200 flex justify-between items-center flex-shrink-0">
        <span className="flex items-center gap-1.5"><i className="fa-solid fa-list-ol text-shopee" /> <span>{title}</span></span>
      </div>
      <div className="overflow-x-auto custom-scrollbar">
        <table className="w-full text-[10px] dynamic-table">
          <thead className="text-white bg-slate-800 dark:bg-slate-950 font-bold sticky top-0 z-10">
            <tr>
              {cols.map(([f, label, cls, tip]) => (
                <th key={f} className={cls + ' cursor-pointer select-none hover:bg-slate-700 transition'} title={tip} onClick={() => onSort(f)}>
                  <span>{label}</span>
                  <i className={sortField === f ? 'fa-solid ' + (sortDir === 'asc' ? 'fa-sort-up' : 'fa-sort-down') + ' ml-1 text-[9px]' : 'fa-solid fa-sort ml-1 opacity-40 text-[8px]'} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="font-mono divide-y divide-slate-100 dark:divide-slate-800">
            {rows.length === 0 ? <tr><td colSpan={14} className="text-center py-6 text-slate-400 dark:text-slate-500 font-sans">{emptyText}</td></tr> : rows.map((row) => {
              const bg = row.total === maxQty ? 'bg-orange-50 dark:bg-orange-950/50 font-bold' : row.total > maxQty * 0.6 ? 'bg-orange-50/50 dark:bg-orange-900/20' : 'bg-white dark:bg-slate-900';
              return (
                <tr key={row.name} className={bg + ' hover:bg-slate-100 dark:hover:bg-slate-800/80 transition'}>
                  <td className="!text-center font-mono text-slate-500 dark:text-slate-400">{getSortCode(row.name)}</td>
                  <td className="text-center"><AgingStatusBadge row={row} t={t} /></td>
                  <td className="font-sans font-semibold text-slate-900 dark:text-slate-100 text-left">{row.name}</td>
                  <td className="text-center font-bold text-amber-600 dark:text-amber-400 bg-amber-50/50 dark:bg-amber-950/30"><Nz v={row.hv} /></td>
                  <td className="text-center text-sky-600 dark:text-sky-400"><Nz v={row.liquid} /></td>
                  <td className="text-center font-bold text-slate-800 dark:text-slate-200"><Nz v={row.individual} /></td>
                  <td className="text-center font-bold text-slate-800 dark:text-slate-200"><Nz v={row.assisted} /></td>
                  <td className="text-center bg-orange-50 dark:bg-orange-950/50 font-bold text-shopee dark:text-orange-400">{row.total}</td>
                  {AGE_COLS.map(([f]) => <Fragment key={f}>{age(row, f)}</Fragment>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Toolbar (cari, ukuran halaman, halaman, export) + dua grid destinasi (High Volume | Mid-Low Volume)
const Grids = forwardRef(function Grids({ t, receivers, grid, onGrid, onShowTo, onExport }, searchRef) {
  const view = gridView(receivers, grid);
  const maxQty = receivers.length ? receivers[0].total : 1;
  const set = (patch) => onGrid({ ...grid, ...patch });
  const onSort = (f) => (grid.sortField === f ? set({ sortDir: grid.sortDir === 'asc' ? 'desc' : 'asc', page: 1 }) : set({ sortField: f, sortDir: defaultSortDir(f), page: 1 }));
  const emptyText = grid.term.trim() ? t('ob.emptyNoMatch') : t('ob.emptyImportNew');
  const common = { maxQty, sortField: grid.sortField, sortDir: grid.sortDir, onSort, onShowTo, emptyText, t };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl p-2 px-3 shadow-sm">
        <div className="relative flex-1 min-w-[180px]">
          <i className="fa-solid fa-magnifying-glass absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-[11px]" />
          <input ref={searchRef} type="text" value={grid.term} onChange={(e) => set({ term: e.target.value, page: 1 })} placeholder={t('ob.grid.searchPlaceholder')}
            className="w-full pl-7 pr-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] focus:outline-none focus:border-amber-400" />
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-sans">
          <span className="text-slate-500 dark:text-slate-400 font-semibold hidden sm:inline">{t('ob.grid.show')}</span>
          <select value={grid.pageSize} onChange={(e) => set({ pageSize: e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10), page: 1 })}
            className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-slate-700 dark:text-slate-200 font-bold focus:outline-none">
            {[50, 100, 200, 500].map((n) => <option key={n} value={n}>{n}</option>)}
            <option value="all">{t('ob.grid.all')}</option>
          </select>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" disabled={view.page <= 1} onClick={() => set({ page: view.page - 1 })} className="w-7 h-7 flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition"><i className="fa-solid fa-chevron-left text-[10px]" /></button>
          <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap px-1">{t('ob.grid.pageShort', { p: view.page, t: view.totalPages, n: nf(view.total) })}</span>
          <button type="button" disabled={view.page >= view.totalPages} onClick={() => set({ page: view.page + 1 })} className="w-7 h-7 flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition"><i className="fa-solid fa-chevron-right text-[10px]" /></button>
        </div>
        <button type="button" onClick={() => onExport(view.all)} className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1.5 rounded-lg text-[11px] transition flex items-center gap-1.5 shadow border border-emerald-400/30">
          <i className="fa-solid fa-file-excel" /><span className="hidden md:inline">{t('ob.grid.exportExcel')}</span>
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <GridTable title={t('ob.grid1.title')} rows={view.grid1} {...common} />
        <GridTable title={t('ob.grid2.title')} rows={view.grid2} {...common} />
      </div>
    </>
  );
});
export default Grids;
