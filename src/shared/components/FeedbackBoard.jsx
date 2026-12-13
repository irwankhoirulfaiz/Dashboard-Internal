import { useEffect, useRef, useState } from 'react';
import { getDatabase, limitToLast, onValue, push, query, ref } from 'firebase/database';
import { app } from '../../lib/firebase.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { useToast } from './ToastProvider.jsx';

// Papan "Saran & Masukan" — satu implementasi untuk semua modul (dulu feedback-board.js).
// Node: prDcGlobal/feedback. Penulis satu format: { message, user, userEmail, createdAt (epoch ms), module?, category? }.
// Pembaca toleran: createdAt angka ATAU string ISO; pengirim `user` ATAU `userEmail`.
const ROOT = 'prDcGlobal/feedback';
const LIMIT = 200;

function createdAtToTime(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') { const n = new Date(v).getTime(); return Number.isNaN(n) ? 0 : n; }
  return 0;
}

const MODULE_OPTIONS = [
  ['Inbound', 'feedback.module.inbound'],
  ['Rest Time', 'feedback.module.restTime'],
  ['Asset Usage Monitoring', 'feedback.module.assetUsageMonitoring'],
  ['Performance Bagger', 'feedback.module.performanceBagger'],
  ['Outbound Monitoring', 'feedback.module.outboundMonitoring'],
  ['Inventory Control', 'feedback.module.inventoryControl'],
];
const CATEGORY_OPTIONS = [['Bug', 'feedback.category.bug'], ['Fitur', 'feedback.category.feature']];

// t = fungsi terjemah kamus modul pemanggil. Kalau key belum ada di kamus, t() balikin key -> pakai teks cadangan.
function makeTr(t) {
  return (key, fallback) => {
    const v = t(key);
    return v && v !== key ? v : fallback;
  };
}

