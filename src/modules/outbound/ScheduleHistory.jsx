import { useCallback, useEffect, useRef, useState } from 'react';
import { CloseFooter, ModalHeader, ModalShell } from './ui.jsx';
import { BACKUP_BASE, commitSchedule, downloadVersion, fetchVersionRows, subscribeChangelog } from './scheduleBackupDb.js';
import { buildRouteComparison, dateLabel, daysShow, timeLabel } from './scheduleBackup.js';

const DAY_MS = 24 * 3600 * 1000;

// Simpan jadwal ke Firebase tiap isi Sheet berubah + ikuti changelog. `rows` = baris jadwal dari useSchedule.
// onChange(entry) dipanggil kalau perubahan baru tercatat (dipakai untuk toast).
export function useScheduleBackup(rows, { by, onChange }) {
  const [events, setEvents] = useState(null); // null = belum termuat
  const [error, setError] = useState(null);
  const [guard, setGuard] = useState(null);
  const rowsRef = useRef(rows), byRef = useRef(by), cbRef = useRef(onChange);
  const runningRef = useRef(false), pendingRef = useRef(null);
  rowsRef.current = rows; byRef.current = by; cbRef.current = onChange;

  const run = useCallback(async (force) => {
    if (runningRef.current) { pendingRef.current = pendingRef.current || force === true; return; } // jangan hilangkan permintaan yang datang saat sedang menyimpan
    runningRef.current = true;
    try {
      const res = await commitSchedule(rowsRef.current, { force, by: byRef.current });
      setGuard(res.status === 'guard' ? res.guard : null);
      if (res.status === 'change' && cbRef.current) cbRef.current(res.entry);
    } catch (e) {
      console.error('Gagal backup schedule ke Firebase:', e);
    } finally {
      runningRef.current = false;
      if (pendingRef.current !== null) { const f = pendingRef.current; pendingRef.current = null; run(f); }
    }
  }, []);

  useEffect(() => { if (rows && rows.length) run(false); }, [rows, run]);

  useEffect(() => subscribeChangelog(
    (arr) => { setEvents(arr); setError(null); },
    (e) => { console.error('Gagal baca riwayat schedule:', e); setError(e.message || String(e)); setEvents((cur) => cur || []); },
  ), []);

  const changes = (events || []).filter((e) => e.kind === 'change');
  const last = changes[changes.length - 1];
  return {
    events, error, guard, count: changes.length,
    recent: !!last && Date.now() - last.at < DAY_MS, // titik penanda "ada perubahan <24 jam"
    forceSave: () => run(true),
  };
}

const Chip = ({ cls, children }) => <span className={'px-1.5 py-0.5 rounded font-sans font-extrabold text-[12px] ' + cls}>{children}</span>;

// Cache versi (isi versi tidak pernah berubah setelah ditulis)
const versionCache = new Map();
async function getVersion(vid) {
  if (!versionCache.has(vid)) versionCache.set(vid, await fetchVersionRows(vid));
  return versionCache.get(vid);
}

const CMP_COLS = ['i', 'l', 'u', 'e', 'd'];

function SideCells({ r, other, side, st }) {
  if (!r) return <td colSpan={5} className={'text-center text-slate-300 dark:text-slate-600 ' + (side === 'a' ? 'border-l-2 border-slate-300 dark:border-slate-600' : '')}>—</td>;
  return CMP_COLS.map((f, i) => {
    let cls = 'text-slate-900 dark:text-slate-100 font-semibold';
    if (st === 'changed' && other && r[f] !== other[f]) cls = side === 'b' ? 'bg-rose-200 dark:bg-rose-900/60 text-rose-900 dark:text-rose-100 line-through font-extrabold' : 'bg-emerald-200 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-100 font-extrabold';
    else if (st === 'added') cls = 'text-emerald-800 dark:text-emerald-200 font-bold';
    else if (st === 'removed') cls = 'text-rose-800 dark:text-rose-200 font-bold';
    if (i === 0 && side === 'a') cls += ' border-l-2 border-slate-300 dark:border-slate-600';
    return <td key={f} className={'font-sans ' + cls}>{(f === 'd' ? daysShow(r[f]) : r[f]) || '-'}</td>;
  });
}

