import { C, fmtYmd, normStatus, pct, rowDate } from './sheet.js';
import { EXP_COLS, EXP_STATUS_COL, EXP_STATUS_LABEL, pdfTxt } from './exportMeta.js';

export function sortByDate(rows) {
  return rows.slice().sort((a, b) => { const da = rowDate(a), db = rowDate(b); return (da ? +da : 0) - (db ? +db : 0); });
}

export function expFilterNote(f) {
  const parts = [];
  if (f.shift) parts.push('Shift: ' + f.shift);
  if (f.type) parts.push('Trip Type: ' + f.type);
  const q = f.search.trim();
  if (q) parts.push('Cari: "' + q + '"');
  return parts.join(' | ');
}

// jsPDF + AutoTable dimuat saat dibutuhkan (dulu dari CDN), jadi tidak membebani load awal.
export async function downloadExportPdf({ rows, status, vendorLabel, filters }) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const cs = { Early: 0, Ontime: 0, Late: 0 };
  rows.forEach((r) => { const st = normStatus(r[C.status]); if (st) cs[st]++; });
  const judged = cs.Early + cs.Ontime + cs.Late;

  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(15, 23, 42);
  doc.text('Inbound Tracking - Palangka Raya DC', 10, 12);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(71, 85, 105);
  doc.text(pdfTxt('Periode: ' + fmtYmd(filters.from) + ' - ' + fmtYmd(filters.to) + '   |   Status: ' + EXP_STATUS_LABEL[status] + '   |   Vendor: ' + vendorLabel), 10, 17.5);
  const extra = expFilterNote(filters);
  let y = 17.5;
  if (extra) { y += 4.5; doc.text(pdfTxt('Filter: ' + extra), 10, y); }
  y += 4.5;
  doc.setFont('helvetica', 'bold'); doc.setTextColor(15, 23, 42);
  doc.text(pdfTxt('Total ' + rows.length + ' trip   |   Early ' + cs.Early + ' (' + pct(cs.Early, judged) + ')   |   Ontime ' + cs.Ontime + ' (' + pct(cs.Ontime, judged) + ')   |   Late ' + cs.Late + ' (' + pct(cs.Late, judged) + ')'), 10, y);

  const body = rows.map((r, i) => EXP_COLS.map((col, ci) => pdfTxt(ci === 0 ? i + 1 : col.f(r))));
  const colors = { Early: [21, 128, 61], Ontime: [29, 78, 216], Late: [185, 28, 28] };
  autoTable(doc, {
    head: [EXP_COLS.map((c) => c.h)],
    body,
    startY: y + 3.5,
    theme: 'grid',
    margin: { left: 10, right: 10, top: 12, bottom: 12 },
    styles: { fontSize: 6.5, cellPadding: 1.2, overflow: 'linebreak', valign: 'middle', lineColor: [226, 232, 240], lineWidth: 0.1, textColor: [30, 41, 59] },
    headStyles: { fillColor: [100, 116, 139], textColor: 255, halign: 'center', fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 0: { halign: 'center', cellWidth: 8 }, 5: { halign: 'center' }, 8: { halign: 'center' }, 9: { halign: 'center' }, 10: { halign: 'center' }, 11: { halign: 'center' }, 12: { halign: 'center' }, 13: { halign: 'center' }, 14: { halign: 'center' } },
    didParseCell(d) {
      if (d.section === 'body' && d.column.index === EXP_STATUS_COL && colors[d.cell.raw]) {
        d.cell.styles.textColor = colors[d.cell.raw]; d.cell.styles.fontStyle = 'bold';
      }
    },
  });

  const n = doc.getNumberOfPages();
  const pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight();
  const stamp = new Date().toLocaleString('id-ID');
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(100, 116, 139);
    doc.text('Dicetak: ' + stamp + '  |  Internal Palangka Raya DC', 10, ph - 6);
    doc.text('Halaman ' + i + ' / ' + n, pw - 10, ph - 6, { align: 'right' });
  }

  const safe = (x) => String(x).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const fname = 'Inbound_' + safe(EXP_STATUS_LABEL[status]) + '_' + safe(vendorLabel) + '_' + (filters.from || 'awal') + '_sd_' + (filters.to || 'akhir') + '.pdf';
  doc.save(fname);
  return fname;
}
