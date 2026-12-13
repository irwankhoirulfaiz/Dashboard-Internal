import { useMemo, useRef, useState } from 'react';
import ModuleLayout, { useModuleUi } from '../../shared/components/ModuleLayout.jsx';
import { useToast } from '../../shared/components/ToastProvider.jsx';
import dict from './i18n.json';
import { C, fMin, normShift, normStatus, pct, avg, vendorOf } from './sheet.js';
import {
  EMPTY_FILTERS, applyFilter, computeAttention, computeHourly, computeKpi, computeLead,
  computeShift, computeTrend, computeVendor, defaultPeriod, uniqVals,
} from './compute.js';
import { lnNum, lnSvg } from './lineChart.js';
import { useElementWidth, useFreezeCols, useInboundData } from './hooks.js';
import ExportModal from './ExportModal.jsx';
import './inbound.css';
import './inbound-summary.css';

const fmtK = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n));
const NO_DATA = <tr><td colSpan={9} style={{ color: '#94a3b8' }}>Tidak ada data di periode ini.</td></tr>;

function DurCell({ v, std }) {
  return <td className={v == null ? '' : (v > std ? 'sum-over' : 'sum-ok')}>{fMin(v)}</td>;
}

function VendorRow({ name, o, cls }) {
  const j = o.Early + o.Ontime + o.Late;
  const w = (x) => (j ? (x / j * 100).toFixed(1) : 0);
  return (
    <tr className={cls || ''}>
      <td style={{ textAlign: 'left' }}>{name}</td><td>{o.n}</td><td>{o.Early}</td><td>{o.Ontime}</td><td>{o.Late}</td>
      <td className="sum-pe">{pct(o.Early, j)}</td><td className="sum-po">{pct(o.Ontime, j)}</td><td className="sum-pl">{pct(o.Late, j)}</td>
      <td><div className="sum-bar"><span className="e" style={{ width: w(o.Early) + '%' }} /><span className="o" style={{ width: w(o.Ontime) + '%' }} /><span className="l" style={{ width: w(o.Late) + '%' }} /></div></td>
    </tr>
  );
}

function LeadTable({ title, rows }) {
  return (
    <div className="ch-wrapper"><table className="ch-table">
      <thead><tr><th>{title}</th><th>Trip</th><th>Late</th><th>Avg Arrival → Unload</th><th>Avg Unload → Finish</th><th>Avg Arrival → Finish</th></tr></thead>
      <tbody>
        {rows.length ? rows.map(({ k, o }) => (
          <tr key={k}>
            <td style={{ textAlign: 'left', fontWeight: 700 }}>{k}</td><td>{o.n}</td><td>{o.late}</td>
            <DurCell v={avg(o.u)} std={20} /><DurCell v={avg(o.f)} std={80} /><DurCell v={avg(o.a)} std={100} />
          </tr>
        )) : <tr><td colSpan={6} style={{ color: '#94a3b8' }}>Tidak ada data.</td></tr>}
      </tbody>
    </table></div>
  );
}

function HourlyChart({ filtered, width }) {
  const h = useMemo(() => computeHourly(filtered), [filtered]);
  const title = '🕐 Rata-rata Trip per Jam (00:00 – 23:59)';
  if (h.empty) {
    return <div className="sumln-card"><div className="sumln-head"><div className="sumln-title">{title}</div><div className="sumln-meta" /></div><div className="sumln-body"><div className="sum-empty">Tidak ada data di periode ini.</div></div></div>;
  }
  const W = width > 0 ? Math.max(320, width - 34) : 900;
  const hours = h.hrTrip.map((_, i) => String(i).padStart(2, '0'));
  const hrLbl = (i) => String(i).padStart(2, '0') + ':00–' + String(i).padStart(2, '0') + ':59';
  const svg = lnSvg(hours, h.avgTripHr, {
    W, color: '#2563eb', d: 1, avg: h.ovTripHr,
    tip: (i) => hrLbl(i) + ' · rata-rata ' + lnNum(h.avgTripHr[i], 1) + ' trip/jam (total ' + h.hrTrip[i] + ' trip dalam ' + h.nDays + ' hari)',
  });
  return (
    <div className="sumln-card">
      <div className="sumln-head">
        <div className="sumln-title">{title}</div>
        <div className="sumln-meta">
          Rata-rata <b>{lnNum(h.ovTripHr, 1)}</b> trip/jam · puncak jam {hrLbl(h.pk).slice(0, 5)} ({lnNum(h.avgTripHr[h.pk], 1)} trip) · {h.nDays} hari data
          {h.noTime ? ' · ' + h.noTime + ' trip tanpa jam ATA tidak dihitung' : ''}
        </div>
      </div>
      {/* svg dibuat dari angka hasil hitungan sendiri (lihat lineChart.js), bukan input user */}
      <div className="sumln-body" dangerouslySetInnerHTML={{ __html: svg }} />
    </div>
  );
}

