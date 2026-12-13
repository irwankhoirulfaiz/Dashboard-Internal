// Hitungan dashboard Outbound (Aging & Backlog + Occupancy + Executive Summary) — dipindah dari dashboard-render.js,
// grid-state-and-sla.js, grids.js, drilldown-and-history.js. Fungsi murni: data & pengaturan masuk lewat parameter.
import { routeHasHub } from './routes.js';

export const OCC_WARN_PCT = 70;
export const OCC_CRIT_PCT = 100;
export const INNER_ROUTE_CAPACITY = 4000; // kapasitas per rute Inner Island
export const PACKER_TOP_N = 10;

// Pengaturan yang disimpan per browser (localStorage). Kuncinya sama dengan versi lama.
export const LS = {
  capacity: 'pkr_outbound_dest_capacity', maxStaging: 'pkr_outbound_max_staging_capacity',
  slaOcc: 'pkr_outbound_sla_occ', slaAging: 'pkr_outbound_sla_aging', slaOntime: 'pkr_outbound_sla_ontime',
};
export function loadSettings(storage) {
  const get = (k) => { try { return storage.getItem(k); } catch { return null; } };
  return {
    destinationCapacity: parseInt(get(LS.capacity), 10) || 2000,
    maxStaging: parseInt(get(LS.maxStaging), 10) || 85000,
    slaOcc: parseFloat(get(LS.slaOcc)) || 85,
    slaAging: parseFloat(get(LS.slaAging)) || 5,
    slaOntime: parseFloat(get(LS.slaOntime)) || 90,
  };
}

export const getOccupancyPct = (total, capacity) => (capacity > 0 ? (total / capacity) * 100 : 0);
export function getOccupancyLevel(pct) {
  if (pct >= OCC_CRIT_PCT) return 'critical';
  if (pct >= OCC_WARN_PCT) return 'warn';
  return 'safe';
}

// Status aging: ada parcel D-3 ke atas = DANGER, ada D-2 = WARNING, selainnya GOOD
export function getAgingStatus(row) {
  if (row.d3 > 0 || row.d4 > 0 || row.d5 > 0) return { label: 'DANGER', priority: 3, cls: 'bg-rose-600 text-white', icon: 'fa-solid fa-triangle-exclamation' };
  if (row.d2 > 0) return { label: 'WARNING', priority: 2, cls: 'bg-amber-400 text-slate-950', icon: 'fa-regular fa-clock' };
  return { label: 'GOOD', priority: 1, cls: 'bg-emerald-500 text-white', icon: 'fa-solid fa-circle-check' };
}

export function getRouteAlert(pct) {
  if (pct > 150) return { level: 'CRITICAL', text: 'Need Early Load + Slot Tambahan (Follow Up Team MM)', badge: 'bg-rose-600 text-white', bar: 'bg-rose-600', icon: 'fa-solid fa-fire', ring: 'border-rose-300 dark:border-rose-800/70' };
  if (pct > 100) return { level: 'URGENT', text: 'Need Early Loading Segera (Follow Up Team MM)', badge: 'bg-rose-500 text-white', bar: 'bg-rose-500', icon: 'fa-solid fa-triangle-exclamation', ring: 'border-rose-200 dark:border-rose-800/70' };
  if (pct > 50) return { level: 'WATCH', text: 'Need Early Loading (Follow Up Team MM)', badge: 'bg-amber-400 text-slate-950', bar: 'bg-amber-400', icon: 'fa-solid fa-clock', ring: 'border-amber-200 dark:border-amber-800/70' };
  return { level: 'AMAN', text: 'Kondisi Normal, Belum Perlu Tindakan', badge: 'bg-emerald-500 text-white', bar: 'bg-emerald-500', icon: 'fa-solid fa-circle-check', ring: 'border-emerald-200 dark:border-emerald-800/70' };
}

const bucket = () => ({ d0: 0, d1: 0, d2: 0, d3: 0, d4: 0, d5: 0, d6: 0, dMore: 0 });
// aging 5+ digabung ke d5 pada tabel hub (dMore/d6 tidak dipakai di sini)
function addAgingHub(o, days) {
  if (days === 0) o.d0++; else if (days === 1) o.d1++; else if (days === 2) o.d2++; else if (days === 3) o.d3++; else if (days === 4) o.d4++; else if (days >= 5) o.d5++;
}
function addAgingFull(o, days) {
  if (days === 0) o.d0++; else if (days === 1) o.d1++; else if (days === 2) o.d2++; else if (days === 3) o.d3++; else if (days === 4) o.d4++;
  else if (days === 5) o.d5++; else if (days === 6) o.d6++; else if (days > 6) o.dMore++;
}

export function computeKpis(filtered) {
  return {
    total: filtered.length,
    parcel: filtered.filter((d) => d.packingMethod === 'Assisted Sorting').length,
    bulky: filtered.filter((d) => d.packingMethod === 'Individual Packing').length,
    hv: filtered.filter((d) => d.isHv).length,
    liquid: filtered.filter((d) => d.isLiquid).length,
  };
}