// taggable=false: papan tanpa pilihan Modul/Kategori (mis. Performance Bagger). focusOnOpen=false: jangan fokus ke textarea.
export default function FeedbackBoard({ open, onClose, t, formatTime = (d) => d.toLocaleString(), taggable = true, focusOnOpen = true }) {
  const { user } = useAuth();
  const showToast = useToast();
  const tr = makeTr(t);

  const [entries, setEntries] = useState([]);
  const [status, setStatus] = useState('idle'); // idle | loaded | error | errorConn
  const [moduleVal, setModuleVal] = useState('');
  const [categoryVal, setCategoryVal] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const attached = useRef(false);
  const unsubRef = useRef(null);

  // Listener real-time dipasang SEKALI, saat papan pertama kali dibuka
  useEffect(() => {
    if (!open || attached.current) return;
    attached.current = true;
    try {
      const q = query(ref(getDatabase(app), ROOT), limitToLast(LIMIT));
      unsubRef.current = onValue(q, (snap) => {
        const val = snap.val() || {};
        setEntries(
          Object.keys(val)
            .filter((k) => val[k] && typeof val[k] === 'object')
            .map((k) => ({ ...val[k], _key: k }))
            .sort((a, b) => createdAtToTime(b.createdAt) - createdAtToTime(a.createdAt)),
        );
        setStatus('loaded');
      }, (err) => {
        console.error('Gagal baca Saran & Masukan:', err);
        setStatus('error');
      });
    } catch (e) {
      attached.current = false;
      console.error('Gagal pasang listener Saran & Masukan:', e);
      setStatus('errorConn');
    }
  }, [open]);

  useEffect(() => () => { if (unsubRef.current) unsubRef.current(); }, []);

  useEffect(() => {
    if (!open || !focusOnOpen) return undefined;
    const id = setTimeout(() => inputRef.current && inputRef.current.focus(), 50);
    return () => clearTimeout(id);
  }, [open]);

  async function submit() {
    if (taggable && (!moduleVal || !categoryVal)) {
      showToast(tr('feedback.err.selectModuleCategory', 'Pilih Modul dan Kategori dulu.'), 'err');
      return;
    }
    const text = message.trim();
    if (!text) return;
    setBusy(true);
    try {
      const email = user?.email || null;
      await push(ref(getDatabase(app), ROOT), {
        message: text,
        user: user?.displayName || email || 'unknown',
        userEmail: email,
        createdAt: Date.now(),
        ...(taggable ? { module: moduleVal, category: categoryVal } : {}),
      });
      setMessage(''); setModuleVal(''); setCategoryVal('');
    } catch (err) {
      console.error('Gagal kirim Saran & Masukan:', err);
      const base = tr('toast.err.saveFeedback', null);
      const detail = err && err.message ? err.message : String(err);
      showToast(base !== null ? base + detail : tr('feedback.errorSend', 'Gagal mengirim saran. Coba lagi.'), 'err');
    } finally {
      setBusy(false);
    }
  }

  function userLabel(it) {
    if (it.user) return String(it.user);
    if (it.userEmail) return String(it.userEmail).split('@')[0];
    return tr('feedback.anon', 'unknown');
  }

  let listBody = null;
  if (status === 'idle') { const loading = tr('feedback.loading', null); if (loading) listBody = <div className="fb-board-empty">{loading}</div>; }
  if (status === 'error') listBody = <div className="fb-board-empty">{tr('feedback.errorLoad', 'Gagal memuat saran.')}</div>;
  else if (status === 'errorConn') listBody = <div className="fb-board-empty">{tr('feedback.errorConn', 'Belum terhubung ke database.')}</div>;
  else if (status === 'loaded') {
    listBody = entries.length ? entries.map((it) => {
      const d = it.createdAt ? new Date(it.createdAt) : null;
      const time = d && !Number.isNaN(d.getTime()) ? formatTime(d) : '-';
      const catCls = it.category === 'Bug' ? 'is-bug' : (it.category === 'Fitur' ? 'is-fitur' : '');
      return (
        <div className="fb-board-item" key={it._key}>
          <div className="fb-board-item-head">
            <span className="fb-board-item-user">{userLabel(it)}</span>
            <span className="fb-board-item-time">{time}</span>
          </div>
          {(it.module || it.category) && (
            <div className="fb-board-item-tags">
              {it.module && <span className="fb-board-item-tag">{it.module}</span>}
              {it.category && <span className={'fb-board-item-tag ' + catCls}>{it.category}</span>}
            </div>
          )}
          <p className="fb-board-item-msg">{it.message || ''}</p>
        </div>
      );
    }) : <div className="fb-board-empty">{tr('feedback.empty', 'Belum ada saran.')}</div>;
  }

  return (
    <div className={'fb-board-backdrop' + (open ? ' open' : '')} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="fb-board-card">
        <div className="fb-board-header">
          <h3>💬 <span>{t('feedback.title')}</span></h3>
          <button type="button" onClick={onClose}>✕</button>
        </div>
        <div className="fb-board-form">
          {taggable && <div className="fb-board-form-row">
            <div className="fb-board-form-field">
              <label>{t('feedback.module.label')}</label>
              <select value={moduleVal} onChange={(e) => setModuleVal(e.target.value)}>
                <option value="">{t('feedback.module.placeholder')}</option>
                {MODULE_OPTIONS.map(([v, k]) => <option key={v} value={v}>{t(k)}</option>)}
              </select>
            </div>
            <div className="fb-board-form-field">
              <label>{t('feedback.category.label')}</label>
              <select value={categoryVal} onChange={(e) => setCategoryVal(e.target.value)}>
                <option value="">{t('feedback.category.placeholder')}</option>
                {CATEGORY_OPTIONS.map(([v, k]) => <option key={v} value={v}>{t(k)}</option>)}
              </select>
            </div>
          </div>}
          {taggable && <label className="fb-board-form-detail-label">{t('feedback.detail.label')}</label>}
          <textarea ref={inputRef} maxLength={500} value={message} placeholder={t('feedback.placeholder')}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }} />
          <div className="fb-board-form-footer">
            <button type="button" className="fb-board-submit-btn" disabled={busy} onClick={submit}>{t('feedback.submit')}</button>
          </div>
        </div>
        <div className="fb-board-list">{listBody}</div>
      </div>
    </div>
  );
}
