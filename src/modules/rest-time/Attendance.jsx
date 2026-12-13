import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ATTN_LOG_MAX, ATTN_SUM_MODES, attnBuildRows, attnComputeMerge, attnCsv, attnDrillCsv, attnDrillFilterItems, attnDrillItems, attnInfoText, attnMasterMissing,
  attnParseCsv, attnPeriodLabel, attnPreviewWarnings, attnPvRange, attnSubmitParts, attnSumBase, attnSumClass, attnSumCsv, attnSumPct, attnSumVisible,
  attnSummaryData, attnUtc, attnUtcYmd, attnVisibleRows,
} from './attendance.js';
import { PREWORK_MAX_AGE_HOURS } from './prework.js';
import { fixTimeInput, getWorkingDateStr, maskTimeInput } from './time.js';
import { PreWorkBadge } from './Badges.jsx';

const ST_CLASS = { 'On Time': 'alert-disiplin', 'Late In': 'alert-istirahat', 'Early In': 'badge-dept' };
const todayStr = () => getWorkingDateStr(new Date());
const grayBtn = { backgroundColor: '#64748b' };

function download(csv, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function PwBadge({ x }) {
  if (x.pw.code === 'EXPIRED') return <span className="badge alert-reminder" style={{ whiteSpace: 'nowrap' }} title={'Submit Pre-Work lebih dari ' + PREWORK_MAX_AGE_HOURS + ' jam sebelum Clock In. Wajib submit ulang sebelum Clock In.'}>⌛ Expired</span>;
  return <PreWorkBadge r={x.pw} />;
}
function SubmitCell({ ts, refDate }) {
  const p = attnSubmitParts(ts, refDate);
  if (!p) return <span style={{ color: 'var(--text-muted)' }}>-</span>;
  return <span className="badge badge-time" style={{ cursor: 'default' }} title={'Submit: ' + p.tgl + ' ' + p.jam}>{p.jam}{p.beda && <> <small style={{ opacity: 0.7 }}>({p.ddmm})</small></>}</span>;
}
const OverlayBox = ({ id, children, onBackdrop }) => <div id={id} className="modal-overlay" style={{ display: 'flex' }} onClick={onBackdrop ? (e) => { if (e.target === e.currentTarget) onBackdrop(); } : undefined}>{children}</div>;

// ===== Preview sebelum import disimpan =====
export function PreviewModal({ pending, att, master, onCancel, onConfirm }) {
  const res = pending.res;
  const m = useMemo(() => attnComputeMerge(att.rows, res.list), [att.rows, res]);
  const mm = useMemo(() => attnMasterMissing(master, res.list), [master, res]);
  const warns = attnPreviewWarnings(att.rows, res, mm);
  const show = mm.missing.slice(0, 10).map((x) => x.opsId + (x.name ? ' (' + x.name + ')' : '')).join(', ');
  const ignored = [res.skipped ? res.skipped + ' baris tanpa Clock In diabaikan' : '', res.excluded ? res.excluded + ' absen dept lain diabaikan (hanya SOC Operator, EHA Operator, Cache Operator & SOC PIC)' : ''].filter(Boolean).join(' · ');
  return (
    <OverlayBox id="attnPreviewModal">
      <div className="modal-box" style={{ width: 600, maxWidth: '95vw', maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}>
        <h3>🔍 Preview Import Raw Attendance</h3>
        <p id="attnPvFile" style={{ wordBreak: 'break-all', marginBottom: 8 }}>{'📄 ' + pending.fileName}</p>
        <div id="attnPvHead" style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--text-main)', padding: '10px 12px', background: 'var(--table-header-bg)', borderRadius: 8, marginBottom: 10 }}>
          <b>{m.added}</b> baru · <b>{m.updated}</b> diperbarui · rentang <b>{attnPvRange(res.min, res.max)}</b>{mm.loaded && <> · <b>{mm.missing.length}</b> OpsID belum ada di master</>}
        </div>
        <div id="attnPvWarn">{warns.map((w) => <div className="attn-pv-warn" key={w}>{w}</div>)}</div>
        <div id="attnPvDetail" style={{ overflow: 'auto' }}>
          <div className="attn-pv-line">🆕 <b>{'Baru: ' + m.added + ' absen'}</b> akan ditambahkan.</div>
          <div className="attn-pv-line">🔄 <b>{'Diperbarui: ' + m.updated + ' absen'}</b>{m.updated
            ? <> — baris lama dengan OpsID + tanggal yang sama akan <u>ditimpa</u> ({m.changed} isinya berubah, {m.updated - m.changed} sama persis).</>
            : ' — tidak ada baris lama yang ditimpa.'}</div>
          <div className="attn-pv-line">📅 <b>Rentang file:</b> {res.min} s/d {res.max}{m.hadOld && <><br /><span style={{ color: 'var(--text-muted)' }}>Total setelah digabung: {m.merged.length} absen.</span></>}</div>
          {mm.loaded && (
            <div className="attn-pv-line">👤 <b>{'OpsID belum ada di master: ' + mm.missing.length}</b>{mm.missing.length
              ? <><br /><span style={{ color: 'var(--text-muted)' }}>{show}{mm.missing.length > 10 ? ', dan ' + (mm.missing.length - 10) + ' lainnya' : ''}</span></>
              : ' — semua sudah terdaftar.'}</div>
          )}
          {ignored && <div className="attn-pv-line">ℹ️ {ignored}</div>}
        </div>
        <p style={{ margin: '10px 0 0', fontSize: 11.5 }}>Belum ada data yang disimpan. Data baru masuk setelah klik <b>Simpan</b>.</p>
        <div className="modal-actions">
          <button type="button" className="btn-primary" style={grayBtn} onClick={onCancel}>Batal</button>
          <button type="button" className="btn-success" onClick={() => onConfirm(m)}>💾 Simpan</button>
        </div>
      </div>
    </OverlayBox>
  );
}

// ===== Update Log =====
export function ImportLogModal({ att, onClose }) {
  const logRange = (e) => (e.min ? (e.min === e.max ? e.min : e.min + ' s/d ' + e.max) : '-');
  const cell = (txt, extra, title) => <td style={{ padding: '7px 10px', borderTop: '1px solid var(--border-color)', color: 'var(--text-main)', ...extra }} title={title}>{String(txt)}</td>;
  const num = (v) => (v == null ? '-' : v);
  const row = (e, k) => (
    <tr key={k}>{cell(e.at || '-', { whiteSpace: 'nowrap' })}{cell(e.by || '-')}{cell(e.file || '-', { wordBreak: 'break-all' }, e.file)}
      {cell(num(e.added), { textAlign: 'center' })}{cell(num(e.updated), { textAlign: 'center' })}{cell(num(e.total), { textAlign: 'center' })}{cell(logRange(e), { whiteSpace: 'nowrap' })}</tr>
  );
  let rows = att.importLog.map((e) => row(e, e.key)), note;
  if (!att.importLog.length && att.legacyMeta && att.legacyMeta.importedBy) {
    const m = att.legacyMeta;
    rows = [row({ at: m.importedAt, by: m.importedBy, file: m.fileName, total: m.count, min: m.min, max: m.max }, 'legacy')];
    note = 'Baru import terakhir yang tercatat (import sebelum fitur Update Log belum punya riwayat).';
  } else note = 'Riwayat siapa saja yang meng-import Raw Attendance FMS (terbaru di atas, maks ' + ATTN_LOG_MAX + ' entri).';
  return (
    <OverlayBox id="attnImportLogModal">
      <div className="modal-box" style={{ width: 880, maxWidth: '95vw', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}>
        <h3 style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>📜 Update Log — Import Raw Attendance</span>
          <button type="button" onClick={onClose} style={{ background: 'none', boxShadow: 'none', color: 'var(--text-muted)', fontSize: 18, padding: '0 6px' }}>✕</button>
        </h3>
        <p id="attnImportLogNote">{note}</p>
        <div style={{ overflow: 'auto', border: '1px solid var(--border-color)', borderRadius: 8 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr style={{ background: 'var(--table-header-bg)', color: 'var(--text-main)', textAlign: 'left' }}>
              <th style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>Waktu</th><th style={{ padding: '8px 10px' }}>Diimport oleh</th><th style={{ padding: '8px 10px' }}>File</th>
              <th style={{ padding: '8px 10px', textAlign: 'center' }}>Baru</th><th style={{ padding: '8px 10px', textAlign: 'center' }}>Diperbarui</th><th style={{ padding: '8px 10px', textAlign: 'center' }}>Total</th>
              <th style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>Rentang Tanggal</th>
            </tr></thead>
            <tbody id="attnImportLogBody">{rows.length ? rows : <tr><td colSpan={7} style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>Belum ada riwayat import.</td></tr>}</tbody>
          </table>
        </div>
        <div className="modal-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button type="button" className="btn-primary" onClick={onClose}>Tutup</button></div>
      </div>
    </OverlayBox>
  );
}

// ===== Tab: Pre-Work by Attendance FMS =====
export function AttendancePanel({ att, pwState, master, canDelete, showToast, email }) {
  const [f, setF] = useState({ start: '', end: '', timeFrom: '', timeTo: '', dept: 'All', status: 'All', search: '' });
  const [pending, setPending] = useState(null);
  const [logOpen, setLogOpen] = useState(false);
  const picker = useRef(null);
  const setField = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  // Tanggal awal: hari ini kalau ada di rentang data, kalau tidak hari terakhir data. Dipaksa ulang setelah import (stamp naik).
  useEffect(() => {
    if (!att.meta) return;
    setF((s) => {
      if (s.start && !att.stamp) return s;
      const today = todayStr(), d = (today >= att.meta.min && today <= att.meta.max) ? today : att.meta.max;
      return { ...s, start: d, end: d };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [att.stamp, att.loaded]);
  useEffect(() => {
    if (att.meta && !f.start) { const today = todayStr(), d = (today >= att.meta.min && today <= att.meta.max) ? today : att.meta.max; setF((s) => ({ ...s, start: d, end: d })); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [att.meta]);

  const depts = useMemo(() => Array.from(new Set(att.rows.map((r) => r.dept).filter(Boolean))).sort(), [att.rows]);
  const dept = depts.indexOf(f.dept) >= 0 ? f.dept : 'All';
  const v = useMemo(() => attnVisibleRows(att.rows, { ...f, dept }, pwState), [att.rows, f, dept, pwState]); // eslint-disable-line react-hooks/exhaustive-deps
  const cnt = (g) => v.base.filter(g).length;
  const na = cnt((x) => x.group === 'na');

  async function onFile(file) {
    if (!file) return;
    try {
      let rows;
      if (/\.xlsx?$/i.test(file.name)) {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
        rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
      } else rows = attnParseCsv(await file.text());
      const res = attnBuildRows(rows);
      if (res.error) { showToast('❌ ' + res.error, 'err'); return; }
      if (!res.list.length) { showToast('⚠️ Tidak ada absen valid di file ini (butuh SOC Operator / EHA Operator / Cache Operator / SOC PIC dengan Clock In). Import dibatalkan.', 'info'); return; }
      setPending({ fileName: file.name, res });
    } catch (err) { console.error(err); showToast('❌ Gagal membaca file attendance.', 'err'); }
  }
  function confirmImport() {
    const p = pending; if (!p) return;
    setPending(null);
    const res = p.res, m = attnComputeMerge(att.rows, res.list); // dihitung ulang thd data terbaru (bisa berubah kalau orang lain import saat preview terbuka)
    const mDates = m.merged.map((r) => r.date).sort();
    const importedAt = getWorkingDateStr(new Date()) + ' ' + new Date().toTimeString().slice(0, 5);
    const meta = {
      fileName: p.fileName + (m.hadOld ? ' (digabung dgn data lama)' : ''), count: m.merged.length, min: mDates[0] || res.min, max: mDates[mDates.length - 1] || res.max,
      skipped: res.skipped, excluded: res.excluded, importedBy: email || 'unknown', importedAt,
    };
    const logEntry = { ts: Date.now(), at: meta.importedAt, by: meta.importedBy, file: p.fileName, added: m.added, updated: m.updated, total: m.merged.length, min: meta.min, max: meta.max, inFile: res.list.length, skipped: res.skipped, excluded: res.excluded };
    att.save(m.merged, meta, logEntry);
    if (m.hadOld) showToast('➕ ' + m.added + ' absen baru, 🔄 ' + m.updated + ' diperbarui. Total sekarang ' + m.merged.length + '.', 'ok');
  }
  function exportCsv() {
    if (!v.shown.length) { showToast('⚠️ Tidak ada data untuk diexport.', 'info'); return; }
    download(attnCsv(v.shown), 'PreWork_by_Attendance_' + f.start + '.csv');
  }
  const cardClick = (g) => setF((s) => ({ ...s, status: (g === 'All' || s.status === g) ? 'All' : g }));
  const card = (g, title, color, bg, sub, n, id, hint) => (
    <div className={'center-box' + (f.status !== 'All' && f.status === g ? ' attn-card-active' : '')} data-f={g} tabIndex={0} role="button" aria-pressed={f.status !== 'All' && f.status === g} title={hint}
      onClick={() => cardClick(g)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cardClick(g); } }}>
      <div className="box-title" style={{ color }}>{title}</div>
      <div className="actual-rest" style={{ background: bg, color }}><div>{sub}</div><div id={id} className="counter-num">{n}</div></div>
    </div>
  );

  return (
    <div className="main-layout" id="attnModule">
      <div className="input-panel" style={{ marginBottom: 0 }}>
        <h3>
          <span>📋 Pre-Work by Attendance FMS</span>
          <span id="attnFileInfo" style={{ fontSize: 11, fontWeight: 500, color: 'var(--text-muted)' }}>{att.meta ? attnInfoText(att.meta) : 'Belum ada data. Import Raw Attendance dari FMS (.csv / .xlsx).'}</span>
        </h3>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
          <input type="file" id="attnFilePicker" accept=".csv,.xlsx,.xls" style={{ display: 'none' }} ref={picker} onChange={(e) => { const file = e.target.files[0]; e.target.value = ''; onFile(file); }} />
          <button type="button" className="btn-primary" onClick={() => { if (!canDelete) { showToast('🚫 Kamu gak punya akses buat import data attendance. Hubungi admin kalau ini kesalahan.', 'err'); return; } picker.current.click(); }}>📥 Import Raw Attendance</button>
          <div className="form-group"><label>📅 Start Date :</label><input type="date" id="attnDateStart" style={{ width: 150 }} value={f.start} onChange={setField('start')} /></div>
          <div className="form-group"><label>📅 End Date :</label><input type="date" id="attnDateEnd" style={{ width: 150 }} value={f.end} onChange={setField('end')} /></div>
          <button type="button" className="btn-primary" style={grayBtn} onClick={() => { const t = todayStr(); setF((s) => ({ ...s, start: t, end: t })); }}>Hari Ini</button>
          <div className="form-group"><label>🕐 Filter Jam Clock In :</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="text" id="attnTimeFrom" placeholder="HH:mm" maxLength={5} inputMode="numeric" autoComplete="off" title="Dari jam (format 24 jam), contoh 05:30" style={{ width: 90, textAlign: 'center' }}
                value={f.timeFrom} onChange={(e) => setF((s) => ({ ...s, timeFrom: maskTimeInput(e.target.value) }))} onBlur={() => setF((s) => ({ ...s, timeFrom: fixTimeInput(s.timeFrom) }))} />
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', whiteSpace: 'nowrap' }}>s.d</span>
              <input type="text" id="attnTimeTo" placeholder="HH:mm" maxLength={5} inputMode="numeric" autoComplete="off" title="Sampai jam (format 24 jam), contoh 07:00" style={{ width: 90, textAlign: 'center' }}
                value={f.timeTo} onChange={(e) => setF((s) => ({ ...s, timeTo: maskTimeInput(e.target.value) }))} onBlur={() => setF((s) => ({ ...s, timeTo: fixTimeInput(s.timeTo) }))} />
            </div></div>
          <button type="button" className="btn-primary" style={grayBtn} title="Kosongkan filter jam" onClick={() => setF((s) => ({ ...s, timeFrom: '', timeTo: '' }))}>✕ Reset Jam</button>
          <div className="form-group"><label>Dept :</label><select id="attnFilterDept" style={{ width: 150 }} value={dept} onChange={setField('dept')}><option value="All">All Dept</option>{depts.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
          <div className="form-group"><label>Status Pre-Work :</label>
            <select id="attnFilterStatus" style={{ width: 150 }} value={f.status} onChange={setField('status')}>
              <option value="All">All Status</option><option value="belum">Belum Isi</option><option value="sudah">Sudah Isi</option><option value="unfit">UNFIT</option>
            </select></div>
          <div className="form-group"><label>Cari :</label><input type="text" id="attnSearch" placeholder="Nama / OpsID..." style={{ width: 150 }} value={f.search} onChange={setField('search')} /></div>
          <button type="button" className="btn-success" onClick={exportCsv}>📊 Export Excel</button>
          <button type="button" className="btn-primary" style={{ backgroundColor: '#475569' }} title="Riwayat siapa saja yang Import Raw Attendance" onClick={() => setLogOpen(true)}>📜 Update Log</button>
        </div>
      </div>

      <div className="center-box-wrapper" id="attnCards">
        {card('All', 'Total Absen FMS', '#0f766e', '#ccfbf1', '(Clock In)', v.base.length, 'attnTotal', 'Klik untuk tampilkan semua status')}
        {card('sudah', 'Sudah Isi', '#047857', '#d1fae5', '(Pre-Work)', cnt((x) => x.group === 'sudah'), 'attnSudah', 'Klik untuk filter: Sudah Isi (klik lagi untuk reset)')}
        {card('belum', 'Belum Isi', '#b91c1c', '#fee2e2', '(Pre-Work)', cnt((x) => x.group === 'belum'), 'attnBelum', 'Klik untuk filter: Belum Isi (klik lagi untuk reset)')}
        {card('unfit', 'UNFIT', '#a16207', '#fef9c3', '(Take Out)', cnt((x) => x.pw.code === 'UNFIT'), 'attnUnfit', 'Klik untuk filter: UNFIT (klik lagi untuk reset)')}
      </div>
      <div id="attnNote" style={{ fontSize: 12, color: 'var(--text-muted)', display: na ? 'block' : 'none' }}>{na ? '⚠️ ' + na + ' operator belum bisa dicek: sheet Pre-Work masih dimuat atau gagal dimuat. Statusnya tampil N/A.' : ''}</div>

      <div className="table-container">
        <table className="data-table" id="attnTable">
          <thead><tr>
            <th style={{ width: '7%' }}>Date</th><th style={{ width: '8%' }}>OpsID</th><th style={{ width: '15%' }}>Name</th><th style={{ width: '9%' }}>Agency</th><th style={{ width: '9%' }}>Departement</th>
            <th style={{ width: '14%' }}>Shift</th><th style={{ width: '8%' }}>Clock In FMS</th><th style={{ width: '8%' }}>Status Absen</th><th style={{ width: '10.5%' }}>Pre-Work Status</th><th style={{ width: '11.5%' }}>Jam Submit Pre-Work</th>
          </tr></thead>
          <tbody id="attnTableBody">
            {!v.shown.length ? <tr><td colSpan={10} style={{ padding: 28, color: 'var(--text-muted)' }}>{att.rows.length ? 'Tidak ada operator yang cocok dengan filter dan tanggal ini.' : 'Import Raw Attendance dari FMS untuk mulai mengecek Pre-Work.'}</td></tr> : v.shown.map((x) => {
              const r = x.r;
              return (
                <tr key={r.opsId + '|' + r.date} className={x.group === 'belum' || x.pw.code === 'UNFIT' ? 'row-gancang' : undefined}>
                  <td>{r.date}</td><td><span className="badge badge-dept">{r.opsId}</span></td>
                  <td style={{ textAlign: 'left', fontWeight: 600 }}>{r.name}</td><td><span className="badge badge-dept" style={{ fontWeight: 500 }}>{r.agency}</span></td>
                  <td><span className="badge badge-dept">{r.dept}</span></td><td>{r.shiftName}</td>
                  <td><span className="badge badge-time" style={{ cursor: 'default' }}>{r.time.slice(0, 5)}</span></td>
                  <td><span className={'badge ' + (ST_CLASS[r.status] || 'badge-dept')}>{r.status || '-'}</span></td>
                  <td><PwBadge x={x} /></td><td><SubmitCell ts={x.pw.ts} refDate={r.date} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pending && <PreviewModal pending={pending} att={att} master={master} onCancel={() => { setPending(null); showToast('Import dibatalkan. Data tidak berubah.', 'info'); }} onConfirm={confirmImport} />}
      {logOpen && <ImportLogModal att={att} onClose={() => setLogOpen(false)} />}
    </div>
  );
}

// ===== Drill-down: klik angka % -> daftar operator Sudah / Belum submit =====
function DrillModal({ d, onClose, showToast }) {
  const [filter, setFilter] = useState('all');
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const items = d.items;
  const n = (g) => attnDrillFilterItems(items, g).length;
  const list = attnDrillFilterItems(items, filter);
  const tab = (g, label) => <button type="button" key={g} className={'tab-btn' + (filter === g ? ' active' : '')} id={'attnDrillTab_' + g} onClick={() => setFilter(g)}>{label}</button>;
  return (
    <OverlayBox id="attnDrillModal" onBackdrop={onClose}>
      <div className="modal-box" style={{ width: 1050, maxWidth: '96vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
        <h3 id="attnDrillTitle" style={{ marginBottom: 4 }}>{'📋 Detail Submit Pre-Work — ' + (d.vendor === '*' ? 'Semua Vendor' : d.vendor)}</h3>
        <p id="attnDrillSub" style={{ marginBottom: 10 }}>{'Periode: ' + d.periodLabel + ' (' + d.mode + ')'}</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
          {tab('all', 'Semua (' + items.length + ')')}{tab('belum', '❌ Belum Submit (' + n('belum') + ')')}{tab('sudah', '✅ Sudah Submit (' + n('sudah') + ')')}{tab('unfit', '⚠️ Un-Fit (' + n('unfit') + ')')}
          <button type="button" className="btn-success" style={{ marginLeft: 'auto' }} onClick={() => {
            if (!list.length) { showToast('⚠️ Tidak ada data untuk diexport.', 'info'); return; }
            download(attnDrillCsv(list), 'PreWork_Detail_' + d.meta.replace(/[^A-Za-z0-9]+/g, '_') + '_' + filter + '.csv');
          }}>📊 Export Excel</button>
          <button type="button" className="btn-primary" style={grayBtn} onClick={onClose}>✕ Tutup</button>
        </div>
        <div className="table-container" style={{ overflow: 'auto', minHeight: 120 }}>
          <table className="data-table" style={{ tableLayout: 'auto' }}>
            <thead><tr><th>Date</th><th>OpsID</th><th style={{ textAlign: 'left' }}>Name</th><th>Agency</th><th>Departement</th><th>Shift</th><th>Clock In FMS</th><th>Pre-Work Status</th><th>Jam Submit Pre-Work</th></tr></thead>
            <tbody id="attnDrillBody">
              {!list.length ? <tr><td colSpan={9} style={{ padding: 22, color: 'var(--text-muted)' }}>Tidak ada data.</td></tr> : list.map((x) => {
                const r = x.r;
                return (
                  <tr key={r.opsId + '|' + r.date} className={x.group !== 'sudah' || x.pw.code === 'UNFIT' ? 'row-gancang' : undefined}>
                    <td>{r.date}</td><td><span className="badge badge-dept">{r.opsId}</span></td><td style={{ textAlign: 'left', fontWeight: 600 }}>{r.name}</td>
                    <td><span className="badge badge-dept" style={{ fontWeight: 500 }}>{r.agency}</span></td><td><span className="badge badge-dept">{r.dept}</span></td><td>{r.shiftName}</td>
                    <td><span className="badge badge-time" style={{ cursor: 'default' }}>{String(r.time || '').slice(0, 5)}</span></td>
                    <td><PwBadge x={x} /></td><td><SubmitCell ts={x.pw.ts} refDate={r.date} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </OverlayBox>
  );
}

function SumCell({ c, mode, k, vendor, onDrill }) {
  if (!c || !c.t) return <td className="sum-cell" style={{ color: 'var(--text-muted)' }}>-</td>;
  const pct = attnSumPct(c);
  return (
    <td className={'sum-cell ' + attnSumClass(pct)} title="Klik untuk lihat operator yang sudah / belum submit" onClick={() => onDrill(mode, k, vendor)}>
      <b>{pct.toFixed(1) + '%'}</b><small>{c.s + ' / ' + c.t}</small>{c.u ? <small style={{ fontWeight: 700 }}>{'⚠️ Un-Fit ' + c.u}</small> : null}
    </td>
  );
}

// ===== Tab: Summary Achievement per Vendor =====
export function SummaryPanel({ att, pwState, showToast }) {
  const [f, setF] = useState({ start: '', end: '', dept: 'All' });
  const [drill, setDrill] = useState(null);
  // Pertama kali ada data: default = seluruh rentang data yang sudah diimport
  useEffect(() => {
    if (!f.start && !f.end && att.rows.length) { const dates = att.rows.map((r) => r.date).sort(); setF((s) => ({ ...s, start: dates[0], end: dates[dates.length - 1] })); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [att.rows]);
  const depts = useMemo(() => Array.from(new Set(att.rows.map((r) => r.dept).filter(Boolean))).sort(), [att.rows]);
  const dept = depts.indexOf(f.dept) >= 0 ? f.dept : 'All';
  const b = useMemo(() => attnSumBase(att.rows, { ...f, dept }, pwState), [att.rows, f, dept, pwState]); // eslint-disable-line react-hooks/exhaustive-deps
  const dd = useMemo(() => { const o = {}; ATTN_SUM_MODES.forEach((m) => { o[m[0]] = attnSummaryData(m[0], b); }); return o; }, [b]);
  const na = b.base.filter((x) => x.group === 'na').length;
  const g = dd.daily;
  const cards = g.vendors.map((a) => [a, g.grand[a]]); if (g.vendors.length) cards.push(['Total', g.grandAll]);

  function quick(kind) {
    const today = todayStr();
    if (kind === 'today') setF((s) => ({ ...s, start: today, end: today }));
    else if (kind === '7d') { const d = attnUtc(today); d.setUTCDate(d.getUTCDate() - 6); setF((s) => ({ ...s, start: attnUtcYmd(d), end: today })); }
    else if (kind === 'month') setF((s) => ({ ...s, start: today.slice(0, 8) + '01', end: today }));
    else { const dates = att.rows.map((r) => r.date).sort(); setF((s) => ({ ...s, start: dates[0] || '', end: dates[dates.length - 1] || '' })); }
  }
  function openDrill(mode, key, vendor) {
    const items = attnDrillItems(b, mode, key, vendor);
    const pl = key === '*' ? 'Seluruh rentang ' + b.start + ' s/d ' + b.end : attnPeriodLabel(key, mode);
    setDrill({ items, mode, vendor, periodLabel: pl, meta: (vendor === '*' ? 'Semua Vendor' : vendor) + ' · ' + pl });
  }
  function exportCsv() {
    if (!b.base.length) { showToast('⚠️ Tidak ada data untuk diexport.', 'info'); return; }
    download(attnSumCsv(b), 'PreWork_Achievement_per_Vendor_' + b.start + '_' + b.end + '.csv');
  }
  const tableFor = (mode, id, title) => {
    if (!attnSumVisible(mode, b)) return null;
    const d = dd[mode];
    return (
      <div className="input-panel" style={{ marginBottom: 0 }} key={mode}>
        <h3><span>{title}</span></h3>
        <div className="table-container" style={{ maxHeight: 380, overflow: 'auto' }}>
          <table className="data-table attn-sum-table" id={id}>
            {d.periods.length ? <thead><tr><th style={{ textAlign: 'left' }}>Periode</th>{d.vendors.map((a) => <th key={a}>{a}</th>)}<th>Total</th></tr></thead> : <thead />}
            <tbody>
              {!d.periods.length ? <tr><td style={{ padding: 22, color: 'var(--text-muted)' }}>{att.rows.length ? 'Tidak ada data absen pada rentang tanggal / dept ini.' : 'Import Raw Attendance dari FMS (tab Pre-Work by Attendance FMS) untuk melihat summary.'}</td></tr> : <>
                {d.periods.map((p) => (
                  <tr key={p.key}>
                    <td className="sum-period" title={p.partial ? 'Periode terpotong rentang tanggal' : undefined}>{p.label + (p.partial ? ' *' : '')}</td>
                    {d.vendors.map((a) => <SumCell key={a} c={p.cells[a]} mode={mode} k={p.key} vendor={a} onDrill={openDrill} />)}
                    <SumCell c={p.tot} mode={mode} k={p.key} vendor="*" onDrill={openDrill} />
                  </tr>
                ))}
                <tr className="sum-total"><td className="sum-period">TOTAL (rentang tanggal)</td>
                  {d.vendors.map((a) => <SumCell key={a} c={d.grand[a]} mode={mode} k="*" vendor={a} onDrill={openDrill} />)}<SumCell c={d.grandAll} mode={mode} k="*" vendor="*" onDrill={openDrill} /></tr>
              </>}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="main-layout" id="attnSumModule">
      <div className="input-panel" style={{ marginBottom: 0 }}>
        <h3>
          <span>📈 Summary Achievement Submission Pre-Work per Vendor</span>
          <span id="attnSumInfo" style={{ fontSize: 11, fontWeight: 500, color: 'var(--text-muted)' }}>{b.start ? b.start + ' s/d ' + b.end + ' · ' + b.base.length + ' absen' : 'Belum ada data. Import Raw Attendance di tab Pre-Work by Attendance FMS.'}</span>
        </h3>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
          <div className="form-group"><label>📅 Start Date :</label><input type="date" id="attnSumStart" style={{ width: 150 }} value={f.start} onChange={(e) => setF((s) => ({ ...s, start: e.target.value }))} /></div>
          <div className="form-group"><label>📅 End Date :</label><input type="date" id="attnSumEnd" style={{ width: 150 }} value={f.end} onChange={(e) => setF((s) => ({ ...s, end: e.target.value }))} /></div>
          {[['today', 'Hari Ini'], ['7d', '7 Hari'], ['month', 'Bulan Ini'], ['all', 'Semua Data']].map(([k, label]) => <button type="button" key={k} className="btn-primary" style={grayBtn} onClick={() => quick(k)}>{label}</button>)}
          <div className="form-group"><label>Dept :</label><select id="attnSumDept" style={{ width: 150 }} value={dept} onChange={(e) => setF((s) => ({ ...s, dept: e.target.value }))}><option value="All">All Dept</option>{depts.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
          <button type="button" className="btn-success" onClick={exportCsv}>📊 Export Excel</button>
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 10 }}>Achievement = Sudah Isi Pre-Work ÷ Total Clock In FMS, per Agency (vendor). Data dari Raw Attendance yang diimport di tab Pre-Work by Attendance FMS. Tanda * = periode terpotong rentang tanggal.</div>
      </div>
      <div className="center-box-wrapper" id="attnSumCards">
        {cards.map((x) => { const pct = attnSumPct(x[1]); return (
          <div className={'attn-sum-card ' + attnSumClass(pct)} key={x[0]}><div className="nm">{x[0]}</div><div className="pc">{pct.toFixed(1) + '%'}</div><div className="ct">{x[1].s + ' / ' + x[1].t + ' submit'}</div>
            {x[1].u ? <div className="ct" style={{ fontWeight: 800 }}>{'⚠️ Un-Fit ' + x[1].u}</div> : null}</div>
        ); })}
      </div>
      <div id="attnSumNote" style={{ fontSize: 12, color: 'var(--text-muted)', display: na ? 'block' : 'none' }}>{na ? '⚠️ ' + na + ' operator belum bisa dicek: sheet Pre-Work masih dimuat atau gagal dimuat. Dihitung belum submit sementara.' : ''}</div>
      {tableFor('daily', 'attnSumTblDaily', '📅 Achievement Daily Submission')}
      {tableFor('weekly', 'attnSumTblWeekly', '🗓️ Achievement Weekly Submission')}
      {tableFor('monthly', 'attnSumTblMonthly', '📆 Achievement Monthly Submission')}
      {drill && <DrillModal d={drill} onClose={() => setDrill(null)} showToast={showToast} />}
    </div>
  );
}
