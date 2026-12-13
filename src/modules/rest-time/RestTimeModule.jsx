import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ModuleLayout, { useModuleUi } from '../../shared/components/ModuleLayout.jsx';
import { useToast } from '../../shared/components/ToastProvider.jsx';
import { useShell } from '../../shared/context/ShellContext.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useT } from '../../shared/i18n/I18nProvider.jsx';
import dict from './i18n.json';
import {
  fixTimeInput, formatTime, getFilterDateRange, getTimeFilter, getWorkingDateStr, isShift00EarlyCheckIn, maskTimeInput,
  normalizeOpsId, pad2, parseDateTime, restOvertimeKey, restOvertimeMinutes, REST_OVERTIME_MINUTES,
} from './time.js';
import { calculateNextState, detectDoubleScan } from './cycle.js';
import { REST_QUOTA_ENABLED, getRestQuota, isQuotaDept } from './restQuota.js';
import {
  calculateNextAssetState, computeStationIdleCounts, findFullSerialNumber, getActiveAssetLock, getOperatorRequiredSn, hasActiveCheckIn,
} from './assets.js';
import { STATION_LIST, getStationBadgeClass } from './pdaData.js';
import { getPreWorkGate, getPreWorkStatus } from './prework.js';
import { ALERT_LABEL, computeAssetMonitoring, computeRestMonitoring } from './monitoring.js';
import { FB_ROOT, multiUpdate, newKey, patchLog, removeLog, removePdaStation, setLog, setPdaStation } from './db.js';
import { useAttendance, useRestData, usePreWork, useTickers } from './hooks.js';
import { createOvertimeAudio, playSound } from './sound.js';
import {
  BlockModal, DatabaseAssetModal, LockModal, NotCheckedInModal, OperatorDetailModal, OvertimeModal, WrongDeviceModal, buildBlockModal,
} from './Modals.jsx';
import { AttendancePanel, SummaryPanel } from './Attendance.jsx';
import { PreWorkBadge } from './Badges.jsx';
import './rest-time.css';
import './frame.css';

const DEPTS = ['SOC Operator', 'EHA Operator', 'Admin', 'SOC Non Operator', 'Cache Operator', 'MM Operator'];
const SUMMARY_COLLAPSE_KEY = 'pr_dc_summary_collapsed';

const todayStr = () => getWorkingDateStr(new Date());
const ALERT_CLASS = { 'Gancang Meakal': 'alert-gancang', Reminder: 'alert-reminder', Istirahat: 'alert-istirahat', Disiplin: 'alert-disiplin' };

function CycleGapBadge({ gaps }) {
  if (!gaps.length) return null;
  const fmt = (ms) => { const d = new Date(ms); return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
  const tip = gaps.map((g) => {
    const c = g.c, what = c.gap === 'noBO' ? 'Check In tapi tidak Break Out' : 'Break Out tapi tidak Break In';
    const why = c.nextCi ? 'lalu Check In baru ' + fmt(c.nextCi) + ' (' + Math.floor(c.ageH) + ' jam sejak Check In)' : 'sudah ' + Math.floor(c.ageH) + ' jam sejak Check In';
    return (g.prev ? 'Siklus sebelumnya ' : 'Siklus ') + fmt(c.ci) + ': ' + what + ', ' + why + '. Batas 9 jam = Expired.';
  }).join('\n');
  const g0 = gaps[gaps.length - 1], label = g0.c.gap === 'noBO' ? 'Tanpa Break Out' : 'Tanpa Break In';
  return <span className="badge badge-cycle-gap" title={tip}>{'⌛ Expired' + (g0.prev ? ' (siklus lalu)' : '') + ' · ' + label + (gaps.length > 1 ? ' +' + (gaps.length - 1) : '')}</span>;
}

function preWorkText(r) {
  switch (r.code) {
    case 'LOADING': return '...';
    case 'ERROR': return 'N/A';
    case 'BELUM_SUBMIT': return 'Belum Submit';
    case 'EMPTY': return 'Status Kosong';
    default: return r.status;
  }
}
// Jam yang bisa di-edit dengan klik dua kali (kosong = "-"); Enter / pindah fokus = simpan
function TimeCell({ time, label, onSave, onRollback }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState('');
  const text = time ? formatTime(time) : '-';
  const done = () => { setEditing(false); if (val) onSave(val); };
  return (
    <td>
      <span className="badge badge-time" onDoubleClick={() => { setVal(time ? formatTime(time) : '00:00'); setEditing(true); }}>
        {editing
          ? <input type="time" className="inline-time-input" autoFocus value={val} onChange={(e) => setVal(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); }} />
          : text}
      </span>
      {time && <button type="button" className="btn-rollback" title={'Rollback ' + label + ' (batalin scan ini doang)'} onClick={(e) => { e.stopPropagation(); onRollback(); }}>↩</button>}
    </td>
  );
}

function Clock({ color = 'var(--text-main)' }) {
  const { now } = useTickers();
  return <span id="clockDisplay" style={{ fontSize: 12, fontWeight: 700, color }}>{now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' • ' + now.toLocaleTimeString('id-ID')}</span>;
}

