import { useEffect, useMemo, useRef, useState } from 'react';
import { getVal } from './db.js';
import { activeDates, calcFromDates, calcHourly, parseD, rank, weeksOfMonth } from './stats.js';

const fmt = (n) => Number(n).toLocaleString('id-ID');

function HoursStrip({ r, hx, t }) {
  return (
    <div className="pbs-hours">
      {hx.cols.map((k) => {
        const v = (r.hours && r.hours[k]) || 0;
        const cls = v > 0 ? (v >= r.perHour ? 'ok' : 'low') : 'none';
        const tip = k.slice(1) + ':00 — ' + (v > 0 ? fmt(v) + ' ' + t('pb.unit.pcs') : '-') + ' · ' + t('pb.stat.perHourTarget') + ' ' + fmt(r.perHour);
        return <span key={k} className={'pbs-h ' + cls + (hx.selHour === k ? ' sel' : '')} title={tip}><em>{k.slice(1) + ':00'}</em><b>{v > 0 ? fmt(v) : '–'}</b></span>;
      })}
    </div>
  );
}

// Statistik Top 20 operator (Hourly / Daily / Weekly / Monthly). Daily/Weekly/Monthly dihitung dari data bulan yang
// lagi dibuka; Hourly dibaca langsung dari hourlyRecords + hourlyCoverage.
export default function StatsModal({ open, onClose, records, agg, monthLabel, t, names, statusLabel, formatTanggalId, onPickOperator }) {
  const [tab, setTab] = useState('daily');
  const [sel, setSel] = useState({ daily: '', weekly: '', hourlyDate: '', hourFrom: '', hourTo: '' });
  const [coverage, setCoverage] = useState(null);
  const [coverageErr, setCoverageErr] = useState('');
  const [hourData, setHourData] = useState({ date: '', data: null, err: '' });
  const cache = useRef({});
  const modalRef = useRef(null);

  const shortD = (s) => { const d = parseD(s); return String(d.getDate()).padStart(2, '0') + ' ' + names[d.getMonth()]; };

  // Setiap dibuka: baca ulang coverage biar ikut import terbaru
  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    cache.current = {};
    setCoverage(null); setCoverageErr(''); setHourData({ date: '', data: null, err: '' });
    getVal('hourlyCoverage').then((c) => { if (alive) setCoverage(c || {}); }).catch((e) => { if (alive) setCoverageErr(e.message); });
    return () => { alive = false; };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    function onKey(e) {
      if (e.key === 'Escape' || e.key === 'Esc') { onClose(); return; }
      if (e.key !== 'Tab' || !modalRef.current) return;
      const f = modalRef.current.querySelectorAll('button, select, [tabindex]:not([tabindex="-1"])');
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
    }
    document.addEventListener('keydown', onKey);
    const id = setTimeout(() => { const b = modalRef.current && modalRef.current.querySelector('#pbStatCloseBtn'); if (b) b.focus(); }, 100);
    return () => { document.removeEventListener('keydown', onKey); clearTimeout(id); };
  }, [open, onClose]);

  // ---- turunan pilihan per tab ----
  const dates = useMemo(() => activeDates(records).reverse(), [records]);
  const weeks = useMemo(() => weeksOfMonth(records).reverse(), [records]);
  const effDaily = dates.indexOf(sel.daily) !== -1 ? sel.daily : (dates[0] || '');
  const effWeekly = weeks.some((w) => w.key === sel.weekly) ? sel.weekly : (weeks[0] ? weeks[0].key : '');

  const hDates = useMemo(() => (coverage ? Object.keys(coverage).filter((d) => Object.keys(coverage[d] || {}).length).sort().reverse().slice(0, 60) : []), [coverage]);
  const effHDate = hDates.indexOf(sel.hourlyDate) !== -1 ? sel.hourlyDate : (hDates[0] || '');
  const hrs = useMemo(() => (coverage && effHDate ? Object.keys(coverage[effHDate] || {}).sort() : []), [coverage, effHDate]);
  const effFrom = hrs.indexOf(sel.hourFrom) !== -1 ? sel.hourFrom : (hrs[0] || '');
  let effTo = hrs.indexOf(sel.hourTo) !== -1 ? sel.hourTo : (hrs[hrs.length - 1] || '');
  if (effTo < effFrom) effTo = effFrom;

  // data per jam untuk tanggal terpilih (di-cache selama modal terbuka)
  useEffect(() => {
    if (!open || tab !== 'hourly' || !effHDate) return undefined;
    if (cache.current[effHDate]) { setHourData({ date: effHDate, data: cache.current[effHDate], err: '' }); return undefined; }
    let alive = true;
    setHourData({ date: effHDate, data: null, err: '' });
    getVal('hourlyRecords/' + effHDate).then((d) => {
      cache.current[effHDate] = d || {};
      if (alive) setHourData({ date: effHDate, data: cache.current[effHDate], err: '' });
    }).catch((e) => { if (alive) setHourData({ date: effHDate, data: null, err: e.message }); });
    return () => { alive = false; };
  }, [open, tab, effHDate]);

  // ---- baris peringkat ----
  let rows = [], hx = null, message = '';
  if (tab === 'daily') rows = rank(calcFromDates(records, effDaily ? [effDaily] : [], agg), agg);
  else if (tab === 'weekly') { const cur = weeks.filter((w) => w.key === effWeekly)[0]; rows = rank(calcFromDates(records, cur ? cur.dates : [], agg), agg); }
  else if (tab === 'monthly') rows = rank(calcFromDates(records, activeDates(records), agg), agg);
  else if (coverageErr) message = t('pb.stat.errorLoad', { msg: coverageErr });
  else if (!coverage) message = t('pb.stat.loading');
  else if (!hDates.length) message = t('pb.stat.noHourly');
  else if (hourData.err) message = t('pb.stat.errorLoad', { msg: hourData.err });
  else if (hourData.date !== effHDate || !hourData.data) message = t('pb.stat.loading');
  else {
    rows = rank(calcHourly(hourData.data, effFrom, effTo, agg), agg);
    const inRange = hrs.filter((h) => h >= effFrom && h <= effTo);
    const used = inRange.filter((h) => rows.some((r) => r.hours && (r.hours[h] || 0) > 0));
    hx = { cols: used.length ? used : inRange, selHour: effFrom === effTo ? effFrom : null, from: effFrom, to: effTo };
  }

  // ---- teks pendukung ----
  let caption = '';
  if (tab === 'hourly') {
    const h = hx && hx.from && hx.to ? (hx.from === hx.to ? hx.from.slice(1) + ':00' : hx.from.slice(1) + ':00–' + hx.to.slice(1) + ':00') : '';
    caption = [effHDate ? formatTanggalId(effHDate) : '', h].filter(Boolean).join(' · ');
  } else if (tab === 'monthly') caption = monthLabel || '';
  else if (tab === 'daily') caption = effDaily ? formatTanggalId(effDaily) : '';
  else { const w = weeks.filter((x) => x.key === effWeekly)[0]; caption = w ? t('pb.stat.weekLabel', { n: w.n }) + ' · ' + shortD(w.dates[0]) + ' – ' + shortD(w.dates[w.dates.length - 1]) : ''; }

  const total = rows.reduce((a, r) => a + r.value, 0);
  const max = rows.length ? rows[0].value : 1;
  const hideControls = tab === 'hourly' && coverage && !hDates.length;

  const opt = (list) => list.map((o) => <option key={o.v} value={o.v}>{o.l}</option>);

  return (
    <div id="pbStatModal" ref={modalRef} className={(open ? 'active ' : '') + 'fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-3'}
      role="dialog" aria-modal="true" aria-labelledby="pbStatTitle" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-card pbs">
        <header className="pbd-head">
          <div className="pbd-avatar" aria-hidden="true"><i className="fa-solid fa-chart-column" /></div>
          <div className="pbd-id">
            <div className="pbd-name-row"><h2 id="pbStatTitle">{t('pb.stat.title')}</h2></div>
            <div className="pbd-chips">
              <span className="pbd-chip"><i className="fa-solid fa-crown" /><span>{t('pb.stat.top20')}</span></span>
              <span className="pbd-chip"><i className="fa-regular fa-calendar" /><span>{monthLabel || '-'}</span></span>
            </div>
          </div>
          <div className="pbd-actions"><button type="button" id="pbStatCloseBtn" className="pbd-close" onClick={onClose} aria-label="Tutup"><i className="fa-solid fa-xmark" /></button></div>
        </header>

        <div className="pbs-tabs" role="tablist">
          {[['hourly', 'fa-regular fa-clock', 'pb.stat.tabHourly'], ['daily', 'fa-regular fa-calendar-day', 'pb.stat.tabDaily'], ['weekly', 'fa-solid fa-calendar-week', 'pb.stat.tabWeekly'], ['monthly', 'fa-regular fa-calendar', 'pb.stat.tabMonthly']].map(([k, ico, key]) => (
            <button key={k} type="button" className="pbs-tab" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}><i className={ico} /><span>{t(key)}</span></button>
          ))}
        </div>

        <div className="pbd-body custom-scrollbar">
          <section className="pbd-panel pbs-controls" style={{ display: hideControls ? 'none' : '' }}>
            <label className="pbs-ctl" style={{ display: tab === 'monthly' ? 'none' : '' }}>
              <span>{tab === 'weekly' ? t('pb.stat.week') : t('pb.stat.date')}</span>
              {tab === 'daily' && <select className="pbd-sel" value={effDaily} onChange={(e) => setSel((s) => ({ ...s, daily: e.target.value }))}>{opt(dates.map((d) => ({ v: d, l: formatTanggalId(d) })))}</select>}
              {tab === 'weekly' && <select className="pbd-sel" value={effWeekly} onChange={(e) => setSel((s) => ({ ...s, weekly: e.target.value }))}>{opt(weeks.map((w) => ({ v: w.key, l: t('pb.stat.weekLabel', { n: w.n }) + ' · ' + shortD(w.dates[0]) + ' – ' + shortD(w.dates[w.dates.length - 1]) })))}</select>}
              {tab === 'hourly' && <select className="pbd-sel" value={effHDate} onChange={(e) => setSel((s) => ({ ...s, hourlyDate: e.target.value, hourFrom: '', hourTo: '' }))}>{opt(hDates.map((d) => ({ v: d, l: formatTanggalId(d) })))}</select>}
            </label>
            {tab === 'hourly' && (
              <>
                <label className="pbs-ctl"><span>{t('pb.stat.hourFrom')}</span>
                  <select className="pbd-sel" value={effFrom} onChange={(e) => setSel((s) => ({ ...s, hourFrom: e.target.value, hourTo: effTo < e.target.value ? e.target.value : effTo }))}>{opt(hrs.map((h) => ({ v: h, l: h.slice(1) + ':00' })))}</select></label>
                <label className="pbs-ctl"><span>{t('pb.stat.hourTo')}</span>
                  <select className="pbd-sel" value={effTo} onChange={(e) => setSel((s) => ({ ...s, hourTo: e.target.value, hourFrom: effFrom > e.target.value ? e.target.value : effFrom }))}>{opt(hrs.map((h) => ({ v: h, l: h.slice(1) + ':00' })))}</select></label>
              </>
            )}
            <span className="pbs-note">{tab === 'monthly' ? t('pb.stat.monthNote', { month: monthLabel || '-' }) : ''}</span>
            <div className="pbs-legend" style={{ display: tab === 'hourly' ? '' : 'none' }}>
              <span><i className="ok" /><span>{t('pb.stat.legendOk')}</span></span>
              <span><i className="low" /><span>{t('pb.stat.legendLow')}</span></span>
              <span><i className="none" /><span>{t('pb.stat.legendNone')}</span></span>
            </div>
          </section>

          <section className="pbd-kpis pbs-kpis">
            <div className="pbd-kpi"><div className="pbd-ico"><i className="fa-solid fa-box" /></div><div><div className="pbd-lbl">{t('pb.stat.kpiTotal')}</div><div className="pbd-val">{rows.length ? fmt(total) : '0'}</div></div></div>
            <div className="pbd-kpi"><div className="pbd-ico"><i className="fa-solid fa-chart-simple" /></div><div><div className="pbd-lbl">{t('pb.stat.kpiAvg')}</div><div className="pbd-val">{rows.length ? fmt(Math.round(total / rows.length)) : '0'}</div></div></div>
            <div className="pbd-kpi"><div className="pbd-ico"><i className="fa-solid fa-crown" /></div><div><div className="pbd-lbl">{t('pb.stat.kpiTop')}</div><div className="pbd-val" style={{ fontSize: 16 }}>{rows.length ? rows[0].name : '-'}</div><div className="pbd-sub">{rows.length ? fmt(rows[0].value) + ' ' + t('pb.unit.pcs') : ''}</div></div></div>
          </section>

          <section className="pbd-panel pbs-listpanel">
            <div className="pbs-colheads" aria-hidden="true">
              <div className="pbs-colhead gold"><span>TOP 1–10</span><small>{caption}</small></div>
              <div className="pbs-colhead slate" style={{ visibility: rows.length > 10 ? '' : 'hidden' }}><span>TOP 11–20</span><small>{t('pb.stat.rowHint')}</small></div>
            </div>
            <div className="pbd-phead">
              <div className="pbd-ptitle"><i className="fa-solid fa-ranking-star" /><span>{t('pb.stat.listTitle')}</span></div>
              <span className="pbd-hint">{t('pb.stat.rowHint')}</span>
            </div>
            <ul className="pbs-list">
              {!rows.length ? <li className="pbs-empty">{message || t('pb.stat.empty')}</li> : rows.map((r, i) => {
                const cls = r.pct >= 100 ? 'ok' : (r.pct >= 90 ? 'mid' : 'low');
                const w = Math.max(2, Math.round(r.value / max * 100));
                const pick = () => onPickOperator(r.opsId);
                return (
                  <li key={r.opsId} className={'pbs-row' + (hx && hx.cols && hx.cols.length ? ' has-h' : '')} role="button" tabIndex={0} onClick={pick}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}>
                    <span className={'pbx-medal ' + (i < 3 ? 'pbx-m' + (i + 1) : 'pbx-medal-n')}>{i + 1}</span>
                    <div className="pbs-who"><b title={r.name}>{r.name}</b>
                      <small>{(r.agency && r.agency !== '-' ? r.agency + ' · ' : '') + statusLabel(r.status) + (hx && r.perHour ? ' · ' + t('pb.stat.perHourTarget') + ' ' + fmt(r.perHour) : '')}</small></div>
                    <div className="pbs-bar"><i className={cls} style={{ width: w + '%' }} /></div>
                    <div className="pbs-num"><b>{fmt(r.value)}</b><small className={cls}>{r.pct}% {t('pb.stat.target')}</small></div>
                    {hx && hx.cols && hx.cols.length ? <HoursStrip r={r} hx={hx} t={t} /> : null}
                  </li>
                );
              })}
            </ul>
            <div className="pbs-foot">{t('pb.stat.footNote')}</div>
          </section>
        </div>
      </div>
    </div>
  );
}
