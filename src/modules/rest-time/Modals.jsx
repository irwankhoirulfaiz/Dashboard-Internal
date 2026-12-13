import { useEffect, useRef, useState } from 'react';
import { PDA_SERIAL_NUMBERS, STATION_LIST, getStationBadgeClass } from './pdaData.js';
import { PREWORK_MAX_AGE_HOURS } from './prework.js';
import { formatTime, restOvertimeMinutes } from './time.js';

const labelStyle = { fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' };
const mono = (v) => <b style={{ fontFamily: 'monospace', color: 'var(--text-main)' }}>{v}</b>;
const strong = (v) => <b style={{ color: 'var(--text-main)' }}>{v}</b>;
const hhmm = (ts) => new Date(ts).toTimeString().slice(0, 5);
// Tombol "Oke" baru difokuskan setelah jeda singkat. Kalau langsung autoFocus, tombol Enter dari scanner (yang memicu popup)
// ikut "menekan" tombol Oke begitu popup muncul, sehingga popup langsung tertutup sebelum sempat terbaca.
function OkButton({ children, onClick }) {
  const ref = useRef(null);
  useEffect(() => { const id = setTimeout(() => { if (ref.current) ref.current.focus(); }, 300); return () => clearTimeout(id); }, []);
  return <button type="button" className="btn-primary" ref={ref} onClick={onClick}>{children}</button>;
}
const Overlay = ({ id, children }) => <div id={id} className="modal-overlay" style={{ display: 'flex' }}>{children}</div>;

// Isi popup blokir Check In (Pre-Work / Shift 00.00 / karyawan baru) — teks dipindah dari checkin-blockers.js
export function buildBlockModal(kind, opsId, name, r) {
  const who = <>{mono(opsId)}{name ? ' - ' + name : ''}</>;
  if (kind === 'early') {
    return { icon: '⏰', title: 'Check In Terlalu Awal!', main: strong('Check In Wajib di atas Jam 00.00'),
      sub: <>OpsID {who} (Shift 00.00) belum boleh Check In sebelum jam 00.00. Silakan Scan lagi setelah jam 00.00.</> };
  }
  if (kind === 'restQuota') {
    return { icon: '⏳', title: 'Kuota Istirahat Penuh!', main: <>Break Out ditahan. Maksimal {strong(r.percent + '%')} MP Operator boleh istirahat bersamaan ({strong(r.max)} dari {strong(r.total)} MP Operator aktif). Tunggu {strong('ada yang Break In')} dulu, lalu Scan lagi.</>,
      sub: <>OpsID {who} · sedang istirahat {strong(r.resting + ' / ' + r.max)}. Scan ini belum tercatat.</> };
  }
  if (kind === 'unknown') {
    return { icon: '🆕', title: 'Karyawan Baru', main: strong('Tolong Update Raw Staff Profile'),
      sub: <>OpsID {mono(opsId)} belum ada di Database Karyawan. Scan belum tercatat. Update Raw Staff Profile dulu, lalu Scan lagi.</> };
  }
  switch (r.code) {
    case 'UNFIT':
      return { icon: '🚫', title: 'Status Pre-Work UNFIT!', main: <>Check In diblokir. {strong('Take Out / Dipulangkan')}, gak boleh masuk area kerja.</>, sub: <>OpsID {who} berstatus UNFIT di Pre-Work hari ini.</> };
    case 'EXPIRED':
      return { icon: '⌛', title: 'Pre-Work Expired!', main: <>Check In diblokir. {strong('Pre-Work Expired')} : Silahkan melakukan {strong('pengisian Ulang')}, lalu Scan lagi.</>,
        sub: <>OpsID {who} submit Pre-Work jam {hhmm(r.ts)}, lebih dari {PREWORK_MAX_AGE_HOURS} jam sebelum Check In.</> };
    case 'BEFORE_MIDNIGHT':
      return { icon: '📝', title: 'Pre-Work Disubmit Sebelum Jam 00.00!', main: <>Check In diblokir. {strong('Submitten PreWork Wajib diatas Jam 00.00')} : Silahkan melakukan {strong('Pengisian Ulang')}, lalu Scan lagi.</>,
        sub: <>OpsID {who} submit Pre-Work jam {hhmm(r.ts)} (sebelum 00.00 tanggal Check In).</> };
    case 'BELUM_SUBMIT':
      return { icon: '📝', title: 'Pre-Work Belum Disubmit!', main: <>Check In diblokir. {strong('Wajib Melakukan Pengisian Ulang')} Pre-Work, lalu Scan lagi.</>, sub: <>OpsID {who} belum ada Pre-Work yang kebaca untuk hari ini.</> };
    default:
      return { icon: '📝', title: 'Status Pre-Work Tidak Valid!', main: <>Check In diblokir. {strong('Wajib Melakukan Pengisian Ulang')} Pre-Work, lalu Scan lagi.</>,
        sub: <>Pre-Work OpsID {who} kebaca, tapi kolom Status-nya {r.status ? <>tidak valid ({strong(r.status)})</> : 'kosong'}.</> };
  }
}

export function BlockModal({ data, onClose }) {
  return (
    <Overlay id="preWorkBlockModal">
      <div className="modal-box" style={{ width: 420, textAlign: 'center' }}>
        <div id="preWorkBlockIcon" style={{ fontSize: 38, lineHeight: 1, marginBottom: 6 }}>{data.icon}</div>
        <h3 id="preWorkBlockTitle" style={{ color: '#b91c1c', textAlign: 'center' }}>{data.title}</h3>
        <p id="preWorkBlockMain" style={{ textAlign: 'center' }}>{data.main}</p>
        <p id="preWorkBlockSub" style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>{data.sub}</p>
        <div className="modal-actions" style={{ justifyContent: 'center' }}><OkButton onClick={onClose}>Oke</OkButton></div>
      </div>
    </Overlay>
  );
}

export function NotCheckedInModal({ opsId, onClose }) {
  return (
    <Overlay id="notCheckedInModal">
      <div className="modal-box" style={{ width: 420, textAlign: 'center' }}>
        <div style={{ fontSize: 38, lineHeight: 1, marginBottom: 6 }}>🚫</div>
        <h3 style={{ color: '#b91c1c', textAlign: 'center' }}>Terdeteksi Belum Check In</h3>
        <p style={{ textAlign: 'center' }}>silahkan Scan OpsID di Area Security</p>
        <p style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>OpsID <b id="notCheckedInOpsId" style={{ fontFamily: 'monospace', color: 'var(--text-main)' }}>{opsId}</b> belum ada Check In aktif di modul Rest Time, jadi belum bisa Pinjam PDA.</p>
        <div className="modal-actions" style={{ justifyContent: 'center' }}><OkButton onClick={onClose}>Oke</OkButton></div>
      </div>
    </Overlay>
  );
}

export function LockModal({ data, onClose }) {
  return (
    <Overlay id="lockAlertModal">
      <div className="modal-box" style={{ width: 420, textAlign: 'center' }}>
        <div style={{ fontSize: 38, lineHeight: 1, marginBottom: 6 }}>🔒</div>
        <h3 style={{ color: '#b91c1c', textAlign: 'center' }}>PDA Ini Sedang Dipinjam!</h3>
        <p style={{ textAlign: 'center' }}>Locked by <b id="lockAlertName" style={{ color: 'var(--text-main)' }}>{data.name}</b> (<span id="lockAlertOpsId" style={{ fontFamily: 'monospace' }}>{data.opsId}</span>)</p>
        <p style={{ textAlign: 'center' }}>Otomatis kebuka lagi jam <b id="lockAlertExpiry" style={{ color: 'var(--text-main)' }}>{formatTime(data.expiry)}</b> (kalau belum di-"Kembali"-in duluan).</p>
        <div className="modal-actions" style={{ justifyContent: 'center' }}><OkButton onClick={onClose}>Oke</OkButton></div>
      </div>
    </Overlay>
  );
}

export function WrongDeviceModal({ data, onClose }) {
  return (
    <Overlay id="wrongDeviceModal">
      <div className="modal-box" style={{ width: 420, textAlign: 'center' }}>
        <div style={{ fontSize: 38, lineHeight: 1, marginBottom: 6 }}>🚫</div>
        <h3 style={{ color: '#b91c1c', textAlign: 'center' }}>Wajib Pinjam PDA yang Sama!</h3>
        <p style={{ textAlign: 'center' }}>PDA kamu sebelumnya berakhiran <b id="wrongDeviceSn" style={{ fontFamily: 'monospace', color: 'var(--text-main)' }}>{data.last5}</b>. Wajib pinjam PDA yang sama itu lagi, gak boleh pindah ke PDA lain.</p>
        <p style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>Bebas pilih PDA lain kalau statusnya udah "Kembali" di Sesi Kedua, atau udah lewat jam <b id="wrongDeviceExpiry" style={{ color: 'var(--text-main)' }}>{formatTime(data.expiry)}</b> (Check In + 9 Jam Kerja).</p>
        <div className="modal-actions" style={{ justifyContent: 'center' }}><OkButton onClick={onClose}>Oke</OkButton></div>
      </div>
    </Overlay>
  );
}

export function OperatorDetailModal({ item, station, onClose }) {
  const row = (label, id, val, extra) => (
    <div><div style={labelStyle}>{label}</div><div id={id} style={{ fontSize: 14, fontWeight: 600, ...extra }}>{val}</div></div>
  );
  return (
    <Overlay id="operatorDetailModal">
      <div className="modal-box" style={{ width: 380 }}>
        <h3 style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#b91c1c' }}>
          <span>👤 Detail Peminjam</span>
          <button type="button" onClick={onClose} style={{ background: 'none', boxShadow: 'none', color: 'var(--text-muted)', fontSize: 18, padding: '0 6px' }}>✕</button>
        </h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
          {row('Nama', 'operatorDetailName', item.name, { fontSize: 15, fontWeight: 700 })}
          {row('OpsID', 'operatorDetailOpsId', item.opsId, { fontFamily: 'monospace' })}
          {row('Serial Number', 'operatorDetailSn', item.snFull, { fontWeight: 700, color: '#e67e22', fontFamily: 'monospace' })}
          {row('Station', 'operatorDetailStation', station || 'Belum Diassign')}
        </div>
        <div className="modal-actions"><OkButton onClick={onClose}>Tutup</OkButton></div>
      </div>
    </Overlay>
  );
}

// Alarm: istirahat > 60 menit. Daftar karyawan bertambah kalau ada yang lembur lagi sebelum popup ditutup.
export function OvertimeModal({ items, now, onClose }) {
  return (
    <Overlay id="restOvertimeModal">
      <div className="modal-box" style={{ width: 420, maxHeight: '82vh', display: 'flex', flexDirection: 'column', textAlign: 'center' }}>
        <div style={{ fontSize: 38, lineHeight: 1, marginBottom: 6 }}>⏰</div>
        <h3 style={{ color: '#b91c1c', textAlign: 'center' }}>Istirahat Lebih dari 60 Menit! <span id="restOvertimeCount" style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>{items.length > 1 ? '(' + items.length + ' karyawan)' : ''}</span></h3>
        <div id="restOvertimeListBody" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10, overflowY: 'auto', paddingRight: 2 }}>
          {items.map((item) => (
            <div key={item.key} style={{ textAlign: 'left', background: 'var(--table-header-bg)', borderRadius: 8, padding: '12px 14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div><div style={labelStyle}>Nama</div><div style={{ fontSize: 15, fontWeight: 700 }}>{item.name}</div></div>
                <div style={{ textAlign: 'right' }}><div style={labelStyle}>Durasi</div><div style={{ fontSize: 14, fontWeight: 700, color: '#b91c1c' }}>{restOvertimeMinutes(item.breakOutTime, now)} Menit</div></div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 8 }}>
                <div><div style={labelStyle}>OpsID</div><div style={{ fontSize: 13, fontWeight: 600, fontFamily: 'monospace' }}>{item.opsId}</div></div>
                <div><div style={labelStyle}>Dept / Agency</div><div style={{ fontSize: 13, fontWeight: 600 }}>{item.dept + ' · ' + item.agency}</div></div>
                <div><div style={labelStyle}>Break Out</div><div style={{ fontSize: 13, fontWeight: 700 }}>{formatTime(item.breakOutTime)}</div></div>
              </div>
            </div>
          ))}
        </div>
        <div className="modal-actions" style={{ justifyContent: 'center' }}><OkButton onClick={onClose}>Oke, Sudah Ditindak</OkButton></div>
      </div>
    </Overlay>
  );
}

