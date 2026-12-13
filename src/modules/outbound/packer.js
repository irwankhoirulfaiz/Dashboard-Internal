// Leaderboard packer & backlog (dari hub-sort-and-packer.js) + daftar TO untuk modal (dari to-modal-and-alerts.js). Fungsi murni.
import { PACKER_TOP_N } from './aggregate.js';
import { getSortCode } from './sortCodes.js';

export const TO_TYPE_RANK = { HV: 0, LIQUID: 1, TTO_HUB: 2, BAG: 3, BULKY: 4, OTHER: 5 };

export function classifyToType(item) {
  if (item.isHv) return 'HV';
  if (item.isLiquid) return 'LIQUID';
  const isForward = String(item.journeyType || '').trim().toLowerCase() === 'forward';
  if (!isForward) return 'OTHER'; // Return: pakai model lama (Non-HV), tidak dipecah Bag/Bulky/TTO Hub
  const method = String(item.packingMethod || '').trim();
  const senderIsHub = String(item.senderName || '').toLowerCase().includes('hub');
  const receiverIsHub = String(item.receiverName || '').toLowerCase().includes('hub');
  if (senderIsHub && receiverIsHub && method === 'Individual Packing') return 'TTO_HUB';
  if (method === 'Assisted Sorting') return 'BAG';
  if (method === 'Individual Packing') return 'BULKY';
  return 'OTHER';
}

export const packerLabel = (item, unassigned) => (item.lastPacker && item.lastPacker !== '-' ? item.lastPacker : unassigned);

// Nama operator "[OpsID] Nama" -> { id, name }
export function splitOperator(raw) {
  const m = String(raw).match(/^\[([^\]]+)\]\s*(.*)$/);
  return m ? { id: m[1], name: m[2] || m[1] } : { id: '', name: String(raw) };
}

// Papan packer: semua packer (untuk KPI) + tabel backlog (hanya parcel aging >= 2 hari)
export function computePackerBoard(filtered, unassigned, showAll) {
  const packerMap = {}, backlogMap = {};
  let totalParcels = 0, totalBacklogD2 = 0;
  filtered.forEach((item) => {
    const packer = packerLabel(item, unassigned);
    const p = packerMap[packer] || (packerMap[packer] = { name: packer, total: 0, criticalD6: 0 });
    p.total++; totalParcels++;
    if (item.agingDays > 4) p.criticalD6++;
    if (item.agingDays >= 2) {
      const bp = backlogMap[packer] || (backlogMap[packer] = { name: packer, total: 0, d2: 0, d3: 0, d4: 0, d5: 0, d6: 0, criticalD6: 0 });
      bp.total++; totalBacklogD2++;
      if (item.agingDays === 2) bp.d2++; else if (item.agingDays === 3) bp.d3++; else if (item.agingDays === 4) bp.d4++; else if (item.agingDays === 5) bp.d5++; else bp.d6++; // D-6 ke atas digabung
      if (item.agingDays > 4) bp.criticalD6++;
    }
  });
  const sorted = Object.values(packerMap).sort((a, b) => b.total - a.total);
  const tablePackers = Object.values(backlogMap).sort((a, b) => b.total - a.total);
  const totalCriticalAll = tablePackers.reduce((s, p) => s + p.criticalD6, 0);
  let rootCause = null;
  if (totalCriticalAll > 0) {
    const top = [...tablePackers].sort((a, b) => b.criticalD6 - a.criticalD6)[0];
    rootCause = { name: top.name, count: top.criticalD6, pct: ((top.criticalD6 / totalCriticalAll) * 100).toFixed(1), total: totalCriticalAll };
  }
  const ranked = tablePackers.map((p, idx) => ({ p, idx }));
  const visible = showAll ? ranked : ranked.filter((r) => r.idx < PACKER_TOP_N || r.p.criticalD6 > 0);
  return {
    packersCount: sorted.length, top: sorted[0] || null, avg: sorted.length ? Math.round(totalParcels / sorted.length) : 0,
    criticalPackers: sorted.filter((p) => p.criticalD6 > 0).length, tablePackers, totalBacklogD2, totalCriticalAll, rootCause,
    maxQty: tablePackers.length ? tablePackers[0].total : 1, visible, hasData: sorted.length > 0,
  };
}

// Filter parcel untuk modal daftar TO. kind: 'hub' | 'route' | 'packer'
export function matchByAging(items, agingType, kind) {
  switch (agingType) {
    case 'd0': return items.filter((d) => d.agingDays === 0);
    case 'd1': return items.filter((d) => d.agingDays === 1);
    case 'd2': return items.filter((d) => d.agingDays === 2);
    case 'd3': return items.filter((d) => d.agingDays === 3);
    case 'd4': return items.filter((d) => d.agingDays === 4);
    case 'd5': return items.filter((d) => (kind === 'packer' ? d.agingDays === 5 : d.agingDays >= 5));
    case 'd6': return items.filter((d) => (kind === 'packer' ? d.agingDays >= 6 : d.agingDays === 6));
    case 'dMore': return items.filter((d) => d.agingDays > 4);
    default: return items;
  }
}

