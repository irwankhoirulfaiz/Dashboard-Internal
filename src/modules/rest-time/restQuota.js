// Kuota istirahat: batasi MP yang boleh istirahat BERSAMAAN supaya area kerja tidak kosong.
// Aturan: jumlah MP yang sedang istirahat (sudah Break Out, belum Break In) tidak boleh melebihi
// REST_MAX_PERCENT % dari total MP aktif. Yang dihitung & kena batas HANYA dept di REST_QUOTA_DEPTS;
// dept lain (Admin, SOC PIC, dll) tidak masuk hitungan dan bebas Break Out.
// Begitu ada yang Break In, slot kembali kosong dan
// MP lain bisa scan Break Out. Break Out yang melewati kuota DITOLAK (tidak tercatat).
import { parseDateTime } from './time.js';

export const REST_QUOTA_ENABLED = true; // false = matikan pembatasan
export const REST_MAX_PERCENT = 25;     // maksimal % MP aktif yang boleh istirahat bersamaan
export const REST_PULANG_HOURS = 9.5;  // 9 jam 30 menit sejak Check In = dianggap sudah pulang
export const REST_QUOTA_DEPTS = ['SOC Operator', 'EHA Operator', 'Cache Operator'];

// Dept diambil dari Database Karyawan. Kosong = 'SOC Operator' (sama dengan default di modul Rest Time).
export function isQuotaDept(dept) {
  const d = String(dept || 'SOC Operator').trim().toLowerCase();
  return REST_QUOTA_DEPTS.some((x) => x.toLowerCase() === d);
}

const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

// MP aktif = punya Check In yang umurnya (jam device - jam Check In) belum REST_PULANG_HOURS. MP yang sudah selesai istirahat
// tetap dihitung (masih bekerja). Sedang istirahat = siklus berjalannya ada Break Out tapi belum Break In.
// recent = cache scan lokal { opsLower: { t, type } } supaya Break Out yang baru discan tapi belum balik dari Firebase tetap terhitung.
export function getRestQuota(logs, master = {}, now = new Date(), recent = {}, percent = REST_MAX_PERCENT) {
  const deptByOps = {};
  Object.keys(master || {}).forEach((k) => { deptByOps[k.toLowerCase()] = master[k] && master[k].dept; });
  const cutoff = dateKey(new Date(now.getTime() - 48 * 3600000)); // log lebih tua dari 2 hari pasti sudah Expired
  const byOps = {};
  logs.forEach((l) => {
    if (l.workingDate && l.workingDate < cutoff) return;
    const k = String(l.opsId).toLowerCase();
    (byOps[k] = byOps[k] || []).push(l);
  });

  let total = 0;
  const restingSet = {};
  Object.keys(byOps).forEach((k) => {
    if (!isQuotaDept(deptByOps[k])) return;
    const arr = byOps[k].map((l) => ({ type: l.breakType, t: parseDateTime(l.timestamp) })).filter((x) => x.t).sort((a, b) => a.t - b.t);
    let ci = -1;
    for (let i = arr.length - 1; i >= 0; i--) { if (arr[i].type === 'Check In') { ci = i; break; } }
    if (ci < 0) return;
    if ((now - arr[ci].t) / 3600000 >= REST_PULANG_HOURS) return; // sudah pulang -> bukan MP aktif
    total++;
    const cyc = arr.slice(ci);
    if (cyc.some((x) => x.type === 'Break Out') && !cyc.some((x) => x.type === 'Break In')) restingSet[k] = true;
  });

  // Break Out yang baru discan di perangkat ini tapi belum muncul di logs
  Object.keys(recent || {}).forEach((k) => {
    const r = recent[k];
    if (r && r.type === 'Break Out' && now - r.t < 15000 && !restingSet[k] && isQuotaDept(deptByOps[k])) restingSet[k] = true;
  });

  const resting = Object.keys(restingSet).length;
  const max = Math.max(1, Math.floor((total * percent) / 100));
  return { total, resting, max, free: Math.max(0, max - resting), percent, full: resting >= max };
}
