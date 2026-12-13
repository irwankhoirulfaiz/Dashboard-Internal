// Simpan & muat riwayat chat per-user ke/dari Firebase (dulu chat-sessions.js). Struktur data TIDAK diubah:
//   prDcOdysseyChats/{uid}/{sessionId} = { title, updatedAt, messages:[{role, content}] }
// Bagian tampilan (daftar sesi, klik sesi) ada di komponen React; di sini hanya data.
import { get, getDatabase, ref, serverTimestamp, set } from 'firebase/database';
import { app, auth } from '../../../lib/firebase.js';
import { S } from './state.js';
import { ODYSSEY_CHAT_ROOT } from './state-and-config.js';

export const getCurrentUid = () => (auth.currentUser ? auth.currentUser.uid : null);

// "irwan.faiz@spxexpress.com" -> "Irwan Faiz"; gagal/belum login -> "Lo" (sama seperti dulu)
export function getCurrentUserLabel() {
  const u = auth.currentUser;
  if (!u || !u.email) return 'Lo';
  const name = u.email.split('@')[0].split(/[.\-_]+/).filter(Boolean).map((s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()).join(' ');
  return name || 'Lo';
}
export const newSessionId = () => 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);

// Jangan simpan base64 gambar mentah ke Firebase (berat): konten gambar diganti placeholder teks
export function sanitizeMessagesForSave(history) {
  return history.map((m) => {
    if (Array.isArray(m.content)) {
      const textPart = m.content.find((p) => p && p.type === 'text');
      return { role: m.role, content: (textPart && textPart.text) || '(kirim gambar)' };
    }
    return { role: m.role, content: String(m.content == null ? '' : m.content) };
  });
}

let onSaved = null;
export const setOnSessionSaved = (fn) => { onSaved = fn; };

export function scheduleSaveSession() {
  if (!S.firebaseReady) return; // mode offline: riwayat hanya di memori
  if (!S.chatHistory.length) return;
  clearTimeout(S.saveSessionTimer);
  S.saveSessionTimer = setTimeout(saveSessionNow, 900); // debounce
}

export function sessionTitle(history) {
  const first = history.find((m) => m.role === 'user');
  if (!first) return 'Chat baru';
  const raw = Array.isArray(first.content)
    ? ((first.content.find((p) => p && p.type === 'text') || {}).text || 'Kirim gambar')
    : String(first.content || '');
  return raw.trim().slice(0, 60) || 'Chat baru';
}

export function saveSessionNow() {
  const uid = getCurrentUid();
  if (!uid) return Promise.resolve();
  if (!S.currentSessionId) S.currentSessionId = newSessionId();
  const payload = { title: sessionTitle(S.chatHistory), updatedAt: serverTimestamp(), messages: sanitizeMessagesForSave(S.chatHistory) };
  return set(ref(getDatabase(app), ODYSSEY_CHAT_ROOT + '/' + uid + '/' + S.currentSessionId), payload)
    .then(() => { if (onSaved) onSaved(); })
    .catch((e) => console.warn('Gagal simpen histori chat:', e.message));
}

// Daftar sesi (terbaru dulu): [{ id, title, updatedAt }]
export async function listSessions() {
  const uid = getCurrentUid();
  if (!uid) return null; // belum login
  const snap = await get(ref(getDatabase(app), ODYSSEY_CHAT_ROOT + '/' + uid));
  const items = [];
  snap.forEach((child) => { const v = child.val() || {}; items.push({ id: child.key, title: v.title || 'Chat', updatedAt: v.updatedAt || 0 }); });
  return items.sort((a, b) => b.updatedAt - a.updatedAt);
}

// Isi satu sesi: [{ role, content }] atau null
export async function fetchSessionMessages(sessionId) {
  const uid = getCurrentUid();
  if (!uid) return null;
  const v = (await get(ref(getDatabase(app), ODYSSEY_CHAT_ROOT + '/' + uid + '/' + sessionId))).val();
  if (!v) return null;
  return Array.isArray(v.messages) ? v.messages : [];
}