// Rekap per hub penerima + parcel critical (aging > 4 hari)
export function buildReceivers(filtered, settings) {
  const map = {};
  let criticalParcels = 0;
  filtered.forEach((item) => {
    const name = item.receiverName;
    const r = map[name] || (map[name] = { name, total: 0, assisted: 0, individual: 0, hv: 0, liquid: 0, ...bucket(), s1: 0, s2: 0, s3: 0, lastPackedDate: null });
    r.total++;
    if (item.packingMethod === 'Assisted Sorting') r.assisted++;
    if (item.packingMethod === 'Individual Packing') r.individual++;
    if (item.isHv) r.hv++;
    if (item.isLiquid) r.liquid++;
    addAgingHub(r, item.agingDays);
    if (item.agingDays > 4) criticalParcels++;
    if (item.shift === 'Shift 1') r.s1++;
    if (item.shift === 'Shift 2') r.s2++;
    if (item.shift === 'Shift 3') r.s3++;
    if (item.completeDateObj && (!r.lastPackedDate || item.completeDateObj > r.lastPackedDate)) r.lastPackedDate = item.completeDateObj;
  });
  const sorted = Object.values(map).sort((a, b) => b.total - a.total);
  sorted.forEach((r) => { r.occupancyPct = getOccupancyPct(r.total, settings.destinationCapacity); r.status = getAgingStatus(r).priority; });
  return { sorted, criticalParcels };
}

// Rute Inner Island (hub cocok dengan rute pertama yang memuatnya) + Outer Island (sisanya, per hub)
export function computeRouteVolumes(filtered, routes) {
  const routeVolumes = routes.map((r) => ({ label: r.label, hubs: r.hubs, total: 0, parcel: 0, bulky: 0, hv: 0, liquid: 0, category: 'Inner', ...bucket() }));
  const outerMap = {};
  let totalOuter = 0, totalInnerParcel = 0, totalInnerBulky = 0, totalInnerCombined = 0;
  filtered.forEach((item) => {
    const isParcel = item.packingMethod === 'Assisted Sorting', isBulky = item.packingMethod === 'Individual Packing';
    let matched = false;
    for (const r of routeVolumes) {
      if (routeHasHub(r, item.receiverName)) {
        r.total++;
        if (isParcel) { r.parcel++; totalInnerParcel++; }
        if (isBulky) { r.bulky++; totalInnerBulky++; }
        if (item.isHv) r.hv++;
        if (item.isLiquid) r.liquid++;
        totalInnerCombined++;
        addAgingFull(r, item.agingDays);
        matched = true;
        break;
      }
    }
    if (!matched) {
      const og = outerMap[item.receiverName] || (outerMap[item.receiverName] = { name: item.receiverName, total: 0, parcel: 0, hv: 0, bulky: 0, nonBulky: 0, old: 0, category: 'Outer' });
      og.total++; og.parcel++;
      if (isBulky) og.bulky++;
      if (isParcel) og.nonBulky++;
      if (item.isHv) og.hv++;
      if (item.agingDays >= 2) og.old++;
      totalOuter++;
    }
  });
  routeVolumes.sort((a, b) => b.total - a.total);
  const outerSorted = Object.values(outerMap).sort((a, b) => b.total - a.total);
  return { routeVolumes, outerSorted, totalOuterIslandCount: totalOuter, totalInnerParcel, totalInnerBulky, totalInnerCombined };
}

// Baris tabel Occupancy Inner Island (persentase terhadap kapasitas rute, umur D-2+ dan D-5+)
export function routeRowMetrics(row) {
  const pct = (row.total / INNER_ROUTE_CAPACITY) * 100;
  const d5plus = row.d5 + row.d6 + row.dMore;
  return { pct, alert: getRouteAlert(pct), d5plus, old: row.d2 + row.d3 + row.d4 + d5plus, stripe: pct > 100 ? 'occ-stripe-bad' : pct > 50 ? 'occ-stripe-warn' : 'occ-stripe-ok' };
}

// Priority Action Center: 5 tertinggi persentase kapasitasnya (Inner + Outer digabung)
export function buildTop5(routeVolumes, outerSorted, settings) {
  const list = routeVolumes.map((r) => ({
    label: r.label, total: r.total, pct: (r.total / INNER_ROUTE_CAPACITY) * 100, cap: INNER_ROUTE_CAPACITY, category: 'Inner',
    hv: r.hv, bulky: r.bulky, nonBulky: r.parcel, old: r.d2 + r.d3 + r.d4 + r.d5 + r.d6 + r.dMore,
  })).concat(outerSorted.map((r) => ({
    label: r.name, total: r.total, pct: getOccupancyPct(r.total, settings.destinationCapacity), cap: settings.destinationCapacity, category: 'Outer',
    hv: r.hv, bulky: r.bulky, nonBulky: r.nonBulky, old: r.old,
  })));
  return list.sort((a, b) => b.pct - a.pct).slice(0, 5);
}

