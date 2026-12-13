import { useEffect, useMemo, useRef, useState } from 'react';
import { targetOf, pad2 } from './aggregates.js';
import { createDailyChart, createHourChart } from './charts.js';
import { getHourlyCoverageOfMonth, getVal, saveDailyStatus } from './db.js';
import { downloadIndividualSlipPDF } from './slipPdf.js';

const PRESETS = ['Normal / Bekerja', 'Off Duty', 'Rest Day', 'Cuti', 'Sakit', 'Izin', 'Lainnya...'];
const dotCls = (st) => (st === 'Normal / Bekerja' ? 'ok' : (['Cuti', 'Sakit', 'Izin'].indexOf(st) !== -1 ? 'warn' : ''));
const fmt = (n) => Number(n).toLocaleString('id-ID');
const fmt1 = (n) => n.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// Status harian: pilihan preset atau "Lainnya..." (teks bebas), langsung disimpan ke Firebase
function StatusCell({ d, opsId, statusInfo }) {
  const preset = PRESETS.indexOf(statusInfo) !== -1;
  const [sel, setSel] = useState(preset ? statusInfo : 'Lainnya...');
  const [custom, setCustom] = useState(preset ? '' : statusInfo);
  useEffect(() => {
    const p = PRESETS.indexOf(statusInfo) !== -1;
    setSel(p ? statusInfo : 'Lainnya...');
    setCustom(p ? '' : statusInfo);
  }, [statusInfo]);
  const save = (v) => saveDailyStatus(d, opsId, v).catch((err) => console.error('Gagal update status:', err));
  return (
    <td>
      <span className="pbd-stat">
        <span className={'pbd-dot ' + dotCls(sel)} />
        <select className="pbd-sel" aria-label={'Status ' + d} value={sel}
          onChange={(e) => { const v = e.target.value; setSel(v); if (v !== 'Lainnya...') save(v); }}>
          {PRESETS.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </span>
      <input type="text" placeholder="Tulis alasan..." value={custom} onChange={(e) => setCustom(e.target.value)}
        onBlur={() => { const v = custom.trim(); if (v) save(v); }}
        className={'pbd-sel pbd-custom ' + (sel === 'Lainnya...' ? '' : 'hidden')} />
    </td>
  );
}

export default function DetailModal({ opsId, agg, records, monthStr, refreshKey, dark, lang, t, names, statusLabel, formatTanggalId, onClose }) {
  const staff = agg[opsId];
  const threshold = staff ? targetOf(staff.status) : 0;
  const modalRef = useRef(null);
  const dailyCanvas = useRef(null), hourCanvas = useRef(null);
  const dailyChart = useRef(null), hourChart = useRef(null);

  const dateKeys = useMemo(() => Object.keys(records).filter((d) => records[d] && records[d][opsId]).sort(), [records, opsId]);

  // Dropdown Per Jam: gabungin tanggal dari dailyRecords + hourlyCoverage, biar chart per jam tetap muncul
  // walau data harian belum diimport.
  const [hourDates, setHourDates] = useState(dateKeys);
  const [hourDate, setHourDate] = useState('');
  const [hourInfo, setHourInfo] = useState('-');
  const dateKeySig = dateKeys.join(',');

  useEffect(() => {
    let alive = true;
    setHourDates(dateKeys);
    if (monthStr) {
      getHourlyCoverageOfMonth(monthStr)
        .then((cov) => { if (alive) setHourDates(Array.from(new Set(dateKeys.concat(Object.keys(cov)))).sort()); })
        .catch(() => { /* tetap pakai tanggal harian */ });
    }
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateKeySig, monthStr, opsId, refreshKey]);

  useEffect(() => {
    setHourDate((prev) => (prev && hourDates.indexOf(prev) !== -1 ? prev : (hourDates[hourDates.length - 1] || '')));
  }, [hourDates]);

  // Grafik harian
  useEffect(() => {
    if (!staff || !dailyCanvas.current) return undefined;
    const values = [], shortLabels = [], fullLabels = [];
    dateKeys.forEach((d) => {
      const parts = d.split('-').map(Number);
      values.push(records[d][opsId].packed || 0);
      shortLabels.push(parts[2] + ' ' + names[parts[1] - 1]);
      fullLabels.push(parts[2] + ' ' + names[parts[1] - 1] + ' ' + parts[0]);
    });
    dailyChart.current = createDailyChart(dailyCanvas.current, {
      values, shortLabels, fullLabels, threshold, dark, t,
      onBarClick: (i) => setHourDate(dateKeys[i]),
    });
    return () => { dailyChart.current.destroy(); dailyChart.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateKeySig, records, threshold, dark, lang, opsId]);

  // Grafik per jam
  useEffect(() => {
    if (!staff || !hourCanvas.current) return undefined;
    if (!hourDate) { setHourInfo('Belum ada data.'); return undefined; }
    let alive = true;
    Promise.all([getVal('hourlyRecords/' + hourDate + '/' + opsId), getVal('hourlyCoverage/' + hourDate)]).then(([h, c]) => {
      if (!alive) return;
      const hours = h || {}, cov = c || {};
      const perHourTarget = Math.round(threshold / 8);
      const labels = [], data = [];
      for (let i = 0; i < 24; i++) {
        const hh = pad2(i);
        labels.push(hh + ':00');
        data.push(cov['h' + hh] ? (hours['h' + hh] || 0) : null);
      }
      if (hourChart.current) hourChart.current.destroy();
      hourChart.current = createHourChart(hourCanvas.current, { labels, data, target: perHourTarget, dark, t });

      const covKeys = Object.keys(cov).sort();
      if (!covKeys.length) { setHourInfo('Belum ada import per jam untuk tanggal ini.'); return; }
      const sumH = Object.keys(hours).reduce((a, k) => a + hours[k], 0);
      const rec = records[hourDate] && records[hourDate][opsId];
      const daily = rec ? (rec.packed || 0) : 0;
      setHourInfo('Cakupan ' + covKeys[0].slice(1) + ':00–' + covKeys[covKeys.length - 1].slice(1) + ':00 (' + covKeys.length + ' jam) • Data jam ' +
        fmt(sumH) + ' dari ' + fmt(daily) + ' total harian • Target/jam ' + fmt(perHourTarget));
    }).catch((err) => { if (alive) setHourInfo('Gagal baca data per jam: ' + err.message); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hourDate, opsId, refreshKey, dark, lang, threshold]);

  useEffect(() => () => {
    if (hourChart.current) { hourChart.current.destroy(); hourChart.current = null; }
  }, []);

  // Esc menutup modal, Tab dijaga tetap di dalam modal
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape' || e.key === 'Esc') { onClose(); return; }
      if (e.key !== 'Tab' || !modalRef.current) return;
      const f = modalRef.current.querySelectorAll('button, [href], input:not(.hidden), select, textarea, [tabindex]:not([tabindex="-1"])');
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
    }
    document.addEventListener('keydown', onKey);
    const id = setTimeout(() => { const b = modalRef.current && modalRef.current.querySelector('#pbDetailCloseBtn'); if (b) b.focus(); }, 100);
    return () => { document.removeEventListener('keydown', onKey); clearTimeout(id); };
  }, [onClose]);

  if (!staff) return null;
  const rate = staff.days > 0 ? staff.achievedDays / staff.days : 0;
  const lvl = rate >= 0.8 ? 'ok' : (rate >= 0.5 ? 'mid' : 'bad');
  const initials = staff.name.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0)).join('').toUpperCase();

  return (
    <div id="pbDetailModal" ref={modalRef} className="active fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-3"
      role="dialog" aria-modal="true" aria-labelledby="pbDetailName" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-card pbd">
        <header className="pbd-head">
          <div className="pbd-avatar" aria-hidden="true">{initials}</div>
          <div className="pbd-id">
            <div className="pbd-name-row">
              <h2 id="pbDetailName">{staff.name}</h2>
              {staff.underStreak >= 3 && <span className="pbd-streak">{t('pb.detail.streakWarn', { n: staff.underStreak })}</span>}
            </div>
            <div className="pbd-chips">
              <span className="pbd-chip"><i className="fa-regular fa-user" /><span>{opsId}</span></span>
              <span className="pbd-chip"><i className="fa-regular fa-building" /><span>{staff.agency}</span></span>
              <span className="pbd-chip"><i className="fa-solid fa-location-dot" /><span>{statusLabel(staff.status)}</span></span>
            </div>
          </div>
          <div className="pbd-actions">
            <button type="button" className="pbd-pdf" title="Cetak Performance Slip PDF"
              onClick={() => downloadIndividualSlipPDF({ opsId, agg, monthlyRecords: records, formatTanggalId })}>
              <i className="fa-solid fa-file-pdf" /><span>{t('pb.detail.pdf')}</span>
            </button>
            <button type="button" id="pbDetailCloseBtn" className="pbd-close" onClick={onClose} aria-label="Tutup"><i className="fa-solid fa-xmark" /></button>
          </div>
        </header>

        <div className="pbd-body custom-scrollbar">
          <section className="pbd-kpis">
            <div className="pbd-kpi"><div className="pbd-ico"><i className="fa-solid fa-box" /></div><div><div className="pbd-lbl">{t('pb.detail.totalPacked')}</div><div className="pbd-val">{fmt(staff.total)}</div></div></div>
            <div className="pbd-kpi"><div className="pbd-ico"><i className="fa-regular fa-clock" /></div><div><div className="pbd-lbl">{t('pb.detail.avgHour')}</div><div className="pbd-val">{fmt1(staff.days > 0 ? staff.total / (staff.days * 8) : 0)}</div></div></div>
            <div className="pbd-kpi"><div className="pbd-ico"><i className="fa-solid fa-bullseye" /></div><div><div className="pbd-lbl">{t('pb.detail.dailyTarget')}</div><div className="pbd-val">{'>' + fmt(threshold)}</div></div></div>
            <div className="pbd-kpi"><div className="pbd-ico"><i className="fa-solid fa-trophy" /></div><div>
              <div className="pbd-lbl">{t('pb.detail.achievement')}</div>
              {staff.days > 0 ? (
                <span className={'pbd-ach ' + lvl}><i className={'fa-solid ' + (lvl === 'bad' ? 'fa-circle-xmark' : 'fa-circle-check')} />
                  {lvl === 'ok' ? t('pb.detail.achieved') : (lvl === 'mid' ? t('pb.detail.partial') : t('pb.detail.notAchieved'))}</span>
              ) : <span className="pbd-ach">-</span>}
              <div className="pbd-sub">{staff.days > 0 ? t('pb.detail.daysOf', { a: staff.achievedDays, b: staff.days }) : ''}</div>
            </div></div>
          </section>

          <section className="pbd-panel">
            <div className="pbd-phead">
              <div className="pbd-ptitle"><i className="fa-solid fa-chart-column" /><span>{t('pb.detail.dailyPerf')}</span><span className="pbd-hint">{t('pb.detail.clickHint')}</span></div>
              <div className="pbd-legend">
                <span className="pbd-lg"><i className="pbd-sw" /><span>{t('pb.detail.legendPacked')}</span></span>
                <span className="pbd-lg"><i className="pbd-sw dash" /><span>{t('pb.detail.legendTarget') + ' (' + fmt(threshold) + ')'}</span></span>
              </div>
            </div>
            <div className="pbd-chart"><canvas ref={dailyCanvas} /></div>
          </section>

          <section className="pbd-panel">
            <div className="pbd-phead">
              <div className="pbd-ptitle"><i className="fa-regular fa-clock" /><span>{t('pb.detail.hourly')}</span></div>
              <select className="pbd-sel" aria-label="Tanggal" value={hourDate} onChange={(e) => setHourDate(e.target.value)}>
                {hourDates.slice().reverse().map((d) => <option key={d} value={d}>{formatTanggalId(d)}</option>)}
              </select>
            </div>
            <div className="pbd-chart h"><canvas ref={hourCanvas} /></div>
            <p id="pbHourInfo">{hourInfo}</p>
          </section>

          <section className="pbd-panel">
            <div className="pbd-phead"><div className="pbd-ptitle"><i className="fa-regular fa-calendar-check" /><span>{t('pb.detail.history')}</span></div></div>
            <div className="pbd-wrap">
              <table className="pbd-table">
                <thead><tr>
                  <th>{t('pb.detail.colDate')}</th><th>{t('pb.detail.colStatus')}</th>
                  <th className="num">{t('pb.detail.colPacked')}</th><th className="num">{t('pb.detail.colAvg')}</th><th>{t('pb.detail.achievement')}</th>
                </tr></thead>
                <tbody>
                  {!dateKeys.length ? <tr><td colSpan={5} className="pbd-empty">{t('pb.detail.noData')}</td></tr> : dateKeys.map((d) => {
                    const rec = records[d][opsId];
                    const packed = rec.packed || 0;
                    const achieved = packed >= threshold;
                    const parts = d.split('-').map(Number);
                    return (
                      <tr key={d}>
                        <td>{parts[2] + ' ' + names[parts[1] - 1] + ' ' + parts[0]}</td>
                        <StatusCell d={d} opsId={opsId} statusInfo={rec.statusInfo || 'Normal / Bekerja'} />
                        <td className="num">{fmt(packed)}</td>
                        <td className="num">{fmt1(packed / 8) + t('pb.detail.perHour')}</td>
                        <td><span className={'pbd-ach ' + (achieved ? 'ok' : 'bad')} style={{ marginTop: 0 }}>
                          <i className={'fa-solid ' + (achieved ? 'fa-circle-check' : 'fa-circle-xmark')} />{achieved ? t('pb.detail.achieved') : t('pb.detail.notAchieved')}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="pbd-foot"><span className="pbd-lbl">{t('pb.detail.monthTotal')}</span><b>{fmt(staff.total)}</b></div>
          </section>
        </div>
      </div>
    </div>
  );
}
