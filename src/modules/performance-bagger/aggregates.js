// Logika agregasi Performance Bagger — dipindah dari table-and-aggregates.js / roster-and-firebase.js.
// Semuanya fungsi murni: data masuk lewat parameter (tidak ada variabel global / DOM).
import { ACHIEVEMENT_THRESHOLD, STAFF_ROSTER } from './roster.js';

export function pad2(n) { return String(n).padStart(2, '0'); }

export function getYesterdayDateStr() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

export function currentMonthRange(monthStr) {
  let y, m;
  if (monthStr) {
    const parts = monthStr.split('-');
    y = parseInt(parts[0], 10);
    m = parseInt(parts[1], 10);
  } else {
    const now = new Date();
    y = now.getFullYear();
    m = now.getMonth() + 1;
  }
  return {
    start: y + '-' + pad2(m) + '-01',
    end: y + '-' + pad2(m) + '-31',
    monthStr: y + '-' + pad2(m),
    label: ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][m - 1] + ' ' + y,
  };
}

export const targetOf = (status) => ACHIEVEMENT_THRESHOLD[status] || ACHIEVEMENT_THRESHOLD['DW On Call'];

// records = { 'YYYY-MM-DD': { opsId: { packed, name, agency, statusInfo } } }
export function computeAggregates(records) {
  const agg = {};
  const targetDateStr = getYesterdayDateStr();

  STAFF_ROSTER.forEach(function (s) {
    agg[s.opsId] = { name: s.name, agency: s.agency, status: s.status, total: 0, days: 0, achievedDays: 0, d1Packed: 0, dailyData: {}, dailyStatus: {} };
  });

  Object.keys(records).forEach(function (dateStr) {
    const dayData = records[dateStr] || {};
    Object.keys(dayData).forEach(function (opsId) {
      const rec = dayData[opsId];
      if (!agg[opsId]) {
        agg[opsId] = { name: rec.name || opsId, agency: rec.agency || '-', status: 'DW On Call', total: 0, days: 0, achievedDays: 0, d1Packed: 0, dailyData: {}, dailyStatus: {} };
      }
      const packed = rec.packed || 0;
      agg[opsId].total += packed;
      agg[opsId].days += 1;
      agg[opsId].dailyData[dateStr] = packed;
      agg[opsId].dailyStatus[dateStr] = rec.statusInfo || 'Normal / Bekerja';

      if (dateStr === targetDateStr) agg[opsId].d1Packed = packed;

      const threshold = targetOf(agg[opsId].status);
      if (packed >= threshold) agg[opsId].achievedDays += 1;
    });
  });

  let maxAvg = 0;
  let topSpeedOpsId = null;

  Object.keys(agg).forEach(function (opsId) {
    const item = agg[opsId];
    item.avg = item.days > 0 ? Math.round(item.total / item.days) : 0;

    if (item.days > 0 && item.avg > maxAvg) {
      maxAvg = item.avg;
      topSpeedOpsId = opsId;
    }

    const dates = Object.keys(item.dailyData).sort();
    let underStreak = 0;
    let overStreak = 0;
    const threshold = targetOf(item.status);

    for (let i = dates.length - 1; i >= 0; i--) {
      const dStr = dates[i];
      const stInfo = item.dailyStatus[dStr];
      const isOffDutyOrLeave = stInfo && stInfo !== 'Normal / Bekerja';
      if (item.dailyData[dStr] < threshold) {
        if (!isOffDutyOrLeave) underStreak++;
      } else {
        break;
      }
    }
    item.underStreak = underStreak;

    for (let i = dates.length - 1; i >= 0; i--) {
      if (item.dailyData[dates[i]] >= threshold) overStreak++;
      else break;
    }
    item.overStreak = overStreak;

    if (dates.length >= 4) {
      const recent = dates.slice(-3).reduce((acc, d) => acc + item.dailyData[d], 0) / 3;
      const prev = dates.slice(-6, -3).reduce((acc, d) => acc + item.dailyData[d], 0) / (dates.length >= 6 ? 3 : dates.length - 3);
      item.growth = prev > 0 ? Math.round(((recent - prev) / prev) * 100) : 0;
    } else {
      item.growth = 0;
    }
  });

  if (topSpeedOpsId) agg[topSpeedOpsId].isSpeedDemon = true;
  return agg;
}