// Statistik satu hub (modal drilldown)
export function computeDestinationStats(filtered, receiverName, settings, unassignedLabel) {
  const items = filtered.filter((d) => d.receiverName === receiverName);
  const stats = { name: receiverName, total: items.length, ...bucket(), lastPackedDate: null, packerMap: {} };
  items.forEach((item) => {
    addAgingFull(stats, item.agingDays);
    if (item.completeDateObj && (!stats.lastPackedDate || item.completeDateObj > stats.lastPackedDate)) stats.lastPackedDate = item.completeDateObj;
    const packer = item.lastPacker && item.lastPacker !== '-' ? item.lastPacker : unassignedLabel;
    stats.packerMap[packer] = (stats.packerMap[packer] || 0) + 1;
  });
  stats.occupancyPct = getOccupancyPct(stats.total, settings.destinationCapacity);
  return stats;
}

// Executive Summary: verdict (aman / waspada / kritis), narasi (kunci i18n + parameter), delta vs import sebelumnya, kartu SLA.
export function computeExecutive({ filtered, total, criticalParcels, top5, prev, settings, unassignedLabel }) {
  if (total === 0) return { empty: true };
  const capPctRaw = (total / settings.maxStaging) * 100;
  const capPct = Math.min(Math.round(capPctRaw), 100);
  const criticalPctOfTotal = total > 0 ? (criticalParcels / total) * 100 : 0;
  const worst = top5 && top5.length > 0 ? top5[0] : null;
  const worstAlert = worst ? getRouteAlert(worst.pct) : null;

  const packerCritical = {};
  filtered.forEach((item) => {
    if (item.agingDays > 4) {
      const p = item.lastPacker && item.lastPacker !== '-' ? item.lastPacker : unassignedLabel;
      packerCritical[p] = (packerCritical[p] || 0) + 1;
    }
  });
  const arr = Object.entries(packerCritical).sort((a, b) => b[1] - a[1]);
  const topPackerName = arr.length ? arr[0][0] : null, topPackerCount = arr.length ? arr[0][1] : 0;
  const topPackerPct = criticalParcels > 0 ? ((topPackerCount / criticalParcels) * 100).toFixed(0) : 0;

  const capOverTarget = capPctRaw >= settings.slaOcc;
  const agingOverTarget = criticalPctOfTotal > settings.slaAging;
  const routeCritical = !!worstAlert && (worstAlert.level === 'CRITICAL' || worstAlert.level === 'URGENT');
  const routeWatch = !!worstAlert && worstAlert.level === 'WATCH';
  let verdictKey = 'aman';
  if (capPctRaw >= 100 || routeCritical || criticalPctOfTotal > settings.slaAging * 2) verdictKey = 'kritis';
  else if (capOverTarget || agingOverTarget || routeWatch) verdictKey = 'waspada';

  const lines = [{ icon: 'fa-solid fa-boxes-stacked', tone: 'text-slate-400', key: 'ob.exec.narrativeMain', params: { total: total.toLocaleString('id-ID'), capPct, maxCap: settings.maxStaging.toLocaleString('id-ID'), critical: criticalParcels.toLocaleString('id-ID'), critPct: criticalPctOfTotal.toFixed(1) } }];
  if (worst) lines.push({ icon: 'fa-solid fa-route', tone: routeCritical ? 'text-rose-500' : (routeWatch ? 'text-amber-500' : 'text-emerald-500'), key: 'ob.exec.narrativeRoute', params: { route: worst.label, category: worst.category, pct: worst.pct.toFixed(1), alertText: worstAlert.text } });
  if (topPackerName && topPackerCount > 0) lines.push({ icon: 'fa-solid fa-user-clock', tone: 'text-rose-500', key: 'ob.exec.narrativeTopPacker', params: { name: topPackerName, pct: topPackerPct } });

  const deltas = prev ? { total: total - prev.dcTotal, critical: criticalParcels - prev.dcCritical } : null;
  const sla = [
    { id: 'occ', value: capPctRaw, target: settings.slaOcc, pass: capPctRaw <= settings.slaOcc },
    { id: 'backlog', value: criticalPctOfTotal, target: settings.slaAging, pass: criticalPctOfTotal <= settings.slaAging },
  ];
  return { empty: false, capPct, capPctRaw, criticalPctOfTotal, verdictKey, lines, deltas, sla, worst, topPackerName };
}

// Jumlah parcel per umur untuk grafik: [D-Day, D-1, D-2, D-3, D-4, D-5, D-6, >D-6]
export function agingBuckets(rows) {
  const b = bucket();
  rows.forEach((r) => addAgingFull(b, r.agingDays));
  return [b.d0, b.d1, b.d2, b.d3, b.d4, b.d5, b.d6, b.dMore];
}
