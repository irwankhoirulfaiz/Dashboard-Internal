// Potongan UI kecil yang dipakai berulang di Outbound (badge, nama operator, rantai rute, pembungkus modal).
import { getAgingStatus, getOccupancyLevel } from './aggregate.js';
import { splitOperator } from './packer.js';

export const nf = (n) => Number(n).toLocaleString('id-ID');

// Angka 0 dipudarkan jadi "–" supaya angka yang ada isinya menonjol
export const Nz = ({ v }) => (Number(v) > 0 ? nf(v) : <span className="nz">–</span>);

const escMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => escMap[c]);

// Teks kamus yang berisi tag <b> (Executive Summary): nilai parameter dari data (nama rute/operator) di-escape dulu.
export function tHtml(t, key, params) {
  const safe = {};
  Object.keys(params || {}).forEach((k) => { safe[k] = typeof params[k] === 'string' ? esc(params[k]) : params[k]; });
  return t(key, safe).replace(/^[\s.,;]+/, '');
}

export function AgingStatusBadge({ row, t }) {
  const st = getAgingStatus(row);
  const label = t(st.label === 'DANGER' ? 'ob.agingStatus.danger' : st.label === 'WARNING' ? 'ob.agingStatus.warning' : 'ob.agingStatus.good');
  if (st.label === 'GOOD') {
    return <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400"><i className="fa-solid fa-circle" style={{ fontSize: 6 }} />{label}</span>;
  }
  return <span className={'inline-flex items-center gap-1 text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ' + st.cls}><i className={st.icon} />{label}</span>;
}

// Lencana PENUH / WARN di samping nama destination (hilang kalau aman)
export function OccBadge({ pct, capacity, t }) {
  const level = getOccupancyLevel(pct);
  if (level === 'safe') return null;
  const crit = level === 'critical';
  return (
    <span className={'ml-1.5 inline-flex items-center gap-0.5 text-[8px] font-extrabold px-1.5 py-0.5 rounded-full align-middle ' + (crit ? 'bg-rose-600 text-white' : 'bg-amber-400 text-slate-950')}
      title={t('ob.badge.occupancyTitle', { pct: pct.toFixed(0), cap: nf(capacity) })}>
      <i className={crit ? 'fa-solid fa-triangle-exclamation' : 'fa-regular fa-clock'} />{t(crit ? 'ob.badge.penuh' : 'ob.badge.warn')}
    </span>
  );
}

// "[OpsID] Nama" -> nama tebal + OpsID kecil
export function PackerName({ raw }) {
  const { id, name } = splitOperator(raw);
  if (!id) return <span className="font-bold text-slate-900 dark:text-slate-100">{String(raw)}</span>;
  return (<><span className="font-bold text-slate-900 dark:text-slate-100">{name}</span><span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 ml-2">{id}</span></>);
}

// "Palangka Raya DC > A Hub - B Hub"  ->  "A Hub › B Hub" (label asli tetap ada di tooltip pemanggil)
export function RouteChain({ label }) {
  const short = String(label).replace(/^\s*Palangka Raya DC\s*>\s*/i, '');
  const hubs = short.split(/\s+-\s+/);
  return hubs.map((h, i) => <span key={i}>{i > 0 && <span className="occ-arrow">›</span>}{h}</span>);
}

export function RankBadge({ idx, size = 'w-5 h-5' }) {
  const base = size + ' rounded-full font-black text-[10px] flex items-center justify-center shadow-sm shrink-0 ';
  if (idx === 0) return <span className={base + 'bg-amber-400 text-slate-950'}><i className="fa-solid fa-crown text-[9px]" /></span>;
  if (idx === 1) return <span className={base + 'bg-slate-300 text-slate-800'}>2</span>;
  if (idx === 2) return <span className={base + 'bg-amber-700 text-white'}>3</span>;
  return <span className="font-bold text-slate-500 dark:text-slate-400">{idx + 1}</span>;
}

export function ToTypeBadge({ type, t }) {
  const map = {
    HV: ['bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800', 'fa-gem', 'ob.badge.hv'],
    LIQUID: ['bg-sky-100 dark:bg-sky-950/80 text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-800', 'fa-bottle-droplet', 'ob.badge.liquid'],
    TTO_HUB: ['bg-violet-100 dark:bg-violet-950/80 text-violet-700 dark:text-violet-300 border-violet-300 dark:border-violet-800', 'fa-shuffle', 'ob.badge.ttoHub'],
    BAG: ['bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800', 'fa-sack-xmark', 'ob.badge.bag'],
    BULKY: ['bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800', 'fa-box', 'ob.badge.bulky'],
  };
  const m = map[type];
  if (!m) return <span className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-semibold px-2 py-0.5 rounded-full text-[9px] border border-slate-200 dark:border-slate-700">{t('ob.badge.nonHv')}</span>;
  return <span className={'font-extrabold px-2 py-0.5 rounded-full text-[9px] border ' + m[0]}><i className={'fa-solid ' + m[1] + ' mr-1'} />{t(m[2])}</span>;
}

// Pembungkus modal: klik latar = tutup. (Esc ditangani satu kali di OutboundModule, urutan: modal paling atas dulu.)
export function ModalShell({ open, onClose, maxW, children, className = '' }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 bg-slate-950/70 flex items-center justify-center z-50 p-4 backdrop-blur-sm transition-opacity" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full flex flex-col max-h-[88vh] ' + maxW + ' ' + className}>{children}</div>
    </div>
  );
}

export function ModalHeader({ icon, title, subtitle, onClose, children }) {
  return (
    <div className="bg-slate-900 text-white p-3.5 flex justify-between items-center border-b dark:border-slate-800 flex-shrink-0 rounded-t-2xl">
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-9 h-9 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-center justify-center shrink-0"><i className={'fa-solid ' + icon + ' text-amber-400'} /></div>
        <div className="min-w-0">{title}{subtitle}</div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {children}
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-white transition-all text-xl p-1 rounded-lg hover:bg-slate-800">&times;</button>
      </div>
    </div>
  );
}

export function CloseFooter({ onClose, t }) {
  return (
    <div className="bg-slate-50 dark:bg-slate-900 p-2.5 border-t dark:border-slate-800 text-right flex-shrink-0 rounded-b-2xl">
      <button type="button" onClick={onClose} className="bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold px-5 py-1.5 rounded-lg text-[11px] transition">{t('ob.btn.close')}</button>
    </div>
  );
}