function Compare({ ev, t }) {
  const [state, setState] = useState({ loading: true, error: false, cards: [] });
  useEffect(() => {
    let dead = false;
    Promise.all([getVersion(ev.prevVersionId), getVersion(ev.versionId)])
      .then(([oldRows, newRows]) => { if (!dead) setState({ loading: false, error: false, cards: buildRouteComparison(oldRows, newRows, ev.changes) }); })
      .catch((e) => { console.error('Gagal muat perbandingan:', e); if (!dead) setState({ loading: false, error: true, cards: [] }); });
    return () => { dead = true; };
  }, [ev]);

  if (state.loading) return <div className="p-3 text-center text-[13px] text-slate-400 font-sans">{t('ob.hist.loadingCmp')}</div>;
  if (state.error) return <div className="p-3 text-center text-[13px] text-rose-500 font-sans">{t('ob.hist.cmpFail')}</div>;
  const head2 = ['Sch', 'LH Scheme', 'Unit Type', 'ETD Origin', 'Active Day'];
  return state.cards.map((c) => (
    <div key={c.route} className="schedRouteCard mb-4 rounded-lg overflow-hidden">
      <div className="px-3 py-2 bg-slate-100 dark:bg-slate-800 flex flex-wrap items-center gap-2 text-[15px] font-sans font-extrabold text-slate-900 dark:text-white">
        <i className="fa-solid fa-route text-amber-500" />{c.route}
        {c.nChanged > 0 && <Chip cls="bg-amber-200 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100">{t('ob.hist.nChanged', { n: c.nChanged })}</Chip>}
        {c.nAdded > 0 && <Chip cls="bg-emerald-200 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-100">{t('ob.hist.nNew', { n: c.nAdded })}</Chip>}
        {c.nRemoved > 0 && <Chip cls="bg-rose-200 text-rose-900 dark:bg-rose-900/60 dark:text-rose-100">{t('ob.hist.nRemoved', { n: c.nRemoved })}</Chip>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[14px] text-slate-900 dark:text-slate-100">
          <thead>
            <tr className="bg-slate-100 dark:bg-slate-900 text-slate-900 dark:text-slate-100">
              <th rowSpan={2} className="w-20 text-center font-extrabold">Slot</th>
              <th colSpan={5} className="text-center bg-rose-200 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 font-extrabold tracking-wide">{t('ob.hist.before')}</th>
              <th colSpan={5} className="text-center bg-emerald-200 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 font-extrabold tracking-wide border-l-2 border-slate-300 dark:border-slate-600">{t('ob.hist.after')}</th>
            </tr>
            <tr className="bg-slate-100 dark:bg-slate-900 font-extrabold text-slate-900 dark:text-slate-100">
              {head2.map((h) => <th key={'b' + h} className="text-center">{h}</th>)}
              {head2.map((h, i) => <th key={'a' + h} className={'text-center' + (i === 0 ? ' border-l-2 border-slate-300 dark:border-slate-600' : '')}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {c.rows.map((x, i) => {
              const slot = (x.a || x.b).s;
              const bg = x.st === 'added' ? 'bg-emerald-50/60 dark:bg-emerald-950/20' : x.st === 'removed' ? 'bg-rose-50/60 dark:bg-rose-950/20' : '';
              return (
                <tr key={i} className={bg}>
                  <td className="font-extrabold text-[15px] text-amber-700 dark:text-amber-300 text-center">
                    {slot}
                    {x.st === 'added' && <div className="mt-0.5"><Chip cls="bg-emerald-600 text-white">{t('ob.hist.tagNew')}</Chip></div>}
                    {x.st === 'removed' && <div className="mt-0.5"><Chip cls="bg-rose-600 text-white">{t('ob.hist.tagRemoved')}</Chip></div>}
                    {x.st === 'changed' && <div className="mt-0.5"><Chip cls="bg-amber-600 text-white">{t('ob.hist.tagChanged')}</Chip></div>}
                  </td>
                  <SideCells r={x.b} other={x.a} side="b" st={x.st} />
                  <SideCells r={x.a} other={x.b} side="a" st={x.st} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  ));
}

function DlBtn({ onClick, dark, children }) {
  return (
    <button type="button" onClick={onClick} className={'text-[12px] font-bold px-2.5 py-1 rounded ' + (dark ? 'bg-slate-800 text-white hover:bg-slate-700' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600')}>
      <i className="fa-solid fa-download mr-1" />{children}
    </button>
  );
}

function EventItem({ ev, t, autoOpen, onDownload }) {
  const [open, setOpen] = useState(!!autoOpen);
  const sm = ev.summary || {};
  if (ev.kind === 'baseline') {
    return (
      <div className="px-3 py-2.5 flex items-center gap-2 text-[13px] font-sans text-slate-600 dark:text-slate-300">
        <span className="font-bold font-mono">{timeLabel(ev.at)} WIB</span>
        <Chip cls="bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200">{t('ob.hist.baseline')}</Chip>
        <span>{t('ob.hist.rowsSaved', { n: sm.total || 0 })}</span>
        <span className="ml-auto"><DlBtn dark onClick={() => onDownload(ev.versionId, ev.dateKey + '_baseline')}>{t('ob.hist.download')}</DlBtn></span>
      </div>
    );
  }
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer px-3 py-2.5 flex flex-wrap items-center gap-2 text-[13px] font-sans hover:bg-slate-50 dark:hover:bg-slate-800/60">
        <i className="fa-solid fa-chevron-right schedChev text-[9px] text-slate-400" />
        <span className="font-extrabold font-mono text-slate-900 dark:text-white">{timeLabel(ev.at)} WIB</span>
        {sm.added > 0 && <Chip cls="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{t('ob.hist.nAdded', { n: sm.added })}</Chip>}
        {sm.removed > 0 && <Chip cls="bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{t('ob.hist.nReduced', { n: sm.removed })}</Chip>}
        {sm.changed > 0 && <Chip cls="bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">{t('ob.hist.nChanged', { n: sm.changed })}</Chip>}
        <span className="text-[12px] font-bold text-sky-600 dark:text-sky-400 underline">{t('ob.hist.clickCompare')}</span>
        <span className="ml-auto text-[12px] font-semibold text-slate-600 dark:text-slate-300">{t('ob.hist.detectedBy', { who: ev.by || '-' })}</span>
      </summary>
      {open && (
        <div className="px-3 pb-3">
          <div className="flex gap-2 mb-2">
            {ev.prevVersionId && <DlBtn onClick={() => onDownload(ev.prevVersionId, ev.dateKey + '_lama')}>{t('ob.hist.downloadOld')}</DlBtn>}
            <DlBtn dark onClick={() => onDownload(ev.versionId, ev.dateKey + '_baru')}>{t('ob.hist.downloadNew')}</DlBtn>
          </div>
          <Compare ev={ev} t={t} />
        </div>
      )}
    </details>
  );
}

export function ScheduleHistoryModal({ open, onClose, t, backup, showToast }) {
  const { events, error, guard, count, forceSave } = backup;
  const onDownload = useCallback(async (vid, label) => {
    try { if (!(await downloadVersion(vid, label))) showToast('⚠️ ' + t('ob.hist.versionMissing'), 'info'); }
    catch (e) { console.error(e); showToast('⚠️ ' + t('ob.hist.dlFail'), 'info'); }
  }, [showToast, t]);

  const list = events || [];
  const lastChange = list.filter((e) => e.kind === 'change').slice(-1)[0];
  let lastDate = '';
  return (
    <ModalShell open={open} onClose={onClose} maxW="max-w-6xl" className="overflow-hidden">
      <ModalHeader icon="fa-clock-rotate-left" onClose={onClose}
        title={<h3 className="font-extrabold text-sm tracking-wide truncate">{t('ob.hist.title')}</h3>}
        subtitle={<p className="text-[10px] text-slate-400 mt-0.5">{t('ob.hist.subtitle')}</p>}>
        <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full font-mono">{t('ob.hist.count', { n: count })}</span>
      </ModalHeader>
      {guard && (
        <div className="px-3 py-2 text-[12px] font-sans bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-b border-amber-200 dark:border-amber-900">
          <i className="fa-solid fa-triangle-exclamation mr-1" />{t('ob.hist.guard', { oldN: guard.oldN, newN: guard.newN })}
          <button type="button" onClick={forceSave} className="ml-2 px-2 py-0.5 rounded bg-amber-600 text-white font-bold hover:bg-amber-500">{t('ob.hist.forceSave')}</button>
        </div>
      )}
      <div id="schedHistList" className="overflow-y-auto custom-scrollbar flex-1 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
        {error ? <div className="p-4 text-center text-[13px] text-rose-500 font-sans">{t('ob.hist.readFail', { path: BACKUP_BASE })}</div>
          : events === null ? <div className="p-4 text-center text-[12px] text-slate-400 dark:text-slate-500 font-sans">{t('ob.hist.loadingCmp')}</div>
            : !list.length ? <div className="p-4 text-center text-[11px] text-slate-400 dark:text-slate-500 font-sans">{t('ob.hist.empty')}</div>
              : list.slice().reverse().map((ev) => {
                const head = ev.dateKey !== lastDate;
                lastDate = ev.dateKey;
                return (
                  <div key={ev._k}>
                    {head && <div className="px-3 py-1 bg-slate-100 dark:bg-slate-800/70 text-[12px] font-extrabold uppercase tracking-wide text-slate-900 dark:text-slate-100 font-sans sticky top-0 z-10">{dateLabel(ev.at)}</div>}
                    <EventItem ev={ev} t={t} autoOpen={lastChange && ev._k === lastChange._k} onDownload={onDownload} />
                  </div>
                );
              })}
      </div>
      <CloseFooter onClose={onClose} t={t} />
    </ModalShell>
  );
}

