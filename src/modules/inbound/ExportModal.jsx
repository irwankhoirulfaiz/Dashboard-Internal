import { useEffect, useMemo, useState } from 'react';
import { C, fmtYmd, normStatus, vendorOf } from './sheet.js';
import { EXP_COLS, EXP_STATUS_COL, EXP_STATUS_LABEL } from './exportMeta.js';
import { exportBaseRows } from './compute.js';
import { downloadExportPdf, expFilterNote, sortByDate } from './exportPdf.js';

const LIM = 100; // baris yang ditampilkan di preview; PDF memuat semua

export default function ExportModal({ open, onClose, rows, filters, showToast }) {
  const [status, setStatus] = useState('');
  const [mode, setMode] = useState('all'); // 'all' | 'one'
  const [vendor, setVendor] = useState('');
  const [busy, setBusy] = useState(false);

  // Saat dibuka, ikuti Status & Vendor yang sedang dipilih di halaman
  useEffect(() => {
    if (!open) return;
    setStatus(filters.status);
    setVendor(filters.vendor);
    setMode(filters.vendor ? 'one' : 'all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const data = useMemo(() => {
    if (!open) return null;
    const base = exportBaseRows(rows, filters);
    const cnt = {};
    base.forEach((r) => { const v = vendorOf(r); cnt[v] = (cnt[v] || 0) + 1; });
    const vendors = Object.keys(cnt).sort();
    let ev = vendor;
    if (ev && vendors.indexOf(ev) === -1) ev = '';
    if (mode === 'one' && !ev && vendors.length) ev = vendors[0];
    const vf = mode === 'one' && ev ? base.filter((r) => vendorOf(r) === ev) : base;
    const c = { Early: 0, Ontime: 0, Late: 0 };
    vf.forEach((r) => { const st = normStatus(r[C.status]); if (st) c[st]++; });
    const out = status ? vf.filter((r) => normStatus(r[C.status]) === status) : vf.slice();
    const sorted = sortByDate(out);
    const cs = { Early: 0, Ontime: 0, Late: 0 };
    sorted.forEach((r) => { const st = normStatus(r[C.status]); if (st) cs[st]++; });
    return { cnt, vendors, ev, vfLen: vf.length, c, rows: sorted, cs };
  }, [open, rows, filters, status, mode, vendor]);

  if (!open || !data) return <div className="exp-backdrop" id="expModal" />;

  const { vendors, ev, cnt, c, cs } = data;
  const exRows = data.rows;
  const vendorLabel = mode === 'one' && ev ? ev : 'All Vendor';
  const segTxt = {
    '': 'All (' + data.vfLen + ')',
    Early: '🟢 Early Arrival (' + c.Early + ')',
    Ontime: '🔵 On Time (' + c.Ontime + ')',
    Late: '🔴 Late Arrival (' + c.Late + ')',
  };
  const note = expFilterNote(filters);

  async function download() {
    if (!exRows.length) { showToast('Tidak ada data untuk di-export dengan pilihan ini.', 'err'); return; }
    setBusy(true);
    try {
      const fname = await downloadExportPdf({ rows: exRows, status, vendorLabel, filters });
      showToast('PDF berhasil dibuat: ' + fname, 'ok');
      onClose();
    } catch (e) {
      console.error(e);
      showToast('Gagal membuat PDF: ' + e.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="exp-backdrop open" id="expModal" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="exp-box" role="dialog" aria-modal="true" aria-labelledby="expTitle">
        <div className="exp-head">
          <h3 id="expTitle">📄 Preview Export PDF</h3>
          <button type="button" onClick={onClose} title="Tutup">✕</button>
        </div>
        <div className="exp-body">
          <div className="exp-opts">
            <div className="exp-opt">
              <label>🚦 Status Arrival</label>
              <div className="exp-seg" id="expStatusSeg">
                {['', 'Early', 'Ontime', 'Late'].map((v) => (
                  <button key={v || 'all'} type="button" className={v === status ? 'on' : ''} onClick={() => setStatus(v)}>{segTxt[v]}</button>
                ))}
              </div>
            </div>
            <div className="exp-opt">
              <label>🏢 Vendor</label>
              <div className="exp-seg" id="expVendorSeg">
                <button type="button" className={mode === 'all' ? 'on' : ''} onClick={() => setMode('all')}>All Vendor</button>
                <button type="button" className={mode === 'one' ? 'on' : ''} onClick={() => setMode('one')}>Specific Vendor</button>
              </div>
              <select id="expVendorSel" style={{ display: mode === 'one' ? 'block' : 'none' }} value={ev} onChange={(e) => setVendor(e.target.value)}>
                {vendors.map((v) => <option key={v} value={v}>{v} ({cnt[v]})</option>)}
              </select>
            </div>
          </div>
          <div className="exp-info" id="expInfo">
            <b>Periode:</b> {fmtYmd(filters.from)} – {fmtYmd(filters.to)} &nbsp;·&nbsp; <b>Status:</b> {EXP_STATUS_LABEL[status]} &nbsp;·&nbsp; <b>Vendor:</b> {vendorLabel}
            {note && <><br /><b>Filter halaman:</b> {note}</>}
          </div>
          <div className="exp-chips" id="expChips">
            <span className="sum-chip tot">Total {exRows.length} trip</span>
            <span className="sum-chip early">Early {cs.Early}</span>
            <span className="sum-chip ontime">Ontime {cs.Ontime}</span>
            <span className="sum-chip late">Late {cs.Late}</span>
          </div>
          <div className="exp-scroll">
            <table className="ch-table">
              <thead><tr>{EXP_COLS.map((col) => <th key={col.h}>{col.h}</th>)}</tr></thead>
              <tbody>
                {exRows.length ? exRows.slice(0, LIM).map((r, i) => (
                  <tr key={i}>
                    {EXP_COLS.map((col, ci) => {
                      if (ci === 0) return <td key={ci}>{i + 1}</td>;
                      const v = col.f(r);
                      if (ci === EXP_STATUS_COL) {
                        const st = normStatus(r[C.status]);
                        return <td key={ci}>{st ? <span className={'sum-chip ' + st.toLowerCase()}>{st}</span> : v}</td>;
                      }
                      return <td key={ci}>{v == null ? '' : v}</td>;
                    })}
                  </tr>
                )) : <tr><td colSpan={EXP_COLS.length} style={{ color: '#94a3b8' }}>Tidak ada data dengan pilihan ini.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="exp-foot">
          <span className="exp-note" id="expNote">
            {exRows.length > LIM
              ? 'Preview menampilkan ' + LIM + ' dari ' + exRows.length + ' baris — file PDF memuat semua baris.'
              : (exRows.length ? 'PDF memuat ' + exRows.length + ' baris (A4 landscape).' : '')}
          </span>
          <button type="button" className="exp-cancel" onClick={onClose}>Batal</button>
          <button type="button" className="exp-go" id="expGo" disabled={!exRows.length || busy} onClick={download}>⬇️ Download PDF</button>
        </div>
      </div>
    </div>
  );
}
