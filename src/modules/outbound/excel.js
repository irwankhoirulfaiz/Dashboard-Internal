// Baca file Excel/CSV import & export grid destinasi (xlsx dimuat saat dipakai, supaya tidak ikut bundle awal).
import { getSortCode } from './sortCodes.js';
import { getAgingStatus } from './aggregate.js';

// File -> baris mentah sheet pertama (cellDates supaya kolom waktu jadi Date)
export async function readExcelRows(file) {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array', cellDates: true });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
}

// Baris export grid (urutan & judul kolom sama dengan versi lama)
export function gridExportRows(receivers) {
  return receivers.map((row) => ({
    'Sort Code': getSortCode(row.name), 'Status': getAgingStatus(row).label, 'Receiver Name': row.name,
    'HV': row.hv, 'Liquid': row.liquid, 'Bulky': row.individual, 'Non-Bulky': row.assisted, 'Total Parcel': row.total,
    'D-Day': row.d0, 'D-1': row.d1, 'D-2': row.d2, 'D-3': row.d3, 'D-4': row.d4, 'D-5+': row.d5,
  }));
}

export async function exportGridXlsx(receivers, now = new Date()) {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.json_to_sheet(gridExportRows(receivers));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Aging Grid');
  XLSX.writeFile(wb, 'Aging_Grid_Export_' + now.toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.xlsx');
}