function RestPage({ theme }) {
  const t = useT(dict);
  const showToast = useToast();
  const { email, canDelete } = useAuth();
  const { activeTab } = useShell();
  const { toggleSidebar } = useModuleUi();
  const active = activeTab === 'rest-time';
  const { conn, master, pdaStationMap, logs, assetLogs, ensureRange } = useRestData();
  const { pw, pwRef, lastAttempt, refreshing, quickRefresh } = usePreWork();
  const { tick30 } = useTickers();
  const [fmsOpened, setFmsOpened] = useState(false);
  const att = useAttendance(fmsOpened, showToast);
  const opsRef = useRef(null), snRef = useRef(null), namaRef = useRef(null), filePicker = useRef(null), audioRef = useRef(null);

  const [moduleType, setModuleType] = useState('rest');
  const [filters, setFilters] = useState(() => ({ dateStart: todayStr(), dateEnd: todayStr(), timeFrom: '', timeTo: '', dept: 'All', status: 'All', station: 'All', search: '' }));
  const [sort, setSort] = useState({ col: null, dir: 'desc' });
  const [form, setForm] = useState({ ops: '', nama: '', dept: 'SOC Operator', sn: '', nameEditable: false });
  const [lastSubmitted, setLastSubmitted] = useState(null);
  const [summaryCollapsed, setSummaryCollapsed] = useState(() => { try { return localStorage.getItem(SUMMARY_COLLAPSE_KEY) === '1'; } catch { return false; } });
  const [blockModal, setBlockModal] = useState(null);
  const [notChecked, setNotChecked] = useState(null);
  const [lockModal, setLockModal] = useState(null);
  const [wrongDevice, setWrongDevice] = useState(null);
  const [operatorDetail, setOperatorDetail] = useState(null);
  const [dbAssetOpen, setDbAssetOpen] = useState(false);
  const [otItems, setOtItems] = useState([]);
  const [docVisible, setDocVisible] = useState(() => document.visibilityState === 'visible');

  const followToday = useRef(true);
  const lastCalendarDate = useRef(todayStr());
  const recentScanAt = useRef({});
  const debounceTimer = useRef(null);
  const notified = useRef(new Set());
  const pending = useRef([]);

  // salinan terbaru untuk callback async (submit, timer)
  const S = useRef({});
  S.current = { logs, assetLogs, master, pdaStationMap, moduleType, form, filters, pw, canDelete, email, t };

  const range = useMemo(() => getFilterDateRange(filters.dateStart, filters.dateEnd), [filters.dateStart, filters.dateEnd]);
  const timeFilter = useMemo(() => getTimeFilter(filters.timeFrom, filters.timeTo), [filters.timeFrom, filters.timeTo]);

  useEffect(() => { ensureRange(range.start, range.end); }, [range.start, range.end, ensureRange]);
  useEffect(() => { audioRef.current = createOvertimeAudio(); return () => audioRef.current.stop(); }, []);

  // browser baru mengizinkan audio setelah ada interaksi
  useEffect(() => {
    const unlock = () => audioRef.current && audioRef.current.unlock();
    document.addEventListener('click', unlock); document.addEventListener('keydown', unlock);
    return () => { document.removeEventListener('click', unlock); document.removeEventListener('keydown', unlock); };
  }, []);
  useEffect(() => {
    const onVis = () => setDocVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Ganti hari: kalau filter masih "hari ini", ikut maju ke hari baru
  useEffect(() => {
    const today = todayStr();
    if (today === lastCalendarDate.current) return;
    lastCalendarDate.current = today;
    if (followToday.current) setFilters((f) => ({ ...f, dateStart: today, dateEnd: today }));
  }, [tick30]);

  // ===== Data tabel =====
  const rest = useMemo(() => (moduleType !== 'rest' ? null : computeRestMonitoring({ logs, master },
    { range, timeFilter, filterBreak: filters.status, filterDept: filters.dept, search: filters.search, sortCol: sort.col, sortDir: sort.dir }, new Date())),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [moduleType, logs, master, range, timeFilter, filters.status, filters.dept, filters.search, sort, tick30]);
  // Kuota istirahat (dipakai kartu ringkasan; blokir scan dihitung ulang langsung dari logs saat Break Out)
  const quota = useMemo(() => (moduleType !== 'rest' || !REST_QUOTA_ENABLED ? null : getRestQuota(logs, master, new Date(), recentScanAt.current)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [moduleType, logs, master, tick30]);
  const asset = useMemo(() => (moduleType !== 'asset' ? null : computeAssetMonitoring({ assetLogs, master, pdaStationMap },
    { range, timeFilter, filterBreak: filters.status, filterDept: filters.dept, filterStation: filters.station, search: filters.search }, new Date())),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [moduleType, assetLogs, master, pdaStationMap, range, timeFilter, filters.status, filters.dept, filters.station, filters.search, tick30]);
  const idleCounts = useMemo(() => (moduleType === 'asset' ? computeStationIdleCounts(assetLogs, pdaStationMap, range.start, range.end) : {}), [moduleType, assetLogs, pdaStationMap, range]);

  // ===== Alarm lembur istirahat (> 60 menit): hanya saat tab Rest aktif & halaman terlihat =====
  const visible = active && docVisible;
  const addOvertimeItem = useCallback((item) => {
    setOtItems((prev) => (prev.some((x) => x.key === item.key) ? prev : prev.concat(item)));
  }, []);
  useEffect(() => {
    if (!rest) return;
    const now = new Date();
    rest.overtime.forEach((c) => {
      if (restOvertimeMinutes(c.breakOutTime, now) <= REST_OVERTIME_MINUTES) return;
      const key = restOvertimeKey(c.opsId, c.dateStr, c.breakOutTime);
      if (notified.current.has(key)) return;
      notified.current.add(key);
      const item = { key, ...c };
      if (!visible) pending.current.push(item); else addOvertimeItem(item);
    });
  }, [rest, visible, addOvertimeItem]);
  useEffect(() => {
    if (visible && pending.current.length) { pending.current.forEach(addOvertimeItem); pending.current = []; }
  }, [visible, addOvertimeItem]);
  const otShowing = otItems.length > 0;
  useEffect(() => {
    if (!audioRef.current) return;
    if (otShowing && visible) audioRef.current.loop(); else audioRef.current.stop();
  }, [otShowing, visible]);

  // ===== Highlight baris yang baru di-scan =====
  useEffect(() => {
    if (!lastSubmitted) return undefined;
    const sc = setTimeout(() => { const el = document.querySelector('.mod-rest-time tr.row-highlight'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 120);
    const clr = setTimeout(() => setLastSubmitted(null), 3000);
    return () => { clearTimeout(sc); clearTimeout(clr); };
  }, [lastSubmitted]);

  // ===== Form & scan =====
  const setFilter = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const focusOps = () => setTimeout(() => opsRef.current && opsRef.current.focus(), 0);
  const clearForm = (refocus) => {
    setForm((f) => ({ ...f, ops: '', nama: '', nameEditable: false }));
    if (refocus) focusOps();
  };
  const warn = (setter, value) => { playSound('warning'); setter(value); };

  function syncDateFilterForScan(rowDateStr) {
    const today = todayStr(), rowDate = rowDateStr || today;
    const f = S.current.filters, r = getFilterDateRange(f.dateStart, f.dateEnd);
    const covers = (d) => d >= r.start && d <= r.end;
    if (covers(today) && covers(rowDate)) return;
    const newStart = rowDate < today ? rowDate : today;
    setFilters((x) => ({ ...x, dateStart: newStart, dateEnd: today }));
    followToday.current = newStart === today;
    lastCalendarDate.current = today;
    ensureRange(newStart, today);
    showToast('📅 Filter tanggal disesuaikan ke tanggal device (' + (newStart === today ? today : newStart + ' s.d ' + today) + ').', 'info');
  }
  function resetNonDateFiltersForScan() {
    const f = S.current.filters;
    const activeF = !!f.timeFrom || !!f.timeTo || !!f.search || f.status !== 'All' || f.dept !== 'All' || f.station !== 'All';
    if (!activeF) return;
    setFilters((x) => ({ ...x, timeFrom: '', timeTo: '', dept: 'All', status: 'All', station: 'All', search: '' }));
    showToast('🔄 Filter (Dept/Status/Station/Jam/Cari) di-reset otomatis biar hasil scan kelihatan.', 'info');
  }

  const submitLog = useCallback(async function submit(isAuto) {
    const s = S.current;
    const opsId = normalizeOpsId(s.form.ops);
    const now = new Date();
    const actualDateStr = getWorkingDateStr(now);
    if (!opsId) return;
    setForm((f) => ({ ...f, ops: opsId }));
    const exactKey = Object.keys(s.master).find((k) => k.toLowerCase() === opsId.toLowerCase());
    const found = exactKey ? s.master[exactKey] : null;
    let name = s.form.nama.trim();
    const dept = found ? (found.dept || 'SOC Operator') : s.form.dept;
    if (found) name = found.name;

    if (!found) {
      if (s.moduleType === 'rest') {
        // Rest Time: OpsID tidak ada di Database Karyawan -> popup, scan TIDAK dicatat
        if (Object.keys(s.master).length === 0) { showToast('⚠️ Database karyawan belum termuat, coba Scan lagi sebentar.', 'info'); return; }
        // Auto-submit (debounce) jangan bunyi kalau ID masih diketik / belum lengkap; Enter tetap selalu memunculkan popup
        if (isAuto === true && !/^ops\d{6,}$/i.test(opsId)) return;
        setLastSubmitted(null);
        warn(setBlockModal, buildBlockModal('unknown', opsId, '', null));
        clearForm(false);
        return;
      }
      if (!name || name === 'Belum Terdaftar') {
        setForm((f) => ({ ...f, nama: '', nameEditable: true }));
        setTimeout(() => namaRef.current && namaRef.current.focus(), 0);
        showToast('⚠️ ID Baru terdeteksi! Masukkan Nama lalu Submit kembali.', 'info');
        return;
      }
    }
    const cleanOpsId = exactKey || opsId;
    const finalAgency = exactKey ? (s.master[exactKey].agency || 'Dedicated Vendor') : 'Dedicated Vendor';
    const timestampStr = actualDateStr + ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ':' + pad2(now.getSeconds());
    setLastSubmitted(cleanOpsId);
    const updates = {};
    updates[FB_ROOT + '/master/' + cleanOpsId] = { name, dept, agency: finalAgency };

    if (s.moduleType === 'rest') {
      const state = calculateNextState(s.logs, cleanOpsId, actualDateStr, now);
      // ANTI DOUBLE SCAN: OpsID sama baru saja di-scan -> tolak (jangan lanjut ke Break Out / Check In baru)
      const dup = detectDoubleScan(s.logs, recentScanAt.current, cleanOpsId, now);
      if (dup) {
        setLastSubmitted(null);
        playSound('warning');
        showToast('⛔ DOUBLE SCAN ditolak! ' + cleanOpsId + ' baru saja ' + dup.type + ' ' + dup.secAgo + ' detik lalu. Scan berikutnya baru bisa ' + dup.waitSec + ' detik lagi.', 'err');
        clearForm(true);
        return;
      }
      // BLOCKER CHECK IN: cek Pre-Work Status dulu (FIT = pass; UNFIT / Belum Submit = blok)
      if (state.action === 'Check In') {
        // BLOCKER SHIFT 00.00: Check In sebelum jam 00.00 ditolak (dicek duluan, sebelum Pre-Work)
        if (isShift00EarlyCheckIn(now)) {
          setLastSubmitted(null);
          warn(setBlockModal, buildBlockModal('early', cleanOpsId, name, null));
          clearForm(false);
          return;
        }
        const gate = getPreWorkGate(s.pw, cleanOpsId, state.logDate, now);
        if (gate.block) {
          setLastSubmitted(null);
          if (refreshing.current) return;
          // data sheet sudah agak lama -> tarik ulang sekali sebelum memblokir (operator baru isi ulang tidak perlu nunggu 60 detik)
          if (Date.now() - lastAttempt.current > 5000) {
            refreshing.current = true;
            showToast('🔄 Cek ulang status Pre-Work...', 'info');
            const done = () => { refreshing.current = false; setTimeout(() => submit(), 60); };
            quickRefresh().then(done, done);
            return;
          }
          warn(setBlockModal, buildBlockModal('prework', cleanOpsId, name, gate.r));
          clearForm(false);
          return;
        }
        if (gate.unverified) showToast('⚠️ Status Pre-Work belum bisa diverifikasi (sheet loading / gagal dimuat). Check In tetap diloloskan.', 'info');
      }
      // KUOTA ISTIRAHAT: Break Out ditolak kalau MP yang sedang istirahat sudah mencapai batas % dari total MP aktif
      if (REST_QUOTA_ENABLED && state.action === 'Break Out' && isQuotaDept(dept)) {
        const q = getRestQuota(s.logs, s.master, now, recentScanAt.current);
        if (q.full) {
          setLastSubmitted(null);
          warn(setBlockModal, buildBlockModal('restQuota', cleanOpsId, name, q));
          clearForm(false);
          return;
        }
      }
      const existing = s.logs.filter((l) => l.opsId === cleanOpsId && l.workingDate === state.logDate);
      if (existing.length > 0 && existing[existing.length - 1].breakType === state.action
        && Math.round((new Date() - parseDateTime(existing[existing.length - 1].timestamp)) / 1000) < 15) {
        showToast('⚠️ Data ganda! ID ini baru saja di-scan.', 'err');
        setForm((f) => ({ ...f, ops: '', nama: '' }));
        return;
      }
      recentScanAt.current[cleanOpsId.toLowerCase()] = { t: new Date(), type: state.action };
      updates[FB_ROOT + '/logs/' + newKey('logs')] = { opsId: cleanOpsId, breakType: state.action, timestamp: timestampStr, workingDate: state.logDate, cycleNum: state.cycleNum };
      multiUpdate(updates).then(() => playSound('success'));
    } else {
      const snInput = s.form.sn.trim();
      if (!snInput || snInput.length < 5) {
        showToast('⚠️ Masukkan 5 Digit Terakhir Serial Number PDA!', 'info');
        snRef.current && snRef.current.focus();
        return;
      }
      const fullSn = findFullSerialNumber(s.pdaStationMap, snInput);
      if (!fullSn) { showToast('❌ Serial Number dengan akhiran "' + snInput + '" tidak ditemukan dalam sistem!', 'err'); return; }
      const state = calculateNextAssetState(s.assetLogs, cleanOpsId, actualDateStr, now);
      if (state.action === 'Pinjam PDA') {
        if (!hasActiveCheckIn(s.logs, cleanOpsId, now)) { warn(setNotChecked, cleanOpsId); return; }
        const required = getOperatorRequiredSn({ logs: s.logs, assetLogs: s.assetLogs }, cleanOpsId, now);
        if (required && required.sn !== fullSn) { warn(setWrongDevice, { last5: required.last5, expiry: required.expiry }); return; }
        const lock = getActiveAssetLock({ logs: s.logs, assetLogs: s.assetLogs, master: s.master }, fullSn, now);
        if (lock && lock.opsId.toLowerCase() !== cleanOpsId.toLowerCase()) { warn(setLockModal, lock); return; }
      }
      syncDateFilterForScan(state.logDate);
      resetNonDateFiltersForScan();
      updates[FB_ROOT + '/assetLogs/' + newKey('assetLogs')] = {
        opsId: cleanOpsId, serialNumber: fullSn, last5Sn: snInput, action: state.action, timestamp: timestampStr, workingDate: state.logDate, picEmail: s.email || 'unknown',
      };
      multiUpdate(updates).then(() => { playSound('success'); setForm((f) => ({ ...f, sn: '' })); });
    }
    clearForm(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showToast, ensureRange, quickRefresh]);

  // Auto-submit saat OpsID (Rest, >= 5 karakter, jeda 400ms) atau 5 digit SN (Asset, jeda 300ms) terisi
  function scheduleAuto(nextOps, nextSn) {
    clearTimeout(debounceTimer.current);
    if (S.current.moduleType === 'rest') {
      if (nextOps.trim().length >= 5) debounceTimer.current = setTimeout(() => submitLog(true), 400);
    } else if (nextSn.trim().length === 5 && nextOps.trim()) debounceTimer.current = setTimeout(() => submitLog(), 300);
  }
  const onOpsChange = (e) => { const v = e.target.value; setForm((f) => ({ ...f, ops: v })); scheduleAuto(v, S.current.form.sn); };
  const onSnChange = (e) => { const v = e.target.value; setForm((f) => ({ ...f, sn: v })); scheduleAuto(S.current.form.ops, v); };
  const onEnter = (e) => { if (e.key === 'Enter') { clearTimeout(debounceTimer.current); submitLog(false); } };

  // OpsID yang diketik: nama & dept otomatis dari database, prediksi aksi berikutnya
  const formattedOps = normalizeOpsId(form.ops);
  const exactKey = formattedOps ? Object.keys(master).find((k) => k.toLowerCase() === formattedOps.toLowerCase()) : null;
  const foundUser = exactKey ? master[exactKey] : null;
  const dispName = foundUser ? foundUser.name : form.nama;
  const dispDept = foundUser ? (foundUser.dept || 'SOC Operator') : form.dept;
  let predicted = null;
  if (formattedOps) {
    const nowP = new Date(), id = exactKey || formattedOps;
    predicted = moduleType === 'rest' ? calculateNextState(logs, id, getWorkingDateStr(nowP), nowP) : calculateNextAssetState(assetLogs, id, getWorkingDateStr(nowP), nowP);
  }
  const predStyle = !predicted ? { background: 'var(--table-header-bg)', color: 'var(--text-main)', minWidth: 130 }
    : (predicted.action === 'Check In' ? { background: '#ccfbf1', color: '#0f766e', minWidth: 130 }
      : (predicted.action === 'Break Out' || predicted.action === 'Pinjam PDA' ? { background: '#ffedd5', color: '#c2410c', minWidth: 130 } : { background: '#d1fae5', color: '#047857', minWidth: 130 }));

  // ===== Aksi data =====
  const needDelete = (msg) => { if (S.current.canDelete) return true; showToast('🚫 ' + msg, 'err'); return false; };
  function saveTime(opsId, type, dateStr, newTime) {
    const target = logs.find((l) => l.opsId === opsId && l.workingDate === dateStr && l.breakType === type);
    const timestamp = dateStr + ' ' + newTime + ':00';
    if (target) patchLog(target._key, { timestamp });
    else setLog(newKey('logs'), { opsId, breakType: type, timestamp, workingDate: dateStr, cycleNum: 1 }).then(() => showToast('✏️ Input manual "' + type + '" buat ' + opsId + ' berhasil disimpan.', 'info'));
  }
  function rollback(opsId, dateStr, type) {
    if (!needDelete('Kamu gak punya akses buat rollback status.')) return;
    const matched = logs.filter((l) => l.opsId === opsId && l.workingDate === dateStr && l.breakType === type).sort((a, b) => parseDateTime(b.timestamp) - parseDateTime(a.timestamp));
    if (!matched.length) { showToast('Gak ada data buat di-rollback.', 'info'); return; }
    if (!window.confirm('Rollback status "' + type + '" buat ' + opsId + ' (' + dateStr + ')?\n\nIni cuma HAPUS scan "' + type + '" yang paling baru — status/waktu lain di hari itu TETEP AMAN. Biasanya dipakai kalau kejadian Double Scan / salah pencet.')) return;
    removeLog(matched[0]._key).then(() => { showToast('↩️ Status "' + type + '" buat ' + opsId + ' berhasil di-rollback.', 'info'); playSound('success'); });
  }
  function removeOps(opsId, dateStr) {
    if (!needDelete('Kamu gak punya akses buat hapus data. Hubungi admin kalau ini kesalahan.')) return;
    if (!window.confirm('Hapus aktivitas ' + opsId + ' tanggal ' + dateStr + '?')) return;
    const kind = moduleType === 'rest' ? 'logs' : 'assetLogs';
    const src = moduleType === 'rest' ? logs : assetLogs;
    const updates = {};
    src.filter((l) => l.opsId === opsId && l.workingDate === dateStr).forEach((l) => { updates[FB_ROOT + '/' + kind + '/' + l._key] = null; });
    multiUpdate(updates);
  }
  function clearAll() {
    if (!needDelete('Kamu gak punya akses buat Reset Data. Hubungi admin kalau ini kesalahan.')) return;
    const label = range.start === range.end ? range.start : range.start + ' s/d ' + range.end;
    if (!window.confirm('⚠️ Hapus semua transaksi periode ' + label + ' di database ONLINE?')) return;
    const kind = moduleType === 'rest' ? 'logs' : 'assetLogs';
    const src = moduleType === 'rest' ? logs : assetLogs;
    const updates = {};
    src.filter((l) => l.workingDate >= range.start && l.workingDate <= range.end).forEach((l) => { updates[FB_ROOT + '/' + kind + '/' + l._key] = null; });
    multiUpdate(updates);
  }
  const DeleteBtn = ({ opsId, date }) => (canDelete
    ? <button type="button" className="btn-action-del" onClick={() => removeOps(opsId, date)}>{t('btn.hapus')}</button>
    : <button type="button" className="btn-action-del" disabled title={t('btn.hapusNoAccess')} style={{ opacity: 0.4, cursor: 'not-allowed' }}>{t('btn.hapus')}</button>);

  function exportCsv() {
    const q = (v) => '"' + String(v == null ? '' : v).replace(/,/g, ';').trim() + '"';
    const lines = [];
    if (moduleType === 'rest') {
      lines.push(['table.date', 'table.opsId', 'table.name', 'table.agency', 'table.departement', 'table.checkIn', 'table.breakOut', 'table.breakIn', 'table.estMasuk', 'table.duration', 'table.alertStatus', 'table.preWorkStatus'].map((k) => q(t(k))).join(','));
      (rest ? rest.rows : []).forEach((r) => lines.push([r.date, r.opsId, r.name, r.agency, r.dept, formatTime(r.checkInTime) || '-', formatTime(r.breakOutTime) || '-', formatTime(r.breakInTime) || '-', r.estMasuk || '-', r.durationStr || '-',
        ALERT_LABEL[r.alertKey], preWorkText(getPreWorkStatus(pw, r.opsId, r.date))].map(q).join(',')));
    } else {
      lines.push(['table.date', 'table.opsId', 'asset.table.nameOperator', 'asset.table.sesi', 'table.departement', 'asset.table.snFull', 'filter.station', 'asset.table.jamPinjam', 'asset.table.jamKembali', 'asset.table.durasi', 'asset.table.status', 'asset.table.picInput'].map((k) => q(t(k))).join(','));
      (asset ? asset.rows : []).forEach((r) => lines.push([r.date, r.opsId, r.name, 'Sesi ' + r.sesi, r.dept, r.snFull, r.station || t('dbAsset.notAssigned'), formatTime(r.pinjamTime) || '-', formatTime(r.kembaliTime) || '-', r.durationStr,
        r.statusKey === 'selesai' ? 'Selesai/Kembali' : 'Sedang Dipinjam', r.picEmail].map(q).join(',')));
    }
    const label = range.start === range.end ? range.start : range.start + '_sd_' + range.end;
    const blob = new Blob(['\uFEFF' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = moduleType.toUpperCase() + '_Monitoring_' + label + '.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ===== Import Master Karyawan =====
  function processImportedData(headers, rows) {
    const idxOpsId = headers.findIndex((h) => h.includes('ops id') || h.includes('opsid'));
    const idxName = headers.findIndex((h) => h.includes('name') || h.includes('nama'));
    const idxAgency = headers.findIndex((h) => h.includes('agency') || h.includes('vendor'));
    const idxDept = headers.findIndex((h) => h.includes('departement') || h.includes('department'));
    if (idxOpsId === -1 || idxName === -1) { showToast('❌ Format kolom file tidak dikenali!', 'err'); return; }
    const updates = {};
    rows.forEach((cols) => {
      const rawId = cols[idxOpsId] ? String(cols[idxOpsId]).trim() : '';
      if (!rawId) return;
      updates[FB_ROOT + '/master/' + normalizeOpsId(rawId)] = {
        name: cols[idxName] ? String(cols[idxName]).trim() : '',
        dept: idxDept !== -1 && cols[idxDept] ? String(cols[idxDept]).trim() : 'SOC Operator',
        agency: idxAgency !== -1 && cols[idxAgency] ? String(cols[idxAgency]).trim() : 'Dedicated Vendor',
      };
    });
    multiUpdate(updates).then(() => showToast('📥 Impor Master Karyawan Sukses!', 'ok'));
  }
  async function handleFileImport(file) {
    if (!file) return;
    const name = file.name.toLowerCase();
    try {
      if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
        if (!rows.length) return;
        processImportedData(rows[0].map((h) => String(h).trim().toLowerCase()), rows.slice(1));
      } else {
        const lines = (await file.text()).split('\n');
        if (!lines.length) return;
        const delimiter = lines[0].includes('\t') ? '\t' : (lines[0].includes(';') ? ';' : ',');
        processImportedData(lines[0].split(delimiter).map((h) => h.replace(/"/g, '').trim().toLowerCase()), lines.slice(1).map((l) => l.split(delimiter).map((c) => c.replace(/"/g, '').trim())));
      }
    } catch (err) { showToast('❌ Gagal memproses file Excel.', 'err'); }
  }

  const switchModule = (m) => {
    setModuleType(m);
    if (m === 'attn' || m === 'sum') setFmsOpened(true);
    else focusOps();
  };
  const toggleSummary = () => setSummaryCollapsed((c) => { const n = !c; try { localStorage.setItem(SUMMARY_COLLAPSE_KEY, n ? '1' : '0'); } catch { /* abaikan */ } return n; });
  const sortBy = (col) => setSort((s) => (s.col === col ? { col, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { col, dir: 'desc' }));
  const arrow = (col) => (sort.col === col ? (sort.dir === 'desc' ? '▼' : '▲') : '↕');
  const isRest = moduleType === 'rest', isAsset = moduleType === 'asset', isMain = isRest || isAsset;
  const hlRest = (r) => lastSubmitted && r.opsId.toLowerCase() === lastSubmitted.toLowerCase();

  const connClass = 'conn-status conn-' + (conn === 'online' ? 'online' : (conn === 'offline' ? 'offline' : 'connecting'));
  const connKey = conn === 'online' ? 'conn.online' : (conn === 'offline' ? 'conn.offlineReconnect' : 'conn.menghubungkan');
  const now = new Date();
  const hdr = ({
    rest: { icon: 'fa-hourglass-half', title: t('nav.restTime'), sub: t('header.subtitleRest') },
    asset: { icon: 'fa-mobile-screen-button', title: t('nav.assetUsage'), sub: t('header.subtitleAsset') },
    attn: { icon: 'fa-clipboard-check', title: 'Pre-Work by Attendance FMS', sub: 'Cek Pre-Work operator terhadap Clock In FMS' },
    sum: { icon: 'fa-chart-line', title: 'Summary Pre-Work per Vendor', sub: 'Achievement submit Pre-Work per Agency' },
  })[moduleType] || { icon: 'fa-hourglass-half', title: t('nav.restTime'), sub: '' };

  return (
    <div className="wrapper">
      <header className="rtx-header">
        <div className="rtx-left">
          <button type="button" className="rtx-hbtn" onClick={toggleSidebar} title="Buka Menu" aria-label="Buka Menu"><i className="fa-solid fa-bars" /></button>
          <div className="rtx-logo"><i className={'fa-solid ' + hdr.icon} /></div>
          <div className="rtx-titles">
            <h1>{hdr.title}</h1>
            <p><b>PALANGKA RAYA DC</b> · <span id="subHeaderTitle">{hdr.sub}</span></p>
          </div>
        </div>
        <div className="rtx-right">
          <span id="connStatus" className={connClass} style={{ margin: 0 }}><span className="conn-dot" /><span id="connStatusText">{t(connKey)}</span></span>
          <span className="rtx-clock"><Clock color="#e2e8f0" /></span>
          {isMain && <button type="button" className="rtx-import" id="btnImportMaster" onClick={() => filePicker.current.click()}><i className="fa-solid fa-file-import" /> <span>{t('btn.importExcel')}</span></button>}
        </div>
      </header>
      <main className="main-content">
        <div className="module-switcher">
          <button type="button" className={'tab-btn' + (isRest ? ' active' : '')} id="tabRestBtn" onClick={() => switchModule('rest')}>⏳ <span>{t('nav.restTime')}</span></button>
          <button type="button" className={'tab-btn' + (isAsset ? ' active' : '')} id="tabAssetBtn" onClick={() => switchModule('asset')}>📱 <span>{t('nav.assetUsage')}</span></button>
          <button type="button" className={'tab-btn' + (moduleType === 'attn' ? ' active' : '')} id="tabAttnBtn" onClick={() => switchModule('attn')}>📋 Pre-Work by Attendance FMS</button>
          <button type="button" className={'tab-btn' + (moduleType === 'sum' ? ' active' : '')} id="tabSumBtn" onClick={() => switchModule('sum')}>📈 Summary Pre-Work per Vendor</button>
          <input type="file" id="filePicker" accept=".txt,.csv,.xlsx,.xls" style={{ display: 'none' }} ref={filePicker} onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; handleFileImport(f); }} />
        </div>

        {isMain && (
          <div className="input-panel">
            <h3>
              <span id="formTitle">{t(isRest ? 'form.titleRest' : 'form.titleAsset')}</span>
            </h3>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', marginBottom: 14, paddingBottom: 14, borderBottom: '1px dashed var(--border-color)' }}>
              <div className="form-group"><label>{t('date.start')}</label><input type="date" id="filterTanggalStart" style={{ width: 150 }} value={filters.dateStart}
                onChange={(e) => { setFilters((f) => ({ ...f, dateStart: e.target.value })); followToday.current = false; }} /></div>
              <div className="form-group"><label>{t('date.end')}</label><input type="date" id="filterTanggalEnd" style={{ width: 150 }} value={filters.dateEnd}
                onChange={(e) => { setFilters((f) => ({ ...f, dateEnd: e.target.value })); followToday.current = false; }} /></div>
              <button type="button" className="btn-primary" style={{ backgroundColor: '#64748b' }} onClick={() => { const d = todayStr(); setFilters((f) => ({ ...f, dateStart: d, dateEnd: d })); followToday.current = true; lastCalendarDate.current = d; }}>{t('date.today')}</button>
              <div className="form-group"><label id="filterTimeLabel">{isRest ? '🕐 Filter Jam Check In :' : '🕐 Filter Jam Pinjam :'}</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="text" id="filterTimeFrom" placeholder="HH:mm" maxLength={5} inputMode="numeric" autoComplete="off" title="Dari jam (format 24 jam), contoh 05:30" style={{ width: 90, textAlign: 'center' }}
                    value={filters.timeFrom} onChange={(e) => setFilters((f) => ({ ...f, timeFrom: maskTimeInput(e.target.value) }))} onBlur={() => setFilters((f) => ({ ...f, timeFrom: fixTimeInput(f.timeFrom) }))} />
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', whiteSpace: 'nowrap' }}>s.d</span>
                  <input type="text" id="filterTimeTo" placeholder="HH:mm" maxLength={5} inputMode="numeric" autoComplete="off" title="Sampai jam (format 24 jam), contoh 07:00" style={{ width: 90, textAlign: 'center' }}
                    value={filters.timeTo} onChange={(e) => setFilters((f) => ({ ...f, timeTo: maskTimeInput(e.target.value) }))} onBlur={() => setFilters((f) => ({ ...f, timeTo: fixTimeInput(f.timeTo) }))} />
                </div></div>
              <button type="button" className="btn-primary" style={{ backgroundColor: '#64748b' }} title="Kosongkan filter jam" onClick={() => setFilters((f) => ({ ...f, timeFrom: '', timeTo: '' }))}>✕ Reset Jam</button>
              <div className="form-group"><label>{t('filter.dept')}</label>
                <select id="filterDept" style={{ width: 150 }} value={filters.dept} onChange={setFilter('dept')}>
                  <option value="All">{t('filter.allDept')}</option>{DEPTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select></div>
              <div className="form-group"><label>{t('filter.status')}</label>
                <select id="filterBreakType" style={{ width: 150 }} value={filters.status} onChange={setFilter('status')}>
                  <option value="All">{t('filter.allStatus')}</option><option value="Break Out">{t('filter.statusBreakOut')}</option><option value="Break In">{t('filter.statusBreakIn')}</option>
                </select></div>
              {isAsset && (
                <div className="form-group" id="filterStationGroup"><label>{t('filter.station')}:</label>
                  <select id="filterStation" style={{ width: 150 }} value={filters.station} onChange={setFilter('station')}>
                    <option value="All">{t('filter.allStation')}</option>{STATION_LIST.map((st) => <option key={st} value={st}>{st}</option>)}<option value="Unassigned">{t('dbAsset.notAssigned')}</option>
                  </select></div>
              )}
              <div className="form-group"><label>{t('filter.cari')}</label>
                <input type="text" id="searchGlobal" placeholder={t(isRest ? 'filter.cariPlaceholder' : 'filter.cariPlaceholderAsset')} style={{ width: 150 }} value={filters.search} onChange={setFilter('search')} /></div>
              <button type="button" className="btn-primary" style={{ backgroundColor: '#64748b' }}
                onClick={() => { setFilters((f) => ({ ...f, timeFrom: '', timeTo: '', dept: 'All', status: 'All', station: 'All', search: '' })); }}>{t('filter.resetBtn')}</button>
            </div>
            <div className="form-row">
              <div className="form-group"><label>{t('form.opsId')}</label>
                <input type="text" id="inputOpsId" ref={opsRef} placeholder={t('form.opsIdPlaceholder')} required autoComplete="off" style={{ width: 140 }} value={form.ops} onChange={onOpsChange} onKeyDown={onEnter} /></div>
              {isAsset && (
                <div className="form-group" id="groupAssetSn"><label>{t('form.snLabel')}</label>
                  <input type="text" id="inputAssetSn" ref={snRef} placeholder={t('form.snPlaceholder')} maxLength={5} autoComplete="off" style={{ width: 130, fontWeight: 700, color: '#e67e22' }} value={form.sn} onChange={onSnChange} onKeyDown={onEnter} /></div>
              )}
              <div className="form-group"><label>{t('form.namaOperator')}</label>
                <input type="text" id="inputNama" ref={namaRef} placeholder={form.nameEditable ? 'Ketik Nama Baru...' : t('form.namaPlaceholder')} readOnly={!form.nameEditable} style={{ width: 180, fontWeight: 600 }}
                  value={dispName} onChange={(e) => setForm((f) => ({ ...f, nama: e.target.value }))} onKeyDown={onEnter} /></div>
              <div className="form-group"><label>{t('form.departement')}</label>
                <select id="inputDept" style={{ width: 155, fontWeight: 600 }} value={dispDept} disabled={!!foundUser} onChange={(e) => setForm((f) => ({ ...f, dept: e.target.value }))}>
                  {DEPTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select></div>
              <div className="form-group"><label>{t('form.aktivitasLabel')}</label>
                <div id="predictedAction" className="next-action-badge" style={predStyle}>{predicted ? predicted.action : t('predicted.scan')}</div></div>
              <div className="form-group" style={{ flexDirection: 'row', gap: 10 }}>
                <button type="button" className="btn-primary" onClick={() => { clearTimeout(debounceTimer.current); submitLog(false); }}>{t('btn.submit')}</button>
                <button type="button" className="btn-success" onClick={exportCsv}>📊 <span>{t('btn.exportExcel')}</span></button>
                {isAsset && <button type="button" className="btn-info" id="btnDatabaseAsset" style={{ background: '#7c3aed', color: '#fff' }} onClick={() => setDbAssetOpen(true)}>🗄️ <span>{t('btn.databaseAsset')}</span></button>}
                <button type="button" className="btn-danger" id="btnResetData" onClick={clearAll}>{t('btn.resetData')}</button>
              </div>
            </div>
          </div>
        )}

        {isMain && (
          <div className="main-layout">
            <div className="grid-header">
              <div className="title-section">
                <button type="button" className="summary-toggle-btn" id="summaryToggleBtn" onClick={toggleSummary}>{summaryCollapsed ? '🔽 ' + t('summary.show') : '🔼 ' + t('summary.hide')}</button>
                <div id="summaryBoxesArea" style={{ display: summaryCollapsed ? 'none' : 'block' }}>
                  {isRest && rest && (
                    <div className="center-box-wrapper" id="restBoxWrapper">
                      {[['summary.totalMasuk', '#0f766e', '#ccfbf1', 'summary.checkInSub', rest.counts.totalMasuk, 'mpTotalMasuk'], ['summary.actualRest', '#c2410c', '#ffedd5', 'summary.istirahatSub', rest.counts.actualRest, 'actualRestCount'],
                        ['summary.doneRest', '#047857', '#d1fae5', 'summary.selesaiSub', rest.counts.done, 'mpDoneRestCount'], ['summary.totalSisa', '#a16207', '#fef9c3', 'summary.belumSub', rest.counts.belum, 'mpBelumRest']].map(([title, c, bg, sub, n, id]) => (
                        <div className="center-box" key={id}><div className="box-title" style={{ color: c }}>{t(title)}</div>
                          <div className="actual-rest" style={{ background: bg, color: c }}><div>{t(sub)}</div><div id={id} className="counter-num">{n}</div></div>
                          {id === 'actualRestCount' && quota && (
                            <div id="restQuotaInfo" style={{ marginTop: 4, fontSize: 10.5, fontWeight: 700, textAlign: 'center', color: quota.full ? '#b91c1c' : '#64748b' }}>
                              Kuota {quota.resting}/{quota.max}{quota.full ? ' · PENUH' : ''} <span style={{ fontWeight: 500 }}>({quota.percent}% dari {quota.total} MP Operator)</span>
                            </div>
                          )}</div>
                      ))}
                    </div>
                  )}
                  {isAsset && asset && (
                    <div className="center-box-wrapper" id="assetBoxWrapper">
                      {[['asset.totalPeminjam', '#0f766e', '#ccfbf1', 'asset.hariIniSub', asset.counts.total, 'assetTotalPinjam'], ['asset.sedangMeminjam', '#c2410c', '#ffedd5', 'asset.belumKembaliSub', asset.counts.active, 'assetActivePinjam'],
                        ['asset.sudahKembali', '#047857', '#d1fae5', 'summary.selesaiSub', asset.counts.done, 'assetDoneKembali']].map(([title, c, bg, sub, n, id]) => (
                        <div className="center-box" key={id}><div className="box-title" style={{ color: c }}>{t(title)}</div>
                          <div className="actual-rest" style={{ background: bg, color: c }}><div>{t(sub)}</div><div id={id} className="counter-num">{n}</div></div></div>
                      ))}
                      <div className="center-box" style={{ width: 210, textAlign: 'left' }}>
                        <div className="box-title" style={{ color: '#7c3aed', textAlign: 'center' }}>📦 <span>{t('asset.pdaIdle')}</span></div>
                        <div className="mini-log-list"><table style={{ width: '100%', fontSize: 11.5, borderCollapse: 'collapse', marginTop: 4 }}><tbody id="assetIdleTableBody">
                          {STATION_LIST.map((st) => <tr key={st}><td style={{ padding: '2px 4px' }}><span className={'badge ' + getStationBadgeClass(st)} style={{ fontSize: 10.5 }}>{st}</span></td><td style={{ padding: '2px 4px', textAlign: 'right', fontWeight: 700 }}>{idleCounts[st]}</td></tr>)}
                        </tbody></table></div>
                      </div>
                      <div className="center-box" style={{ width: 230, textAlign: 'left' }}>
                        <div className="box-title" style={{ color: '#b91c1c', textAlign: 'center' }}>🔴 <span>{t('asset.operatorBelumKembali')}</span></div>
                        <div id="assetBelumKembaliBody" className="mini-log-list">
                          {!asset.belumKembali.length ? <div style={{ padding: '8px 4px', color: 'var(--text-muted)', textAlign: 'center', fontSize: 11 }}>✅ Semua PDA sudah kembali</div> : asset.belumKembali.map((item, idx) => {
                            const over = item.diffMins >= 240; // >= 4 jam belum kembali dianggap overdue
                            return (
                              <div className="mini-log-row" key={item.opsId + idx}>
                                <div className="belum-info" onClick={() => setOperatorDetail(item)} style={{ cursor: 'pointer' }} title={'Klik buat lihat detail: ' + item.name + ' | SN: ' + item.snFull + ' | Pinjam jam ' + formatTime(item.pinjamTime)}>
                                  <div className="belum-name" style={over ? { color: '#b91c1c' } : undefined}>{(over ? '⚠️ ' : '') + item.name}</div><div className="belum-opsid">{item.opsId}</div>
                                </div>
                                <div className="belum-dur" style={over ? { color: '#b91c1c' } : undefined}>{Math.floor(item.diffMins / 60) + 'j ' + (item.diffMins % 60) + 'm'}</div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      <div className="center-box" style={{ width: 260, textAlign: 'left' }}>
                        <div className="box-title" style={{ color: '#0369a1', textAlign: 'center' }}>🕒 <span>{t('asset.aktivitasLogInput')}</span></div>
                        <div id="assetActivityLogBody" className="mini-log-list">
                          {!asset.activity.length ? <div style={{ padding: '8px 4px', color: 'var(--text-muted)', textAlign: 'center', fontSize: 11 }}>{t('asset.belumAdaAktivitas')}</div> : asset.activity.slice(0, 15).map((item, i) => {
                            const isPinjam = item.action === 'Pinjam PDA';
                            return (
                              <div className="mini-log-row" key={i} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 3 }} title={'Operator: ' + item.name + ' | SN: ' + item.snFull}>
                                <div className="actlog-pic-full">👤 {item.picEmail && item.picEmail !== '-' ? item.picEmail : 'unknown'}</div>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                                  <span className="actlog-added-line">added <b style={{ fontFamily: 'monospace', color: 'var(--text-main)' }}>{item.opsId}</b></span>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                                    <span className="actlog-badge" style={{ background: isPinjam ? '#ffedd5' : '#d1fae5', color: isPinjam ? '#c2410c' : '#047857' }}>{isPinjam ? '"Pinjam"' : '"Kembali"'}</span>
                                    <span className="actlog-time">{formatTime(item.timestamp)}</span>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {isRest && rest && (
              <div className="table-container" id="restTableContainer">
                <table className="data-table" id="dataTableToExport">
                  <thead><tr>
                    <th style={{ width: '8%' }}>{t('table.date')}</th><th style={{ width: '7%' }}>{t('table.opsId')}</th><th style={{ width: '15%' }}>{t('table.name')}</th><th style={{ width: '14%' }}>{t('table.agency')}</th>
                    <th style={{ width: '13%' }}>{t('table.departement')}</th><th style={{ width: '7%' }}>{t('table.checkIn')}</th><th style={{ width: '7%' }}>{t('table.breakOut')}</th><th style={{ width: '7%' }}>{t('table.breakIn')}</th>
                    <th style={{ width: '5%' }}>{t('table.estMasuk')}</th>
                    <th style={{ width: '8%' }} className="th-sortable" id="thSortDuration" onClick={() => sortBy('duration')}><span className="th-flex"><span>{t('table.duration')}</span><span className="sort-arrow">{arrow('duration')}</span></span></th>
                    <th style={{ width: '13%' }} className="th-sortable" id="thSortAlert" onClick={() => sortBy('alert')}><span className="th-flex"><span>{t('table.alertStatus')}</span><span className="sort-arrow">{arrow('alert')}</span></span></th>
                    <th style={{ width: '11%', whiteSpace: 'nowrap' }}>{t('table.preWorkStatus')}</th><th style={{ width: '6%' }}>{t('table.action')}</th>
                  </tr></thead>
                  <tbody id="tableBody">
                    {rest.rows.map((r) => (
                      <tr key={r.key} className={[r.rowClass, hlRest(r) ? 'row-highlight' : ''].filter(Boolean).join(' ')}>
                        <td>{r.date}</td>
                        <td><span className="badge badge-dept">{r.opsId}</span></td>
                        <td style={{ textAlign: 'left', fontWeight: 600 }}>{r.name}</td>
                        <td><span className="badge badge-dept" style={{ fontWeight: 500 }}>{r.agency}</span></td>
                        <td><span className="badge badge-dept">{r.dept}</span></td>
                        <TimeCell time={r.checkInTime} label="Check In" onSave={(v) => saveTime(r.opsId, 'Check In', r.date, v)} onRollback={() => rollback(r.opsId, r.date, 'Check In')} />
                        <TimeCell time={r.breakOutTime} label="Break Out" onSave={(v) => saveTime(r.opsId, 'Break Out', r.date, v)} onRollback={() => rollback(r.opsId, r.date, 'Break Out')} />
                        <TimeCell time={r.breakInTime} label="Break In" onSave={(v) => saveTime(r.opsId, 'Break In', r.date, v)} onRollback={() => rollback(r.opsId, r.date, 'Break In')} />
                        <td><span className="badge badge-time" style={{ color: '#c2410c', cursor: 'default', background: 'var(--table-header-bg)' }}>{r.estMasuk || '-'}</span></td>
                        <td style={{ fontWeight: 700 }}>{r.durationStr || '-'}</td>
                        <td>{r.alertKey === 'Belum Istirahat'
                          ? <span className="badge" style={{ background: 'var(--table-header-bg)', color: 'var(--text-main)' }}>Belum Istirahat</span>
                          : <span className={'badge ' + ALERT_CLASS[r.alertKey]}>{ALERT_LABEL[r.alertKey]}</span>}<CycleGapBadge gaps={r.gaps} /></td>
                        <td><PreWorkBadge r={getPreWorkStatus(pw, r.opsId, r.date)} /></td>
                        <td><DeleteBtn opsId={r.opsId} date={r.date} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {isAsset && asset && (
              <div className="table-container" id="assetTableContainer">
                <table className="data-table" id="assetDataTableToExport">
                  <thead><tr>
                    <th style={{ width: '7%' }}>{t('table.date')}</th><th style={{ width: '7%' }}>{t('table.opsId')}</th><th style={{ width: '12%' }}>{t('asset.table.nameOperator')}</th><th style={{ width: '6%' }}>{t('asset.table.sesi')}</th>
                    <th style={{ width: '9%' }}>{t('table.departement')}</th><th style={{ width: '9%' }}>{t('asset.table.snFull')}</th><th style={{ width: '7%' }}>{t('filter.station')}</th>
                    <th style={{ width: '7%' }}>{t('asset.table.jamPinjam')}</th><th style={{ width: '7%' }}>{t('asset.table.jamKembali')}</th><th style={{ width: '7%' }}>{t('asset.table.durasi')}</th>
                    <th style={{ width: '7%' }}>{t('asset.table.status')}</th><th style={{ width: '10%' }}>{t('asset.table.picInput')}</th><th style={{ width: '5%' }}>{t('table.action')}</th>
                  </tr></thead>
                  <tbody id="assetTableBody">
                    {asset.rows.map((r) => (
                      <tr key={r.key} className={lastSubmitted && r.opsId.toLowerCase() === lastSubmitted.toLowerCase() && r.isLastCycle ? 'row-highlight' : ''}>
                        <td>{r.date}</td>
                        <td><span className="badge badge-dept">{r.opsId}</span></td>
                        <td style={{ textAlign: 'left', fontWeight: 600 }}>{r.name}</td>
                        <td><span className="badge badge-time">{'Sesi ' + r.sesi}</span></td>
                        <td><span className="badge badge-dept">{r.dept}</span></td>
                        <td style={{ fontFamily: 'monospace', fontWeight: 700, color: '#e67e22' }}>{r.snFull}</td>
                        <td><span className={'badge ' + getStationBadgeClass(r.station)}>{r.station || t('dbAsset.notAssigned')}</span></td>
                        <td><span className="badge badge-time">{r.pinjamTime ? formatTime(r.pinjamTime) : '-'}</span></td>
                        <td><span className="badge badge-time">{r.kembaliTime ? formatTime(r.kembaliTime) : '-'}</span></td>
                        <td style={{ fontWeight: 700 }}>{r.durationStr}</td>
                        <td>{r.statusKey === 'selesai' ? <span className="badge alert-disiplin">Selesai/Kembali</span> : <span className="badge alert-istirahat">Sedang Dipinjam</span>}</td>
                        <td style={{ fontSize: 11, color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 0 }} title={r.picEmail}>{r.picEmail}</td>
                        <td><DeleteBtn opsId={r.opsId} date={r.date} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Pre-Work by Attendance FMS & Summary per Vendor: dimuat saat tab pertama kali dibuka, lalu tetap ter-mount */}
        {fmsOpened && (
          <>
            <div style={{ display: moduleType === 'attn' ? 'contents' : 'none' }}>
              <AttendancePanel att={att} pwState={pw} master={master} canDelete={canDelete} showToast={showToast} email={email} />
            </div>
            <div style={{ display: moduleType === 'sum' ? 'contents' : 'none' }}>
              <SummaryPanel att={att} pwState={pw} showToast={showToast} />
            </div>
          </>
        )}
      </main>

      {blockModal && <BlockModal data={blockModal} onClose={() => { setBlockModal(null); clearForm(true); }} />}
      {notChecked && <NotCheckedInModal opsId={notChecked} onClose={() => { setNotChecked(null); focusOps(); }} />}
      {lockModal && <LockModal data={lockModal} onClose={() => { setLockModal(null); focusOps(); }} />}
      {wrongDevice && <WrongDeviceModal data={wrongDevice} onClose={() => { setWrongDevice(null); focusOps(); }} />}
      {operatorDetail && <OperatorDetailModal item={operatorDetail} station={pdaStationMap[operatorDetail.snFull]} onClose={() => setOperatorDetail(null)} />}
      {otShowing && <OvertimeModal items={otItems} now={now} onClose={() => { setOtItems([]); }} />}
      {dbAssetOpen && (
        <DatabaseAssetModal t={t} pdaStationMap={pdaStationMap} canEdit={canDelete} onClose={() => setDbAssetOpen(false)}
          onAdd={(sn, st) => (canDelete ? setPdaStation(sn, st) : Promise.resolve(showToast('🚫 Kamu gak punya akses buat ubah Database Asset.', 'err')))}
          onUpdate={(sn, st) => (canDelete ? setPdaStation(sn, st) : showToast('🚫 Kamu gak punya akses buat ubah Database Asset.', 'err'))}
          onDelete={(sn) => { if (!canDelete) { showToast('🚫 Kamu gak punya akses buat ubah Database Asset.', 'err'); return; } if (window.confirm('Hapus SN ' + sn + ' dari Database Asset?')) removePdaStation(sn); }} />
      )}
      <span data-theme-marker={theme} style={{ display: 'none' }} />
    </div>
  );
}

export default function RestTimeModule() {
  // Tema gelap dibaca dari localStorage 'global_theme' (sama seperti versi lama; tidak ada tombol toggle di halaman ini)
  const theme = (() => { try { return localStorage.getItem('global_theme') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; } })();
  return (
    <ModuleLayout moduleKey="rest-time" dict={dict} className="mod-rest-time" frameClassName="mod-rt-frame" scrollAttrs={{ 'data-theme': theme }} hideHamburger>
      <RestPage theme={theme} />
    </ModuleLayout>
  );
}
