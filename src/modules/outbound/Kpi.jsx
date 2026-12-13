import { deltaInfo } from './history.js';
import { useNow } from './hooks.js';
import { nf } from './ui.jsx';

const LOCALES = { id: 'id-ID', en: 'en-GB', ja: 'ja-JP', zh: 'zh-CN' };

// Jam berjalan dipisah supaya tiap detik cuma kartu ini yang dirender ulang
function LiveClock({ lang, t }) {
  const now = useNow(1000);
  const time = now.toLocaleTimeString('id-ID', { hour12: false }).replace(/\./g, ':');
  const loc = LOCALES[lang] || 'id-ID';
  const wd = now.toLocaleDateString(loc, { weekday: 'long' });
  const dt = now.toLocaleDateString(loc, { day: '2-digit', month: 'short', year: 'numeric' });
  return (
    <div className="flex items-end justify-between gap-3 border-t border-white/10 pt-2.5">
      <div>
        <p className="text-[11px] uppercase tracking-wider font-semibold text-white/60 leading-none flex items-center gap-1.5"><i className="fa-regular fa-clock text-[10px]" />{t('ob.kpi.reportTime')}</p>
        <p className="text-[30px] leading-none font-bold tabular-nums tracking-tight mt-1.5 text-white">{time}</p>
      </div>
      <p className="text-base leading-none font-bold text-white text-right whitespace-nowrap pb-0.5">{lang === 'ja' || lang === 'zh' ? dt + ' ' + wd : wd + ', ' + dt}</p>
    </div>
  );
}

// Selisih vs import sebelumnya (teks kecil di bawah angka)
export function DeltaText({ delta, good, t }) {
  const d = deltaInfo(delta, good);
  if (d.kind === 'stable') return <span className={'text-[9px] font-bold ' + d.cls}><i className="fa-solid fa-equals" /> {t('ob.exec.stableFromPrev')}</span>;
  return <span className={'text-[9px] font-bold ' + d.cls}><i className={'fa-solid ' + (d.kind === 'up' ? 'fa-arrow-up' : 'fa-arrow-down')} /> {d.delta > 0 ? '+' : ''}{nf(d.delta)} {t('ob.exec.fromPrevImport')}</span>;
}

const CARD = 'group bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex items-center justify-between';
function Card({ label, value, color, icon, border, extra }) {
  return (
    <div className={CARD + (border ? ' border-l-4 ' + border : '')}>
      <div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">{label}</p>
        <h3 className={'text-3xl xl:text-4xl leading-none font-black font-mono mt-1.5 ' + color}>{nf(value)}</h3>
        {extra}
      </div>
      <div className={'p-2.5 rounded-xl group-hover:scale-105 transition-transform ' + (border ? icon[1] : 'bg-slate-100 dark:bg-slate-800 text-slate-400')}><i className={'fa-solid ' + icon[0] + ' text-xl'} /></div>
    </div>
  );
}

// Kartu DC (nama, jam, jenis proses) + 5 KPI (total, parcel, bulky, HV, liquid)
export default function Kpi({ t, lang, kpis, prev }) {
  return (
    <div className="grid grid-cols-12 gap-3 flex-shrink-0">
      <div className="col-span-3 font-sans relative overflow-hidden bg-gradient-to-br from-slate-900 via-slate-900 to-black p-3 rounded-xl text-white shadow-md hover:shadow-lg transition-shadow duration-200 border border-white/10 border-l-4 border-l-orange-500 flex flex-col justify-between gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 flex-shrink-0 rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-400 flex items-center justify-center"><i className="fa-solid fa-warehouse" /></div>
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-white/60 leading-none">{t('ob.kpi.dcName')}</p>
              <p className="text-base font-bold leading-tight mt-1 truncate">Palangka Raya DC</p>
            </div>
          </div>
          <span className="flex-shrink-0 flex items-center gap-1.5 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />Live
          </span>
        </div>
        <LiveClock lang={lang} t={t} />
        <div className="grid grid-cols-2 gap-2">
          <div className="bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5">
            <p className="text-[10px] uppercase tracking-wider font-semibold text-white/60 leading-none">{t('ob.kpi.processOutbound')}</p>
            <p className="text-sm font-bold mt-1 flex items-center gap-1.5 text-amber-300"><i className="fa-solid fa-layer-group text-[12px]" /><span>{t('ob.kpi.staging')}</span></p>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5">
            <p className="text-[10px] uppercase tracking-wider font-semibold text-white/60 leading-none">{t('ob.kpi.viewBy')}</p>
            <p className="text-sm font-bold mt-1 flex items-center gap-1.5 text-sky-300"><i className="fa-solid fa-location-dot text-[12px]" /><span>{t('ob.kpi.destination')}</span></p>
          </div>
        </div>
      </div>

      <div className="col-span-9 grid grid-cols-5 gap-2">
        <Card label={t('ob.kpi.totalPacked')} value={kpis.total} color="text-slate-800 dark:text-slate-100" icon={['fa-boxes-stacked']}
          extra={<span className="block mt-0.5">{prev ? <DeltaText delta={kpis.total - prev.dcTotal} good="neutral" t={t} /> : <span className="text-[9px] text-slate-400">{t('ob.exec.firstImportNoComparison')}</span>}</span>} />
        <Card label={t('ob.kpi.parcelPacked')} value={kpis.parcel} color="text-emerald-600 dark:text-emerald-400" border="border-l-emerald-500" icon={['fa-box', 'bg-emerald-500/10 text-emerald-500']} />
        <Card label={t('ob.kpi.bulkyPacked')} value={kpis.bulky} color="text-indigo-600 dark:text-indigo-400" border="border-l-indigo-500" icon={['fa-dolly', 'bg-indigo-500/10 text-indigo-500']} />
        <Card label={t('ob.kpi.highValuePacked')} value={kpis.hv} color="text-amber-600 dark:text-amber-400" border="border-l-amber-500" icon={['fa-gem', 'bg-amber-500/10 text-amber-500']} />
        <Card label={t('ob.kpi.liquidPacked')} value={kpis.liquid} color="text-sky-600 dark:text-sky-400" border="border-l-sky-500" icon={['fa-droplet', 'bg-sky-500/10 text-sky-500']} />
      </div>
    </div>
  );
}