export function allRows(agg) {
  return Object.keys(agg).map(function (opsId) { return Object.assign({ opsId: opsId }, agg[opsId]); });
}

// f = { search, agency, status, d1, redFlag }, sort = { col, dir }
export function filterAndSort(rows, f, sort) {
  const searchTerm = (f.search || '').toLowerCase();
  const filtered = rows.filter(function (r) {
    if (searchTerm && r.name.toLowerCase().indexOf(searchTerm) === -1 && r.opsId.toLowerCase().indexOf(searchTerm) === -1) return false;
    if (f.agency !== 'ALL' && r.agency !== f.agency) return false;
    if (f.status !== 'ALL' && r.status !== f.status) return false;
    if (f.d1 && r.d1Packed === 0) return false;
    if (f.redFlag) {
      const achRate = r.days > 0 ? (r.achievedDays / r.days) : 1;
      const isLowPerf = r.days > 0 && achRate < 0.5;
      const isUnderStreak = r.underStreak >= 3;
      if (!isLowPerf && !isUnderStreak) return false;
    }
    return true;
  });

  const sortCol = sort.col;
  const sortDir = sort.dir === 'desc' ? -1 : 1;
  filtered.sort(function (a, b) {
    let av = a[sortCol], bv = b[sortCol];
    if (f.d1 && sortCol === 'total') { av = a.d1Packed; bv = b.d1Packed; }
    if (sortCol === 'total' || sortCol === 'avg') return (av - bv) * sortDir;
    av = String(av || '').toLowerCase();
    bv = String(bv || '').toLowerCase();
    if (av < bv) return -1 * sortDir;
    if (av > bv) return 1 * sortDir;
    return 0;
  });
  return filtered;
}

export function summarize(rows) {
  const withData = rows.filter(function (r) { return r.days > 0; });
  const staffPct = rows.length ? Math.round((withData.length / rows.length) * 100) : 0;
  let totalDays = 0, totalAchieved = 0;
  withData.forEach(function (r) { totalDays += r.days; totalAchieved += r.achievedDays; });
  const rate = totalDays > 0 ? Math.round((totalAchieved / totalDays) * 100) : 0;
  const top = withData.length ? withData.slice().sort(function (a, b) { return b.total - a.total; })[0] : null;
  return { withData: withData.length, total: rows.length, staffPct, rate, totalDays, totalAchieved, top };
}

export function agencyTotals(rows) {
  const totals = { MYROBIN: 0, UGBM: 0, IPI: 0 };
  rows.forEach((r) => { if (totals[r.agency] !== undefined) totals[r.agency] += (r.total || 0); });
  return totals;
}

export function sparkline(dailyData) {
  const dates = Object.keys(dailyData).sort().slice(-7);
  if (dates.length < 2) return null;
  const values = dates.map((d) => dailyData[d]);
  const min = Math.min(...values), max = Math.max(...values);
  const range = max - min || 1;
  const width = 64, height = 22;
  const points = values.map((val, idx) => {
    const x = (idx / (values.length - 1)) * width;
    const y = height - ((val - min) / range) * (height - 4) - 2;
    return `${x},${y}`;
  }).join(' ');
  return { width, height, points, color: values[values.length - 1] >= values[0] ? '#10b981' : '#f43f5e' };
}

// Data untuk Excel/PDF export: kalau range tanggal diisi, total/rata-rata dihitung ulang dari range itu
export function exportData(filteredRows, start, end) {
  if (!start && !end) return filteredRows;
  return filteredRows.map((r) => {
    let customTotal = 0, customDays = 0;
    Object.keys(r.dailyData).forEach((d) => {
      if ((!start || d >= start) && (!end || d <= end)) { customTotal += r.dailyData[d]; customDays++; }
    });
    return { ...r, total: customTotal, days: customDays, avg: customDays > 0 ? Math.round(customTotal / customDays) : 0 };
  });
}

export function statusMeta(status) {
  if (status === 'Dedicated Operator') return { cls: 'pbx-st-ded', icon: 'fa-star' };
  if (status === 'DW Reguler Pria') return { cls: 'pbx-st-pria', icon: 'fa-mars' };
  if (status === 'DW Reguler Wanita') return { cls: 'pbx-st-wanita', icon: 'fa-venus' };
  return { cls: 'pbx-st-oncall', icon: 'fa-clock' };
}
