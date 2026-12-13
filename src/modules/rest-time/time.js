// Helper waktu & input Rest Time (dipindah apa adanya dari date-filter-and-import.js, ui-theme-and-overtime.js,
// filters-and-sort.js, database-asset.js, scan-and-alerts.js, checkin-blockers.js). Semua fungsi murni.

export const pad2 = (n) => String(n).padStart(2, '0');

export function getWorkingDateStr(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

// "YYYY-MM-DD HH:mm:ss" (waktu lokal device) -> Date
export function parseDateTime(str) {
  if (!str) return null;
  const t = str.split(/[- :]/);
  return new Date(t[0], t[1] - 1, t[2], t[3], t[4], t[5]);
}

export function formatTime(d) {
  return (d && !isNaN(d.getTime())) ? pad2(d.getHours()) + ':' + pad2(d.getMinutes()) : '';
}

// Hasil scan "Ops289900_Irwan" / "Ops289900 Irwan" / "289900_Irwan" -> OpsID-nya saja; angka saja -> "Ops" + angka
export function normalizeOpsId(rawId) {
  const cleaned = String(rawId == null ? '' : rawId).trim();
  if (!cleaned) return '';
  const scanMatch = cleaned.match(/^(?:ops)?(\d+)[\s_-]+/i);
  if (scanMatch) return 'Ops' + scanMatch[1];
  if (/^\d+$/.test(cleaned)) return 'Ops' + cleaned;
  if (cleaned.toLowerCase().startsWith('ops')) return 'Ops' + cleaned.replace(/^[Oo][Pp][Ss]/, '');
  return cleaned;
}

// ===== Filter Jam (HH:mm s.d HH:mm). Kosong = tidak difilter. "Dari" > "s.d" = lewat tengah malam =====
// Masker saat mengetik: hanya angka, maks 4 digit, jam <= 23, menit <= 59, otomatis menyisipkan ":"
export function maskTimeInput(value) {
  let d = String(value).replace(/\D/g, '');
  if (d.length && +d[0] > 2) d = '0' + d;
  d = d.slice(0, 4);
  if (d.length >= 2 && +d.slice(0, 2) > 23) d = '23' + d.slice(2);
  if (d.length === 4 && +d.slice(2) > 59) d = d.slice(0, 2) + '59';
  return d.length >= 3 ? d.slice(0, 2) + ':' + d.slice(2) : d;
}
// Dirapikan saat kolom ditinggalkan (blur): "7" -> "07:00", "730" -> "07:30"
export function fixTimeInput(value) {
  const d = String(value).replace(/\D/g, '');
  if (!d) return '';
  if (d.length <= 2) return d.padStart(2, '0') + ':00';
  if (d.length === 3) return d.slice(0, 2) + ':' + d.slice(2) + '0';
  return d.slice(0, 2) + ':' + d.slice(2, 4);
}
export function getTimeFilter(fromStr, toStr) {
  const toMin = (t) => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})/); return m ? (+m[1]) * 60 + (+m[2]) : null; };
  return { from: toMin(fromStr), to: toMin(toStr) };
}
// true kalau jam (Date) lolos filter. Tanpa filter -> selalu true; filter aktif tapi jam kosong -> false.
export function matchTimeFilter(dateObj, tf) {
  if (tf.from === null && tf.to === null) return true;
  if (!dateObj || isNaN(dateObj)) return false;
  const t = dateObj.getHours() * 60 + dateObj.getMinutes();
  if (tf.from !== null && tf.to !== null) return tf.from <= tf.to ? (t >= tf.from && t <= tf.to) : (t >= tf.from || t <= tf.to);
  return tf.from !== null ? t >= tf.from : t <= tf.to;
}

// Range tanggal filter: kosong = hari ini; kebalik = ditukar
export function getFilterDateRange(startVal, endVal, now = new Date()) {
  const todayStr = getWorkingDateStr(now);
  let start = startVal || todayStr;
  let end = endVal || start;
  if (end < start) { const tmp = start; start = end; end = tmp; }
  return { start, end };
}

export function alertStatusSeverity(alertKey) {
  switch (alertKey) {
    case 'Gancang Meakal': return 4;
    case 'Reminder': return 3;
    case 'Istirahat': return 2;
    case 'Disiplin': return 1;
    default: return 0; // Belum Istirahat
  }
}

// ===== Blocker Check In Shift 00.00 =====
// Operator Shift 00.00 sering scan duluan di 23.40-23.59 (beda tanggal). Check In wajib setelah jam 00.00.
// Batas awal jendela blokir (menit dari 00:00). 23:30 = 1410.
export const SHIFT0_BLOCK_FROM_MIN = 23 * 60 + 30;
export function isShift00EarlyCheckIn(dateObj) {
  return (dateObj.getHours() * 60 + dateObj.getMinutes()) >= SHIFT0_BLOCK_FROM_MIN;
}

// ===== Alert lembur istirahat (> 60 menit sejak Break Out) =====
export const REST_OVERTIME_MINUTES = 60;
export function restOvertimeKey(opsId, dateStr, breakOutTime) { return opsId + '|' + dateStr + '|' + breakOutTime.getTime(); }
export function restOvertimeMinutes(breakOutTime, now = new Date()) { return Math.floor((now - breakOutTime) / 60000); }
