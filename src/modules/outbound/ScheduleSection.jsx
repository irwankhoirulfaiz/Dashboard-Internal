import { useState } from 'react';
import { SCHED_BASE, SCHED_SHEET_GID, SCHED_SHEET_NAME, isActiveToday } from './schedule.js';

const Badge = ({ cls, children }) => <span className={'inline-block px-1.5 py-0.5 rounded border font-sans font-bold text-[10px] whitespace-nowrap ' + cls}>{children}</span>;
function Cot({ v }) {
  if (!v) return <span className="text-slate-400">-</span>;
  const gh = /golden/i.test(v);
  return <Badge cls={gh ? 'bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800' : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'}>{gh && <i className="fa-solid fa-star text-[8px] mr-1" />}{v}</Badge>;
}
function Ind({ v }) {
  if (!v) return <span className="text-slate-400">-</span>;
  const cls = /^on$/i.test(v) ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900'
    : /^off$/i.test(v) ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900'
      : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  return <Badge cls={cls}>{v}</Badge>;
}
function Days({ v }) {
  const parts = String(v || '').split(/[,;]+/).map((x) => x.trim()).filter(Boolean);
  if (parts.length === 7) parts.splice(0, 7, 'Setiap Hari');
  if (!parts.length) return <span className="text-slate-400">-</span>;
  return parts.map((p, i) => <span key={i} className="inline-block px-1.5 py-0.5 mr-1 mb-0.5 rounded bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-900 font-sans font-semibold text-[10px]">{p}</span>);
}

// Tabel Schedule Outbound (Google Sheet) + tombol Riwayat Perubahan (backup ke Firebase ada di ScheduleHistory.jsx).
export default function ScheduleSection({ t, sched, backup, onOpenHistory }) {
  const [q, setQ] = useState(''), [day, setDay] = useState('');
  const term = q.trim().toLowerCase();
  const rows = sched.rows;
  const list = rows.filter((r) => (day === 'today' && !isActiveToday(r.days) ? false : !term || [r.cot, r.ind, r.lh, r.route, r.slot, r.unit, r.etd, r.days].join(' ').toLowerCase().includes(term)));
  const sheetUrl = SCHED_BASE + '/edit#gid=' + SCHED_SHEET_GID;
  const cell = (v, cls) => <td className={cls}>{v || '-'}</td>;
  let body;
  if (!sched.loaded && sched.error) body = <tr><td colSpan={9} className="text-center py-6 text-rose-500 font-sans">Gagal load Schedule ({sched.error}) — <a className="underline" target="_blank" rel="noopener noreferrer" href={sheetUrl}>buka Sheet</a></td></tr>;
  else if (!sched.loaded) body = <tr><td colSpan={9} className="text-center py-6 text-slate-400 dark:text-slate-500 font-sans">{t('ob.sched.loading')}</td></tr>;
  else if (!list.length) body = <tr><td colSpan={9} className="text-center py-6 text-slate-400 dark:text-slate-500 font-sans">{t('ob.sched.empty')}</td></tr>;
  else body = list.map((r, i) => (
    <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition">
      <td className="text-slate-400">{i + 1}</td><td><Cot v={r.cot} /></td><td><Ind v={r.ind} /></td>
      {cell(r.lh, 'font-sans text-left pl-2 font-semibold text-slate-700 dark:text-slate-200')}{cell(r.route, 'font-sans text-left pl-2 font-bold text-slate-800 dark:text-slate-100')}
      {cell(r.slot, 'font-bold text-amber-600 dark:text-amber-400')}{cell(r.unit, 'font-sans font-semibold text-slate-700 dark:text-slate-200')}{cell(r.etd, 'font-bold text-sky-700 dark:text-sky-300')}
      <td className="text-left pl-2"><Days v={r.days} /></td>
    </tr>));
  const info = sched.loaded && sched.error ? 'Gagal refresh (' + sched.error + ') — menampilkan data terakhir yang berhasil dimuat.'
    : sched.lastSync ? 'Last sync: ' + sched.lastSync.toLocaleString('id-ID') + ' • Sheet: ' + SCHED_SHEET_NAME : '\u00a0';
  return (
    <section id="scheduleSection" className="flex flex-col gap-3">
      <div className="flex items-center gap-3 pt-4 pb-1">
        <i className="fa-solid fa-calendar-days text-sky-500" />
        <h2 className="text-base font-extrabold text-slate-800 dark:text-slate-100 whitespace-nowrap">{t('ob.sched.title')}</h2>
        <div className="flex-1 h-px bg-slate-300 dark:bg-slate-700" />
      </div>
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow duration-200 flex flex-col overflow-hidden">
        <div className="p-2 bg-slate-800 dark:bg-slate-950 font-bold text-white flex flex-wrap justify-between items-center gap-2 flex-shrink-0 px-3">
          <span className="flex items-center gap-2"><i className="fa-solid fa-truck-fast text-sky-400" /> <span>{t('ob.sched.sub')}</span></span>
          <span className="flex items-center gap-2">
            <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ob.sched.search')} className="text-[10px] font-normal text-slate-800 bg-white rounded-md px-2 py-1 w-52 outline-none border border-slate-300 focus:border-amber-400" />
            <select value={day} onChange={(e) => setDay(e.target.value)} className="text-[10px] font-normal text-slate-800 bg-white rounded-md px-1.5 py-1 outline-none border border-slate-300">
              <option value="">{t('ob.sched.allDays')}</option><option value="today">{t('ob.sched.todayOnly')}</option>
            </select>
            <button type="button" disabled={sched.loading} onClick={sched.refresh} className="text-[10px] font-bold px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-60 transition flex items-center gap-1"><i className="fa-solid fa-rotate" /> <span>{t('ob.sched.refresh')}</span></button>
            <button type="button" onClick={onOpenHistory} className="relative text-[10px] font-bold px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-500 transition flex items-center gap-1">
              <i className="fa-solid fa-clock-rotate-left" /> <span>{t('ob.hist.btn')}</span>
              <span className="bg-white/25 px-1.5 rounded-full font-mono">{backup.count}</span>
              {(backup.guard || backup.recent) && <span className={'absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border border-slate-800 ' + (backup.guard ? 'bg-rose-500' : 'bg-emerald-400')} />}
            </button>
            <span className="text-[9px] bg-white/20 px-2 py-0.5 rounded-full font-mono">Total: {list.length}{list.length !== rows.length ? ' / ' + rows.length : ''}</span>
          </span>
        </div>
        <div className="overflow-x-auto overflow-y-auto custom-scrollbar" style={{ maxHeight: 640 }}>
          <table className="w-full text-[11px] text-slate-600 dark:text-slate-300 dynamic-table">
            <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 font-bold border-b border-slate-200 dark:border-slate-700 sticky top-0 z-10">
              <tr>
                <th className="w-10">{t('ob.th.no')}</th><th className="w-28">{t('ob.sched.thCot')}</th><th className="w-24">{t('ob.sched.thInd')}</th>
                <th className="text-left pl-2">{t('ob.sched.thLh')}</th><th className="text-left pl-2">{t('ob.sched.thRoute')}</th>
                <th className="w-24">{t('ob.sched.thSlot')}</th><th className="w-32">{t('ob.sched.thUnit')}</th><th className="w-28">{t('ob.sched.thEtd')}</th>
                <th className="text-left pl-2">{t('ob.sched.thDays')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">{body}</tbody>
          </table>
        </div>
        <div className="px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-[10px] text-slate-500 dark:text-slate-400 font-sans">{info}</div>
      </div>
    </section>
  );
}