function InboundPage() {
  const showToast = useToast();
  const { toggleSidebar } = useModuleUi();
  const { headers, rows, error, last, loading, reload } = useInboundData();
  const [filters, setFilters] = useState(() => ({ ...EMPTY_FILTERS, ...defaultPeriod() }));
  const [exportOpen, setExportOpen] = useState(false);

  const vendors = useMemo(() => uniqVals(rows, vendorOf), [rows]);
  const shifts = useMemo(() => uniqVals(rows, (r) => normShift(r[C.shift])), [rows]);
  const types = useMemo(() => uniqVals(rows, (r) => (r[C.type] || '').trim()), [rows]);

  // Pilihan dropdown yang sudah tidak ada di data (mis. setelah refresh) dianggap kosong, seperti versi lama
  const f = useMemo(() => ({
    ...filters,
    vendor: vendors.includes(filters.vendor) ? filters.vendor : '',
    shift: shifts.includes(filters.shift) ? filters.shift : '',
    type: types.includes(filters.type) ? filters.type : '',
  }), [filters, vendors, shifts, types]);

  const { base, filtered } = useMemo(() => applyFilter(rows, f), [rows, f]);
  const kpi = useMemo(() => computeKpi(base, f.status), [base, f.status]);
  const vendorRec = useMemo(() => computeVendor(base), [base]);
  const shiftRec = useMemo(() => computeShift(filtered), [filtered]);
  const shiftLead = useMemo(() => computeLead(filtered, 27), [filtered]);
  const teamLead = useMemo(() => computeLead(filtered, 28), [filtered]);
  const attention = useMemo(() => computeAttention(filtered), [filtered]);
  const trend = useMemo(() => computeTrend(filtered), [filtered]);

  const set = (k) => (e) => setFilters((s) => ({ ...s, [k]: e.target.value }));
  const toggleStatus = (st) => setFilters((s) => ({ ...s, status: s.status === st ? '' : st }));
  const reset = () => setFilters({ ...EMPTY_FILTERS, ...defaultPeriod() });

  const linesRef = useRef(null);
  const linesW = useElementWidth(linesRef);
  const headRef = useRef(null), bodyRef = useRef(null), scrollRef = useRef(null);
  useFreezeCols(headRef, bodyRef, scrollRef, filtered);

  function openExport() {
    if (!rows.length) { showToast('Data belum termuat. Coba klik Refresh dulu.', 'err'); return; }
    setExportOpen(true);
  }

  const cards = [
    ['🚚 Total Trip', kpi.total.toLocaleString(), 'Sudah Finish: ' + kpi.done, ''],
    ['📦 Total TO Qty', kpi.toQty.toLocaleString(), '', ''],
    ['🧮 Total Parcel Qty', kpi.parcel.toLocaleString(), '', ''],
    ['🟢 Early', kpi.cnt.Early.toLocaleString(), pct(kpi.cnt.Early, kpi.judged), 'a-green', 'Early'],
    ['🔵 Ontime', kpi.cnt.Ontime.toLocaleString(), pct(kpi.cnt.Ontime, kpi.judged), 'a-blue', 'Ontime'],
    ['🔴 Late', kpi.cnt.Late.toLocaleString(), pct(kpi.cnt.Late, kpi.judged), 'a-red', 'Late'],
    ['⏱️ Avg Arrival → Finish', fMin(avg(kpi.fin)), 'Standar 1:40', ''],
  ];

  return (
    <>
      <header className="ibx-header">
        <div className="ibx-left">
          <button type="button" className="ibx-hbtn" onClick={toggleSidebar} title="Buka Menu" aria-label="Buka Menu"><i className="fa-solid fa-bars" /></button>
          <div className="ibx-logo"><i className="fa-solid fa-truck-fast" /></div>
          <div className="ibx-titles">
            <h1>Inbound Tracking</h1>
            <p>Palangka Raya DC · Early, Ontime &amp; Late Arrival</p>
          </div>
        </div>
        <div className="ibx-right">
          <span className="ibx-last">Last: <b id="sumLast">{last}</b></span>
          <button type="button" className="ibx-btn" disabled={loading} onClick={reload}><i className="fa-solid fa-rotate" /> Refresh</button>
          <button type="button" className="ibx-btn ibx-btn-accent btn-export-pdf" onClick={openExport}><i className="fa-solid fa-file-pdf" /> Export PDF</button>
        </div>
      </header>

      <div className="container">

        <div className="projection-filter-bar">
          <div className="filter-item"><label>📅 Dari Tanggal (Arrival)</label><input type="date" value={filters.from} onChange={set('from')} /></div>
          <div className="filter-item"><label>📅 Sampai Tanggal (Arrival)</label><input type="date" value={filters.to} onChange={set('to')} /></div>
          <div className="filter-item"><label>🔍 Cari (LT / Route / Nopol / Driver / Vendor)</label><input type="text" placeholder="Ketik untuk cari..." style={{ minWidth: 260 }} value={filters.search} onChange={set('search')} /></div>
          <div className="filter-item"><label>🏢 Vendor</label>
            <select value={f.vendor} onChange={set('vendor')}><option value="">Semua</option>{vendors.map((v) => <option key={v} value={v}>{v}</option>)}</select></div>
          <div className="filter-item"><label>🔄 Shift</label>
            <select value={f.shift} onChange={set('shift')}><option value="">Semua</option>{shifts.map((v) => <option key={v} value={v}>{v}</option>)}</select></div>
          <div className="filter-item"><label>✈️ Trip Type</label>
            <select value={f.type} onChange={set('type')}><option value="">Semua</option>{types.map((v) => <option key={v} value={v}>{v}</option>)}</select></div>
          <div className="filter-item"><label>🚦 Status</label>
            <select value={filters.status} onChange={set('status')}><option value="">Semua</option><option>Early</option><option>Ontime</option><option>Late</option></select></div>
          <button type="button" className="btn-reset-filter" onClick={reset}>🔄 Reset Filter</button>
        </div>

        <div className="sum-err" style={{ display: error ? 'block' : 'none' }}>{error}</div>

        <div className="forecast-card">
          <div className="forecast-header"><span>📌 Ringkasan Periode</span><span style={{ fontSize: 12, color: '#64748b' }}>{filtered.length + ' / ' + rows.length + ' trip'}</span></div>
          <div className="forecast-grid" style={{ marginBottom: 0 }}>
            {cards.map((c) => (
              <div key={c[0]} className={'forecast-item sum-k ' + c[3] + (c[4] ? ' clickable' + (f.status === c[4] ? ' active' : '') : '')}
                onClick={c[4] ? () => toggleStatus(c[4]) : undefined}>
                <div className="forecast-title">{c[0]}</div>
                <div className="forecast-value">{c[1]}</div>
                {c[2] && <div className="sum-kpi-sub">{c[2]}</div>}
              </div>
            ))}
          </div>
        </div>

        <div className="sum-sec">
          <h3>📈 Tren Harian <small>berdasarkan tanggal Arrival, ikut filter di atas</small></h3>
          <div className="sum-grid2">
            <div className="sum-chart-box">
              <div className="sum-chart-title">Jumlah Trip per Hari <span className="sum-lg"><i style={{ background: '#22c55e' }} />Early</span><span className="sum-lg"><i style={{ background: '#3b82f6' }} />Ontime</span><span className="sum-lg"><i style={{ background: '#ef4444' }} />Late</span></div>
              <div className="sum-plot">
                {!trend.keys.length ? <div className="sum-empty">Tidak ada data di periode ini.</div> : trend.keys.map((k) => {
                  const o = trend.map[k], day = k.slice(8), h = Math.max(3, Math.round(o.n / trend.maxN * 110));
                  return (
                    <div className="sum-col" key={k} title={day + '/' + k.slice(5, 7) + ' · ' + o.n + ' trip (Early ' + o.Early + ' / Ontime ' + o.Ontime + ' / Late ' + o.Late + ')'}>
                      <b>{o.n}</b>
                      <div className="sum-stk" style={{ height: h }}>
                        {['Early', 'Ontime', 'Late'].map((n2) => (o[n2] ? <i key={n2} className={n2[0].toLowerCase()} style={{ height: Math.round(o[n2] / o.n * h) }} /> : null))}
                      </div>
                      <span>{day}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="sum-chart-box">
              <div className="sum-chart-title">Parcel Qty per Hari</div>
              <div className="sum-plot">
                {!trend.keys.length ? <div className="sum-empty">Tidak ada data di periode ini.</div> : trend.keys.map((k) => {
                  const o = trend.map[k], day = k.slice(8), h = Math.max(3, Math.round(o.parcel / trend.maxP * 110));
                  return (
                    <div className="sum-col" key={k} title={day + '/' + k.slice(5, 7) + ' · ' + o.parcel.toLocaleString() + ' parcel'}>
                      <b>{fmtK(o.parcel)}</b><div className="sum-stk" style={{ height: h }} /><span>{day}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <div id="sumTrendLines" ref={linesRef}><HourlyChart filtered={filtered} width={linesW} /></div>
        </div>

        <div className="sum-sec">
          <h3>🏢 Rekap Performance Vendor <small>Early, Ontime &amp; Late Arrival (berdasarkan Status Standard)</small></h3>
          <div className="ch-wrapper"><table className="ch-table">
            <thead><tr><th>Vendor</th><th>Total Trip</th><th>Early</th><th>Ontime</th><th>Late</th><th>% Early</th><th>% Ontime</th><th>% Late</th><th>Distribusi</th></tr></thead>
            <tbody>
              {vendorRec.list.map((v) => <VendorRow key={v.name} name={v.name} o={v.o} />)}
              {vendorRec.list.length ? <VendorRow name="TOTAL" o={vendorRec.tot} cls="sum-total" /> : NO_DATA}
            </tbody>
          </table></div>
        </div>

        <div className="sum-sec">
          <h3>⏱️ Durasi Unload per Shift <small>rata-rata; merah = melebihi standar (Arrival–Unload 0:20, Unload–Finish 1:20, Arrival–Finish 1:40)</small></h3>
          <div className="ch-wrapper"><table className="ch-table">
            <thead><tr><th>Shift</th><th>Total Trip</th><th>Sudah Finish</th><th>Avg Arrival → Unload</th><th>Avg Unload → Finish</th><th>Avg Arrival → Finish</th><th>Max Arrival → Finish</th></tr></thead>
            <tbody>
              {shiftRec.length ? shiftRec.map(({ k, o }) => (
                <tr key={k}>
                  <td style={{ fontWeight: 800 }}>{k}</td><td>{o.n}</td><td>{o.a.length}</td>
                  <DurCell v={avg(o.u)} std={20} /><DurCell v={avg(o.f)} std={80} /><DurCell v={avg(o.a)} std={100} />
                  <td>{fMin(o.a.length ? Math.max.apply(null, o.a) : null)}</td>
                </tr>
              )) : <tr><td colSpan={7} style={{ color: '#94a3b8' }}>Tidak ada data di periode ini.</td></tr>}
            </tbody>
          </table></div>
        </div>

        <div className="sum-sec">
          <h3>👥 Rekap per Shift Lead &amp; Team Lead <small>merah = melebihi standar</small></h3>
          <div className="sum-grid2">
            <LeadTable title="Shift Lead" rows={shiftLead} />
            <LeadTable title="Team Lead" rows={teamLead} />
          </div>
        </div>

        <div className="sum-sec">
          <h3>🚨 Perlu Perhatian <small>10 teratas, ikut filter di atas</small></h3>
          <div className="sum-grid2">
            <div>
              <div className="sum-chart-title">Late Arrival terparah <small style={{ color: '#64748b' }}>({attention.late.length + ' trip Late'})</small></div>
              <div className="ch-wrapper"><table className="ch-table">
                <thead><tr><th>LT</th><th>Vendor</th><th>Route</th><th>STA</th><th>ATA</th><th>Telat</th></tr></thead>
                <tbody>
                  {attention.late.length ? attention.late.slice(0, 10).map((x, i) => (
                    <tr key={i}>
                      <td>{x.r[C.lt]}</td><td>{x.r[C.vendor]}</td><td style={{ textAlign: 'left' }}>{x.r[C.route]}</td><td>{x.r[12]}</td><td>{x.r[C.ata]}</td>
                      <td className="sum-over">{x.delay == null ? '-' : fMin(x.delay)}</td>
                    </tr>
                  )) : <tr><td colSpan={6} style={{ color: '#94a3b8' }}>Tidak ada trip Late.</td></tr>}
                </tbody>
              </table></div>
            </div>
            <div>
              <div className="sum-chart-title">Arrival → Finish melebihi standar (1:40) <small style={{ color: '#64748b' }}>({attention.slow.length + ' trip'})</small></div>
              <div className="ch-wrapper"><table className="ch-table">
                <thead><tr><th>LT</th><th>Vendor</th><th>Shift</th><th>Arr → Unload</th><th>Unload → Finish</th><th>Arr → Finish</th></tr></thead>
                <tbody>
                  {attention.slow.length ? attention.slow.slice(0, 10).map((x, i) => (
                    <tr key={i}>
                      <td>{x.r[C.lt]}</td><td>{x.r[C.vendor]}</td><td>{normShift(x.r[C.shift])}</td><td>{x.r[C.durUnload]}</td><td>{x.r[C.durFinishUnload]}</td>
                      <td className="sum-over">{fMin(x.a)}</td>
                    </tr>
                  )) : <tr><td colSpan={6} style={{ color: '#94a3b8' }}>Semua trip dalam standar.</td></tr>}
                </tbody>
              </table></div>
            </div>
          </div>
        </div>

        <div className="sum-sec">
          <h3>📋 Data Lengkap Sheet "Inbound Sea &amp; Air" <small>{filtered.length + ' baris'}</small></h3>
          <div className="sum-scroll" ref={scrollRef}><table className="ch-table">
            <thead><tr id="sumDetailHead" ref={headRef}>{headers.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
            <tbody id="sumDetailBody" ref={bodyRef}>
              {filtered.length ? filtered.map((r, ri) => (
                <tr key={ri}>
                  {headers.map((h, i) => {
                    const v = r[i] == null ? '' : r[i];
                    if (i === C.status) { const s = normStatus(v); return <td key={i}>{s ? <span className={'sum-chip ' + s.toLowerCase()}>{s}</span> : v}</td>; }
                    return <td key={i}>{v}</td>;
                  })}
                </tr>
              )) : <tr><td colSpan={headers.length || 1} style={{ color: '#94a3b8' }}>Tidak ada data di periode ini.</td></tr>}
            </tbody>
          </table></div>
        </div>
      </div>

      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} rows={rows} filters={f} showToast={showToast} />
    </>
  );
}

export default function InboundModule() {
  return (
    <ModuleLayout moduleKey="inbound" dict={dict} className="mod-inbound" hideHamburger>
      <InboundPage />
    </ModuleLayout>
  );
}
