// Badge status Pre-Work (dipakai tabel Rest Time, tab FMS, dan Summary)
export function PreWorkBadge({ r }) {
  switch (r.code) {
    case 'LOADING': return <span className="badge" style={{ background: 'var(--table-header-bg)', color: 'var(--text-main)' }}>...</span>;
    case 'ERROR': return <span className="badge" style={{ background: 'var(--table-header-bg)', color: 'var(--text-main)' }} title="Sheet Pre-Work gagal dimuat">N/A</span>;
    case 'BELUM_SUBMIT': return <span className="badge alert-istirahat" style={{ whiteSpace: 'nowrap' }}>Belum Submit</span>;
    case 'EMPTY': return <span className="badge alert-reminder" style={{ whiteSpace: 'nowrap' }} title="Baris Pre-Work ada tapi kolom Status kosong">Status Kosong</span>;
    case 'FIT': return <span className="badge alert-disiplin">FIT</span>;
    case 'UNFIT': return <span className="badge alert-gancang">UNFIT</span>;
    default: return <span className="badge alert-reminder">{r.status}</span>;
  }
}
