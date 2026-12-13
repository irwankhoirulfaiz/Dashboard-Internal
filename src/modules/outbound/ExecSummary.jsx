import { nf, tHtml } from './ui.jsx';

const VERDICT = {
  aman: { cls: 'bg-emerald-500', icon: 'fa-solid fa-circle-check', key: 'ob.exec.verdictAman' },
  waspada: { cls: 'bg-amber-400 text-slate-950', icon: 'fa-solid fa-triangle-exclamation', key: 'ob.exec.verdictWaspada' },
  kritis: { cls: 'bg-rose-600', icon: 'fa-solid fa-fire', key: 'ob.exec.verdictKritis' },
};

// Ringkasan otomatis: verdict, narasi, selisih vs import sebelumnya, dan kartu SLA (hasil computeExecutive di aggregate.js)
export default function ExecSummary({ t, exec }) {
  const empty = !exec || exec.empty;
  const v = empty ? null : VERDICT[exec.verdictKey];
  const slaMeta = { occ: { icon: 'fa-warehouse', label: t('ob.exec.slaOccLabel') }, backlog: { icon: 'fa-triangle-exclamation', label: t('ob.exec.slaBacklogLabel') } };

  let deltaTotal = null, deltaCritical = null;
  if (!empty) {
    if (exec.deltas) {
      const dT = exec.deltas.total, dC = exec.deltas.critical;
      deltaTotal = <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">{t('ob.exec.volumeVsPrev', { sign: dT >= 0 ? '+' : '', n: nf(dT) })}</span>;
      const critCls = dC > 0 ? 'bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300' : dC < 0 ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300';
      deltaCritical = <span className={'text-[9px] font-bold px-1.5 py-0.5 rounded-full ' + critCls}>{t('ob.exec.backlogVsPrev', { sign: dC >= 0 ? '+' : '', n: nf(dC) })}</span>;
    } else {
      deltaTotal = <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">{t('ob.exec.firstImport')}</span>;
    }
  }

  return (
    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm hover:shadow-md transition-shadow duration-200 flex-shrink-0 overflow-hidden">
      <div className="p-3 flex flex-col xl:flex-row gap-3">
        <div className="flex-1 flex items-start gap-3 min-w-0">
          <div className={'shrink-0 w-16 h-16 rounded-xl flex flex-col items-center justify-center font-black text-white shadow-inner ' + (empty ? 'bg-slate-400' : v.cls)}>
            <i className={(empty ? 'fa-solid fa-circle-question' : v.icon) + ' text-xl'} />
            <span className="text-[8px] mt-0.5 tracking-wide">{empty ? t('ob.badge.na') : t(v.key)}</span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-shopee dark:text-orange-400"><i className="fa-solid fa-wand-magic-sparkles mr-1" /><span>{t('ob.exec.title')}</span></span>
              {deltaTotal}{deltaCritical}
            </div>
            <div className="text-[11px] leading-relaxed font-sans text-slate-700 dark:text-slate-200">
              {empty ? t('ob.exec.emptyNarrative') : exec.lines.map((l, i) => (
                <div className="exec-line" key={i}><i className={l.icon + ' ' + l.tone} /><span dangerouslySetInnerHTML={{ __html: tHtml(t, l.key, l.params) }} /></div>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 xl:w-[420px] shrink-0">
          {empty ? <div className="col-span-2 text-center text-[10px] text-slate-400 dark:text-slate-500 py-2 font-sans">{t('ob.exec.waitingSla')}</div> : exec.sla.map((s) => {
            const m = slaMeta[s.id];
            return (
              <div key={s.id} className={'rounded-lg border p-2 flex flex-col justify-between ' + (s.pass ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/20' : 'border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/20')}>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[9px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1 truncate"><i className={'fa-solid ' + m.icon} />{m.label}</span>
                  <span className={'text-[8px] font-extrabold px-1.5 py-0.5 rounded-full shrink-0 text-white ' + (s.pass ? 'bg-emerald-500' : 'bg-rose-500')}>{t(s.pass ? 'ob.exec.pass' : 'ob.exec.fail')}</span>
                </div>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className={'text-2xl font-black font-mono leading-none ' + (s.pass ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>{s.value.toFixed(1)}%</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">target ≤{s.target}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