// Database Asset: daftar SN PDA -> station (SN tambahan disimpan di Firebase pdaStationMap)
export function DatabaseAssetModal({ t, pdaStationMap, canEdit, onAdd, onUpdate, onDelete, onClose }) {
  const [sn, setSn] = useState('');
  const [station, setStation] = useState(STATION_LIST[0]);
  const [err, setErr] = useState('');
  const sorted = Object.keys(pdaStationMap).sort();
  async function add() {
    setErr('');
    const v = sn.trim().toUpperCase();
    if (!v) { setErr('Isi Serial Number dulu bro.'); return; }
    if (pdaStationMap[v]) { setErr('SN ini udah terdaftar — edit langsung di tabel di bawah.'); return; }
    await onAdd(v, station);
    setSn('');
  }
  return (
    <Overlay id="databaseAssetModal">
      <div className="modal-box" style={{ width: 560, maxWidth: '95vw', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}>
        <h3 style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>🗄️ Database Asset (SN PDA → Station)</span>
          <button type="button" onClick={onClose} style={{ background: 'none', boxShadow: 'none', color: 'var(--text-muted)', fontSize: 18, padding: '0 6px' }}>✕</button>
        </h3>
        <p id="databaseAssetPermNote" style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 8 }}>{canEdit ? t('dbAsset.permNoteEdit') : t('dbAsset.permNoteReadonly')}</p>
        {canEdit && (
          <div id="databaseAssetAddForm" style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            <input type="text" id="newAssetSn" placeholder={t('dbAsset.snPlaceholder')} value={sn} onChange={(e) => setSn(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') add(); }} style={{ flex: 1, minWidth: 180, fontFamily: 'monospace', textTransform: 'uppercase' }} />
            <select id="newAssetStation" style={{ width: 150 }} value={station} onChange={(e) => setStation(e.target.value)}>{STATION_LIST.map((st) => <option key={st} value={st}>{st}</option>)}</select>
            <button type="button" className="btn-primary" onClick={add}>+ <span>{t('btn.tambah')}</span></button>
          </div>
        )}
        <div className="modal-error" id="databaseAssetError">{err}</div>
        <div style={{ overflowY: 'auto', flex: 1, border: '1px solid var(--border-color)', borderRadius: 8 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead style={{ position: 'sticky', top: 0, background: 'var(--table-header-bg)' }}>
              <tr><th style={{ textAlign: 'left', padding: 8 }}>{t('dbAsset.serialNumber')}</th><th style={{ textAlign: 'left', padding: 8, width: 160 }}>{t('filter.station')}</th><th style={{ textAlign: 'center', padding: 8, width: 70 }}>{t('table.action')}</th></tr>
            </thead>
            <tbody id="databaseAssetTableBody">
              {!sorted.length ? <tr><td colSpan={3} style={{ textAlign: 'center', padding: 16, color: 'var(--text-muted)' }}>{t('dbAsset.noData')}</td></tr> : sorted.map((s) => (
                <tr key={s}>
                  <td style={{ padding: '6px 8px', fontFamily: 'monospace' }}>{s}{PDA_SERIAL_NUMBERS.indexOf(s) === -1 ? '' : ''}</td>
                  <td style={{ padding: '6px 8px' }}>
                    {canEdit
                      ? <select value={pdaStationMap[s]} onChange={(e) => onUpdate(s, e.target.value)} style={{ width: '100%', fontSize: 12, padding: 4 }}>{STATION_LIST.map((st) => <option key={st} value={st}>{st}</option>)}</select>
                      : <span className={'badge ' + getStationBadgeClass(pdaStationMap[s])}>{pdaStationMap[s] || t('dbAsset.notAssigned')}</span>}
                  </td>
                  <td style={{ padding: '6px 8px', textAlign: 'center' }}>{canEdit && <button type="button" className="btn-action-del" onClick={() => onDelete(s)}>{t('btn.hapus')}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="modal-actions"><button type="button" className="btn-primary" onClick={onClose}>Tutup</button></div>
      </div>
    </Overlay>
  );
}
