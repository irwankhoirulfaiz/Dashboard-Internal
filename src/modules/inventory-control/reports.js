// Export laporan Highlight Usage ke Excel / PDF (dipindah dari reports.js; library dimuat saat dipakai).
import { formatDateTimeShort, todayStr } from './logic.js';

const stampName = () => todayStr().split('-').reverse().join('');

// data = hasil computeHighlight(); t = fungsi terjemah kamus modul
export async function exportUsageExcel(data, t) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  const topAssetRows = [['No', t('inv.th.asset'), t('inv.th.totalUsed')]];
  if (!data.topAsset.length) topAssetRows.push(['-', t('inv.msg.noDataThisMonth'), '-']);
  else data.topAsset.forEach((r) => topAssetRows.push([r.rank, r.name, r.total]));
  const wsTop = XLSX.utils.aoa_to_sheet(topAssetRows);
  wsTop['!cols'] = [{ wch: 6 }, { wch: 35 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, wsTop, 'Top Asset Bulan Ini');

  const dailyRows = [[t('inv.th.date'), t('inv.th.qtyUsed')]];
  data.daily.rows.forEach((r) => dailyRows.push([r.date, r.qty]));
  const wsDaily = XLSX.utils.aoa_to_sheet(dailyRows);
  wsDaily['!cols'] = [{ wch: 14 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, wsDaily, 'Chart Daily Usage');

  const trendRows = [['Bulan', 'Total Qty Terpakai']];
  data.trend.rows.forEach((r) => trendRows.push([r.month, r.qty]));
  const wsTrend = XLSX.utils.aoa_to_sheet(trendRows);
  wsTrend['!cols'] = [{ wch: 14 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsTrend, 'Trend Bulanan');

  const reorderRows = [['Asset', 'Stock Saat Ini', 'Min Stock', 'Rata-rata Pemakaian/Hari', 'Estimasi Habis (hari)', 'Saran Reorder Qty']];
  if (!data.lowStockItems.length) reorderRows.push(['-', '-', '-', '-', '-', t('inv.msg.noLowStockShort')]);
  else data.lowStockItems.forEach((r) => reorderRows.push([r.name, r.qty, r.minStock, r.avgPerDay ? r.avgPerDay.toFixed(1) : '-', r.daysRemaining === null ? '-' : r.daysRemaining, r.reorderQty]));
  const wsReorder = XLSX.utils.aoa_to_sheet(reorderRows);
  wsReorder['!cols'] = [{ wch: 26 }, { wch: 14 }, { wch: 12 }, { wch: 20 }, { wch: 18 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, wsReorder, 'Saran Reorder');

  XLSX.writeFile(wb, 'Laporan_Usage_SOC_' + stampName() + '.xlsx');
}

export async function exportDashboardPdf(data, t) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF();
  doc.setFontSize(14); doc.setFont(undefined, 'bold');
  doc.text('Laporan Inventory Control - SOC', 14, 16);
  doc.setFontSize(10); doc.setFont(undefined, 'normal');
  doc.text('Dicetak: ' + formatDateTimeShort(new Date()), 14, 22);

  let y = 30;
  doc.setFontSize(11); doc.setFont(undefined, 'bold');
  doc.text('Top Asset Terpakai (Bulan Ini)', 14, y);
  autoTable(doc, {
    startY: y + 3,
    head: [['No', 'Asset', 'Total Terpakai']],
    body: data.topAsset.length ? data.topAsset.map((r) => [r.rank, r.name, r.total]) : [['-', t('inv.msg.noDataThisMonth'), '-']],
    styles: { fontSize: 9 }, headStyles: { fillColor: [0, 0, 0] },
  });

  y = doc.lastAutoTable.finalY + 10;
  doc.setFontSize(11); doc.setFont(undefined, 'bold');
  doc.text(t('inv.export.lowStockDetailTitle'), 14, y);
  autoTable(doc, {
    startY: y + 3,
    head: [['Asset', 'Qty', 'Min Stock', 'Estimasi Habis', 'Saran Reorder']],
    body: data.lowStockItems.length ? data.lowStockItems.map((r) => [
      r.name, r.qty + ' ' + r.unit, r.minStock + ' ' + r.unit, r.daysRemaining === null ? '-' : (r.daysRemaining + ' hari'),
      r.reorderQty > 0 ? ('+' + r.reorderQty + ' ' + r.unit) : 'Cukup',
    ]) : [['-', '-', '-', '-', t('inv.msg.noLowStockShortEmoji')]],
    styles: { fontSize: 9 }, headStyles: { fillColor: [0, 0, 0] },
  });

  y = doc.lastAutoTable.finalY + 10;
  doc.setFontSize(11); doc.setFont(undefined, 'bold');
  doc.text('Trend Bulanan Usage (6 Bulan Terakhir)', 14, y);
  autoTable(doc, {
    startY: y + 3,
    head: [['Bulan', 'Total Qty Terpakai']],
    body: data.trend.rows.length ? data.trend.rows.map((r) => [r.month, r.qty]) : [['-', '-']],
    styles: { fontSize: 9 }, headStyles: { fillColor: [0, 0, 0] },
  });

  doc.save('Laporan_Inventory_SOC_' + stampName() + '.pdf');
}

// ===== Excel: template & import Stock =====
export async function downloadStockTemplate(t, masterNames) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const sample = (i) => masterNames[i] || 'Nama dari Master';
  const rows = [
    [t('inv.th.asset'), t('inv.th.category'), t('inv.th.unit'), t('inv.th.qty'), t('inv.th.minStock'), t('inv.th.note')],
    [sample(0), 'Consumable', 'pcs', 10, 4, t('inv.import.sampleRowNote')],
    [sample(1), 'Consumable', 'pcs', 50, 18, ''],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 24 }, { wch: 16 }, { wch: 10 }, { wch: 8 }, { wch: 10 }, { wch: 32 }];
  XLSX.utils.book_append_sheet(wb, ws, t('inv.import.stockSheetName'));
  const noteRows = [[t('inv.import.guideSheetTitle')], ['']];
  for (let i = 1; i <= 7; i++) noteRows.push([t('inv.import.stock.guide' + i)]);
  const wsNote = XLSX.utils.aoa_to_sheet(noteRows);
  wsNote['!cols'] = [{ wch: 75 }];
  XLSX.utils.book_append_sheet(wb, wsNote, t('inv.import.guideSheetName'));
  const wsNames = XLSX.utils.aoa_to_sheet([[t('inv.th.assetName')]].concat(masterNames.map((n) => [n])));
  wsNames['!cols'] = [{ wch: 50 }];
  XLSX.utils.book_append_sheet(wb, wsNames, t('inv.import.namesSheetName'));
  XLSX.writeFile(wb, 'Template_Import_Stock_SOC.xlsx');
}

// Baca file Excel -> { rows } (baris sebagai objek, kolom header apa adanya)
export async function readStockExcel(file) {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
}
