import { useEffect, useRef, useState } from 'react';
import { deleteImportLog, subscribeImportLogs } from './db.js';

// Riwayat import file (nama file + jam + siapa). Listener cuma nempel selama modal kebuka, dibatasi 100 entri terakhir.
const LIMIT = 100;
const TYPE_STYLE = {
  pdvt: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  hourly: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  raw: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  roster: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
};

// Log lama belum punya field "type" (kecuali hourly), jadi ditebak dari isi "tanggal".
function logType(log) {
  if (log.type && TYPE_STYLE[log.type]) return log.type;
  const tgl = String(log.tanggal || '');
  if (tgl === 'Auto-Fill Roster') return 'roster';
  if (tgl.indexOf(' s/d ') !== -1) return 'raw';
  return 'pdvt';
}

export default function LogModal({ open, onClose, t, lang, names, canDelete, showToast }) {
  const [entries, setEntries] = useState([]);
  const [state, setState] = useState('loading'); // loading | ok | error
  const closeRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setState((s) => (entries.length ? 'ok' : 'loading'));
    const unsub = subscribeImportLogs(LIMIT, (list) => { setEntries(list); setState('ok'); }, (err) => {
      console.error('Gagal baca log update dari Firebase:', err);
      setState('error');
    });
    const id = setTimeout(() => closeRef.current && closeRef.current.focus(), 0);
    return () => { unsub(); clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Esc') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  function fmtTime(dt) {
    const p = (n) => String(n).padStart(2, '0');
    return p(dt.getDate()) + ' ' + names[dt.getMonth()] + ' ' + p(dt.getHours()) + ':' + p(dt.getMinutes());
  }

  async function del(log) {
    if (!canDelete) { showToast(t('pb.log.deleteDenied'), 'err'); return; }
    if (!window.confirm(t('pb.log.confirmDelete', { f: log.fileName || '-' }))) return;
    try { await deleteImportLog(log._key); } catch (err) {
      const denied = err && (err.code === 'PERMISSION_DENIED' || /permission_denied/i.test(err.message || ''));
      showToast(denied ? t('pb.log.deleteDenied') : t('pb.log.deleteErr') + (err && err.message ? err.message : err), 'err');
    }
  }

  let body;
  if (state === 'error') body = <div className="p-4 text-center text-rose-500 font-sans">{t('pb.log.errLoad')}</div>;
  else if (state === 'loading' && !entries.length) body = <div className="p-4 text-center text-slate-400 dark:text-slate-500 font-sans">{t('pb.log.loading')}</div>;
  else if (!entries.length) body = <div className="p-4 text-center text-slate-400 dark:text-slate-500 font-sans">{t('pb.log.empty')}</div>;
  else body = entries.map((log) => {
    const dt = log.importedAt ? new Date(log.importedAt) : null;
    const valid = dt && !isNaN(dt);
    const type = logType(log);
    const meta = [];
    if (log.tanggal) meta.push(log.tanggal);
    if (log.rowCount !== undefined && log.rowCount !== null) meta.push(t('pb.log.operators', { n: Number(log.rowCount).toLocaleString('id-ID') }));
    return (
      <div key={log._key} className="grid grid-cols-12 gap-1 px-3 py-2 items-center hover:bg-slate-50 dark:hover:bg-slate-800/50">
        <div className="col-span-5 min-w-0 text-left font-sans">
          <div className="truncate font-semibold text-slate-700 dark:text-slate-200" title={log.fileName || '-'}>{log.fileName || '-'}</div>
          <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
            <span className={'shrink-0 px-1.5 py-px rounded text-[9px] font-bold uppercase tracking-wide ' + TYPE_STYLE[type]}>{t('pb.log.type.' + type)}</span>
            <span className="truncate text-[10px] text-slate-400 dark:text-slate-500" title={meta.join(' · ')}>{meta.join(' · ')}</span>
          </div>
        </div>
        <span className="col-span-3 text-slate-600 dark:text-slate-300" title={valid ? dt.toLocaleString(lang === 'en' ? 'en-GB' : 'id-ID') : ''}>{valid ? fmtTime(dt) : '-'}</span>
        <span className="col-span-3 truncate text-slate-600 dark:text-slate-300" title={log.importedBy || '-'}>{log.importedBy || '-'}</span>
        <span className="col-span-1 text-right">
          {canDelete && <button type="button" className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-400 transition" title={t('pb.log.deleteTitle')} aria-label={t('pb.log.deleteTitle')} onClick={() => del(log)}><i className="fa-solid fa-trash-can" /></button>}
        </span>
      </div>
    );
  });

  return (
    <div id="pbLogModal" className={(open ? '' : 'hidden ') + 'fixed inset-0 bg-slate-950/70 flex items-center justify-center z-50 p-4 backdrop-blur-sm transition-opacity'}
      role="dialog" aria-modal="true" aria-labelledby="pbLogTitle" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col max-h-[88vh]">
        <div className="bg-slate-900 text-white p-3.5 flex justify-between items-center border-b dark:border-slate-800 flex-shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-center justify-center shrink-0"><i className="fa-solid fa-clock-rotate-left text-amber-400" /></div>
            <div className="min-w-0">
              <h3 id="pbLogTitle" className="font-extrabold text-sm tracking-wide truncate">{t('pb.log.title')}</h3>
              <p className="text-[10px] text-slate-400 mt-0.5">{t('pb.log.subtitle')}</p>
            </div>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Tutup" className="text-slate-400 hover:text-white transition-all text-xl p-1 rounded-lg hover:bg-slate-800 shrink-0">&times;</button>
        </div>
        <div className="overflow-y-auto custom-scrollbar flex-1 bg-white dark:bg-slate-900 p-3 space-y-2">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="grid grid-cols-12 gap-1 px-3 py-1.5 bg-slate-800 dark:bg-slate-950 text-white text-[10px] font-bold sticky top-0 z-10">
              <span className="col-span-5">{t('pb.log.colFile')}</span><span className="col-span-3">{t('pb.log.colTime')}</span>
              <span className="col-span-3">{t('pb.log.colBy')}</span><span className="col-span-1 text-right">{t('pb.log.colAction')}</span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 font-mono text-[11px]">{body}</div>
          </div>
          {entries.length >= LIMIT && <p className="text-[10px] text-slate-400 dark:text-slate-500 font-sans px-1">{t('pb.log.limitNote', { n: LIMIT })}</p>}
          <p className="text-[10px] text-slate-400 dark:text-slate-500 font-sans px-1"><i className="fa-solid fa-circle-info mr-1" /><span>{t('pb.log.footerNote')}</span></p>
        </div>
        <div className="bg-slate-50 dark:bg-slate-900 p-2.5 border-t dark:border-slate-800 text-right flex-shrink-0">
          <button type="button" onClick={onClose} className="bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold px-4 py-1.5 rounded-lg text-xs transition-all">{t('pb.log.close')}</button>
        </div>
      </div>
    </div>
  );
}
