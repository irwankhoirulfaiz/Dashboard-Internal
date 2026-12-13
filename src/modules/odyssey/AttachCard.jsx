import { badgeClassFor, fmtTime } from './engine/load-data.js';

// Tabel trip terlampir di bawah balasan (dulu renderAttachCard() yang merakit string HTML; sekarang JSX, jadi data otomatis di-escape)
export default function AttachCard({ units }) {
  if (!units || !units.length) return null;
  return (
    <div className="attach-card">
      <table>
        <thead><tr><th>Trip</th><th>No Truk</th><th>Vendor</th><th>Berangkat</th><th>Tiba</th><th>Status</th></tr></thead>
        <tbody>
          {units.map((u, i) => (
            <tr key={i}>
              <td>{u.tripNum || '-'}</td><td>{u.vehiclePlate || '-'}</td><td>{u.vendorName || '-'}</td>
              <td>{u.atdOrigin ? fmtTime(u.atdOrigin) : '-'}</td><td>{u.ataDest ? fmtTime(u.ataDest) : '-'}</td>
              <td><span className={'badge ' + badgeClassFor(u.status)}>{u.status || '-'}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
