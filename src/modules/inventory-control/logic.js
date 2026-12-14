export const FB_ROOT = 'inventoryControl';
export const FACILITY = 'SOC';

export const EHA_EMAILS = [
  'yoga.parera@spxexpress.com',
  'yuyun.lestari@spx-external.com',
  'ugbm_ismu.al-washit@spx-external.com',
  'rahman.ra@spx-external.com',
  'febrio.febrio@spx-external.com',
  'ramadhani@spx-external.com',
  'septhia.arifiani@spx-external.com',
];
export function getDevisiForEmail(email) {
  const e = (email || '').trim().toLowerCase();
  return EHA_EMAILS.indexOf(e) !== -1 ? 'EHA' : 'SOC';
}
export const devisiOfLog = (l) => l.devisi || getDevisiForEmail(l.createdBy);

export function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export function formatDateID(dateStr) {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  return parts[2] + '/' + parts[1] + '/' + parts[0];
}
export function formatDateTimeShort(d) {
  const opts = { day: '2-digit', month: 'short', year: '2-digit' };
  return d.toLocaleDateString('id-ID', opts) + ' ' + d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

export function normalizeAssetName(n) { return String(n || '').toLowerCase().replace(/[\s\-\u2013\u2014_()]+/g, '').trim(); }
export function cleanAssetName(n) {
  return String(n || '')
    .replace(/\s+/g, ' ')
    .replace(/\s+[-\u2013\u2014]\s*|\s*[-\u2013\u2014]\s+/g, ' - ')
    .replace(/\s*\(\s*/g, ' (')
    .replace(/\s*\)/g, ')')
    .replace(/\s+/g, ' ')
    .trim();
}
export function calcSuggestedMinStock(qty) {
  if (isNaN(qty) || qty <= 0) return 0;
  return Math.max(1, Math.round(qty * 0.35));
}

export const DEFAULT_ASSET_MASTER = [
  'Barcode Label - AWB (100 x 100)',
  'Barcode Label - TO (50 x 100)',
  'Bubble Wrap',
  'Cable Ties - Biru (4,8 x 25 mm)',
  'Cable Ties - Oranye (4,8 x 25 mm)',
  'Cable Ties - Hitam (4,8 x 25 mm)',
  'Cable Ties - Pink (4,8 x 25 mm)',
  'Cable Ties - Merah (4,8 x 25 mm)',
  'Lakban Floor Marking - Biru',
  'Lakban Floor Marking - Hijau',
  'Lakban Floor Marking - Merah',
  'Lakban Floor Marking - Kuning',
  'Lakban - Bening Besar',
  'Lakban - Coklat',
  'Lakban - Fragile',
  'Plastik Sampah - Hitam Cap Tulip',
];

export function findMasterByName(master, name) {
  const norm = normalizeAssetName(name);
  if (!norm) return null;
  const id = Object.keys(master).find((k) => normalizeAssetName(master[k].name) === norm);
  return id ? Object.assign({ _key: id }, master[id]) : null;
}
export function masterSortedNames(master) {
  return Object.keys(master).map((k) => master[k].name).filter(Boolean).sort((a, b) => a.localeCompare(b));
}
export function countStockByNormName(stock) {
  const out = {};
  Object.keys(stock).forEach((k) => { const n = normalizeAssetName(stock[k].name); if (n) out[n] = (out[n] || 0) + 1; });
  return out;
}
export function legacyStockNames(stock, master) {
  const seen = {}, legacy = [];
  Object.keys(stock).forEach((k) => {
    const n = normalizeAssetName(stock[k].name);
    if (n && !seen[n] && !findMasterByName(master, stock[k].name)) { seen[n] = true; legacy.push(stock[k].name); }
  });
  return legacy.sort();
}
export function stockOptions(stock) {
  return Object.keys(stock)
    .sort((a, b) => (stock[a].name || '').localeCompare(stock[b].name || ''))
    .map((id) => ({ value: id, label: (stock[id].name || '-') + ' (stock: ' + (Number(stock[id].qty) || 0) + ' ' + (stock[id].unit || '') + ')' }));
}

export function lowStockBanner(stock) {
  const outOfStock = [], lowStock = [];
  Object.keys(stock).forEach((id) => {
    const a = stock[id];
    const qty = Number(a.qty) || 0, minStock = Number(a.minStock) || 0;
    if (minStock <= 0) return;
    if (qty <= 0) outOfStock.push(a.name || id);
    else if (qty <= minStock) lowStock.push(a.name || id);
  });
  if (!outOfStock.length && !lowStock.length) return null;
  const preview = (arr) => arr.slice(0, 4).join(', ') + (arr.length > 4 ? ' +' + (arr.length - 4) + ' lainnya' : '');
  let text = '';
  if (outOfStock.length) text += outOfStock.length + ' asset stok-nya HABIS (' + preview(outOfStock) + ')';
  if (lowStock.length) text += (text ? ' — ' : '') + lowStock.length + ' asset menipis di bawah Min Stock (' + preview(lowStock) + ')';
  return { level: outOfStock.length ? 'danger' : 'warn', text };
}

export function itemHistory(logs, assetId) {
  const arr = logs.filter((l) => l.assetId === assetId).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const countByEmail = {};
  arr.forEach((l) => { const who = l.createdBy || '-'; countByEmail[who] = (countByEmail[who] || 0) + 1; });
  let topBorrower = null, topCount = 0;
  Object.keys(countByEmail).forEach((email) => { if (countByEmail[email] > topCount) { topCount = countByEmail[email]; topBorrower = email; } });
  return { logs: arr, topBorrower, topCount };
}

const MONTH_LABELS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

export function computeHighlight(logs, stock, dailyStart, dailyEnd, now = new Date()) {
  const today = ymd(now);
  const monthPrefix = today.slice(0, 7);
  const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthPrefix = lastMonthDate.getFullYear() + '-' + String(lastMonthDate.getMonth() + 1).padStart(2, '0');

  let todayTotal = 0, monthTotal = 0, lastMonthTotal = 0;
  const monthAssetTotals = {}, dailyTotals = {};
  logs.forEach((log) => {
    const d = log.workingDate || '';
    const q = Number(log.qtyUsed) || 0;
    if (d === today) todayTotal += q;
    if (d.slice(0, 7) === monthPrefix) { monthTotal += q; monthAssetTotals[log.assetName || '-'] = (monthAssetTotals[log.assetName || '-'] || 0) + q; }
    if (d.slice(0, 7) === lastMonthPrefix) lastMonthTotal += q;
    dailyTotals[d] = (dailyTotals[d] || 0) + q;
  });

  let delta = { cls: 'kpi-delta', text: '' };
  if (lastMonthTotal === 0 && monthTotal === 0) delta = { cls: 'kpi-delta', text: '' };
  else if (lastMonthTotal === 0) delta = { cls: 'kpi-delta up', text: '▲ Baru mulai bulan ini' };
  else {
    const pct = Math.round(((monthTotal - lastMonthTotal) / lastMonthTotal) * 100);
    if (pct > 0) delta = { cls: 'kpi-delta up', text: '▲ ' + pct + '% dari bulan lalu' };
    else if (pct < 0) delta = { cls: 'kpi-delta down', text: '▼ ' + Math.abs(pct) + '% dari bulan lalu' };
    else delta = { cls: 'kpi-delta flat', text: '± 0% dari bulan lalu' };
  }

  const cutoff = new Date(now); cutoff.setDate(cutoff.getDate() - 29);
  const cutoffStr = ymd(cutoff);
  const last30 = {};
  logs.forEach((log) => {
    const d = log.workingDate || '';
    if (d >= cutoffStr && log.assetId) last30[log.assetId] = (last30[log.assetId] || 0) + (Number(log.qtyUsed) || 0);
  });

  const lowStockItems = [];
  Object.keys(stock).forEach((id) => {
    const a = stock[id];
    const minStock = Number(a.minStock) || 0, qty = Number(a.qty) || 0;
    if (minStock > 0 && qty <= minStock) {
      const avgPerDay = (last30[id] || 0) / 30;
      const daysRemaining = qty <= 0 ? 0 : (avgPerDay > 0 ? Math.floor(qty / avgPerDay) : null);
      const reorderQty = avgPerDay > 0 ? Math.max(0, Math.ceil((avgPerDay * 30) - qty)) : Math.max(0, minStock - qty);
      lowStockItems.push({ id, name: a.name || '-', unit: a.unit || '', qty, minStock, avgPerDay, daysRemaining, reorderQty });
    }
  });
  lowStockItems.sort((a, b) => (a.daysRemaining === null ? Infinity : a.daysRemaining) - (b.daysRemaining === null ? Infinity : b.daysRemaining));

  const monthKeys = Object.keys(monthAssetTotals).sort((a, b) => monthAssetTotals[b] - monthAssetTotals[a]);
  const topAsset = monthKeys.map((name, idx) => ({ rank: idx + 1, name, total: monthAssetTotals[name] }));

  const days = [];
  const startD = new Date(dailyStart + 'T00:00:00'), endD = new Date(dailyEnd + 'T00:00:00');
  for (let d = new Date(startD); d <= endD; d.setDate(d.getDate() + 1)) days.push(ymd(d));
  const dailyValues = days.map((d) => dailyTotals[d] || 0);
  const dailyLabels = days.map((d) => d.slice(5).split('-').reverse().join('/'));

  const monthlyTotals = {};
  logs.forEach((log) => {
    const d = log.workingDate || '';
    if (!d) return;
    monthlyTotals[d.slice(0, 7)] = (monthlyTotals[d.slice(0, 7)] || 0) + (Number(log.qtyUsed) || 0);
  });
  const trendKeys = [];
  for (let i = 5; i >= 0; i--) {
    const md = new Date(now.getFullYear(), now.getMonth() - i, 1);
    trendKeys.push(md.getFullYear() + '-' + String(md.getMonth() + 1).padStart(2, '0'));
  }
  const trendLabels = trendKeys.map((key) => { const p = key.split('-'); return MONTH_LABELS_ID[Number(p[1]) - 1] + " '" + p[0].slice(2); });
  const trendValues = trendKeys.map((key) => monthlyTotals[key] || 0);

  return {
    todayTotal, monthTotal, assetTouched: monthKeys.length, delta,
    lowStockItems, lowStockCount: lowStockItems.length,
    topAsset, maxTop: topAsset.length ? topAsset[0].total : 1,
    daily: { labels: dailyLabels, values: dailyValues, rows: days.map((d, i) => ({ date: formatDateID(d), qty: dailyValues[i] })), start: dailyStart, end: dailyEnd },
    trend: { labels: trendLabels, values: trendValues, rows: trendKeys.map((key, i) => { const p = key.split('-'); return { month: MONTH_LABELS_ID[Number(p[1]) - 1] + ' ' + p[0], qty: trendValues[i] }; }) },
  };
}