// Satu baris per nomor TO (parcel dengan TO yang sama digabung: tipe terpenting, aging terlama)
export function buildToRows(matches) {
  const map = new Map();
  matches.forEach((item) => {
    const key = item.toNo && item.toNo !== '-' ? item.toNo : 'NO_TO';
    const type = classifyToType(item);
    if (!map.has(key)) map.set(key, { toNo: item.toNo, completeTimeStr: item.completeTimeStr, lastPacker: item.lastPacker, isHv: item.isHv, isLiquid: item.isLiquid, toType: type, agingDays: item.agingDays || 0, parcelCount: 0 });
    else {
      const e = map.get(key);
      if (item.isHv) e.isHv = true;
      if (item.isLiquid) e.isLiquid = true;
      if (TO_TYPE_RANK[type] < TO_TYPE_RANK[e.toType]) e.toType = type;
      e.agingDays = Math.max(e.agingDays, item.agingDays || 0);
    }
    map.get(key).parcelCount++;
  });
  return Array.from(map.values());
}

export function visibleToRows(rows, term, sortMode) {
  const q = String(term || '').trim().toLowerCase();
  const out = q ? rows.filter((r) => String(r.toNo).toLowerCase().includes(q) || String(r.lastPacker || '').toLowerCase().includes(q)) : rows.slice();
  if (sortMode === 'parcel') out.sort((a, b) => b.parcelCount - a.parcelCount || b.agingDays - a.agingDays);
  else if (sortMode === 'operator') out.sort((a, b) => String(a.lastPacker).localeCompare(String(b.lastPacker)) || b.agingDays - a.agingDays);
  else out.sort((a, b) => b.agingDays - a.agingDays || String(a.completeTimeStr).localeCompare(String(b.completeTimeStr)));
  return out;
}

export function toModalSummary(rows, matches) {
  const typeParcels = {};
  rows.forEach((r) => { typeParcels[r.toType] = (typeParcels[r.toType] || 0) + r.parcelCount; });
  return { totalTo: rows.length, parcels: matches.length, operators: new Set(matches.map((m) => m.lastPacker)).size, oldest: rows.length ? Math.max(...rows.map((r) => r.agingDays)) : 0, typeParcels };
}

export const agingLabelFromDays = (n) => (n <= 0 ? 'D-Day' : 'D-' + n);
export const modalAgingTypeLabel = (type) => ({ d0: 'D-Day', d1: 'D-1', d2: 'D-2', d3: 'D-3', d4: 'D-4', d5: 'D-5', d5plus: 'D-5+', d6: 'D-6', dMore: '>D-4' }[type] || String(type).toUpperCase());
export function agingPillClass(days) {
  if (days >= 5) return 'bg-rose-100 text-rose-700 border-rose-300 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800';
  if (days >= 3) return 'bg-orange-100 text-orange-700 border-orange-300 dark:bg-orange-950/70 dark:text-orange-300 dark:border-orange-800';
  if (days === 2) return 'bg-amber-100 text-amber-700 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800';
  return 'bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800';
}
export function agingBorderClass(days) {
  if (days >= 5) return 'border-rose-500';
  if (days >= 3) return 'border-orange-400';
  if (days === 2) return 'border-amber-400';
  return 'border-transparent';
}

// Info jam pack di modal TO: jam, tanggal, "x jam lalu" + warna sesuai umur
export function packTimeInfo(raw, now = new Date()) {
  const m = String(raw || '').match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const hari = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'], bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];
  const dayDiff = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  const dayLabel = dayDiff <= 0 ? 'Hari ini' : dayDiff === 1 ? 'Kemarin' : dayDiff + ' hari lalu';
  const mins = Math.max(0, Math.floor((now - d) / 60000));
  const ago = mins < 60 ? mins + ' menit lalu' : mins < 1440 ? Math.floor(mins / 60) + ' jam lalu'
    : Math.floor(mins / 1440) + ' hari' + (Math.floor((mins % 1440) / 60) ? ' ' + Math.floor((mins % 1440) / 60) + ' jam' : '') + ' lalu';
  const tone = dayDiff <= 0 ? 'text-emerald-600 dark:text-emerald-400' : dayDiff === 1 ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400';
  return { time: m[4] + ':' + m[5], date: hari[d.getDay()] + ', ' + d.getDate() + ' ' + bulan[d.getMonth()] + ' ' + d.getFullYear(), rel: dayDiff >= 2 ? ago : dayLabel + ' · ' + ago, tone };
}

// ===== Grid destinasi: cari, urut, halaman =====
export function gridView(receivers, { term, sortField, sortDir, pageSize, page }) {
  const q = String(term || '').trim().toLowerCase();
  const data = q ? receivers.filter((r) => r.name.toLowerCase().includes(q) || getSortCode(r.name).toLowerCase().includes(q)) : receivers.slice();
  data.sort((a, b) => {
    let va, vb;
    if (sortField === 'sortcode') { va = getSortCode(a.name); vb = getSortCode(b.name); }
    else if (sortField === 'name') { va = a.name.toLowerCase(); vb = b.name.toLowerCase(); }
    else { va = a[sortField]; vb = b[sortField]; }
    if (va < vb) return sortDir === 'asc' ? -1 : 1;
    if (va > vb) return sortDir === 'asc' ? 1 : -1;
    return 0;
  });
  const total = data.length;
  const size = pageSize === 'all' ? Math.max(total, 1) : pageSize;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const cur = Math.min(Math.max(page, 1), totalPages);
  const pageData = data.slice((cur - 1) * size, (cur - 1) * size + size);
  const half = Math.ceil(pageData.length / 2);
  return { all: data, total, totalPages, page: cur, grid1: pageData.slice(0, half), grid2: pageData.slice(half) };
}
export const defaultSortDir = (field) => (field === 'name' || field === 'sortcode' ? 'asc' : 'desc');
