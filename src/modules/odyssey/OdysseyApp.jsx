import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../auth/AuthProvider.jsx';
import odysseyLogo from '../../assets/img/odyssey-logo.png';
import { S } from './engine/state.js';
import { registerUi } from './engine/ui.js';
import { askAgent } from './engine/ask-agent.js';
import { loadData } from './engine/load-data.js';
import { maybeShowDailyBriefing } from './engine/inbound-logic.js';
import { buildExplainData } from './engine/explain-panels.js';
import { playChatSound } from './engine/sound.js';
import { fetchSessionMessages, getCurrentUserLabel, listSessions, scheduleSaveSession, setOnSessionSaved } from './engine/sessions.js';
import { renderMarkdown } from './markdown.js';
import { matchCommands } from './commands.js';
import AttachCard from './AttachCard.jsx';
import { InventoryActionCard, RestActionCard } from './ActionCards.jsx';
import './odyssey.css';

const FONT_SIZE_MAP = { small: '13px', normal: '14px', large: '16px' };
const CHAT_WIDTH_MAP = { narrow: 'min(58%, 520px)', normal: 'min(78%, 720px)', wide: 'min(94%, 960px)' };
// Pilihan model (sama dengan dropdown lama): [id, label]
const MODEL_OPTIONS = [['gemini-2.5-flash-lite', 'Odyssey 2.5'], ['gemini-2.5-flash', 'Odyssey 2.5 Pro'], ['gemini-3-flash', 'Odyssey 3.0'], ['gemini-3.1-flash-lite', 'Odyssey 3.1'],
  ['gemini-3.5-flash', 'Odyssey 3.5 Pro'], ['gemini-3.5-flash-lite', 'Odyssey 3.5'], ['gemini-3.6-flash', 'Odyssey 3.6'], ['gemini-3.7-flash', 'Odyssey 3.7'], ['gemini-3.8-flash', 'Odyssey 3.8']];
const ls = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };

// Balasan agent: ngetik dulu (teks mentah) baru di-render jadi markdown. instant=true untuk balasan lama yang dimuat ulang dari riwayat.
function AgentBubble({ text, instant, onTick }) {
  const [shown, setShown] = useState(instant ? text.length : 0);
  const done = shown >= text.length;
  useEffect(() => {
    if (instant) return undefined;
    const speed = text.length > 400 ? 4 : (text.length > 150 ? 10 : 18); // makin panjang, makin cepat
    const stepSize = Math.max(1, Math.round(text.length / 220));
    let i = 0, timer;
    (function step() {
      i += stepSize;
      setShown(Math.min(i, text.length));
      if (onTick) onTick();
      if (i < text.length) timer = setTimeout(step, speed);
    })();
    return () => clearTimeout(timer);
  }, [text, instant]); // eslint-disable-line react-hooks/exhaustive-deps
  const html = done ? renderMarkdown(text) : null;
  if (done && html != null) return <div className="bubble" dangerouslySetInnerHTML={{ __html: html }} />;
  return <div className="bubble">{done ? text : text.slice(0, shown)}{!done && <span className="typewriter-cursor" />}</div>;
}

function Message({ m, userLabel, onImage, onTick }) {
  const [copied, setCopied] = useState(false);
  const [panel, setPanel] = useState({ explain: false, details: false });
  const isUser = m.role === 'user';
  const hasText = !!(m.text && m.text.trim());

  function copy() {
    const finish = () => { setCopied(true); setTimeout(() => setCopied(false), 1500); };
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = m.text; document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); ta.remove(); finish();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(m.text).then(finish).catch(fallback); else fallback();
  }
  // "Explain": breakdown angka dihitung ulang dari data trip yang jadi sumber jawaban (bukan nanya AI lagi), supaya bisa diaudit
  const data = !isUser && hasText && (panel.explain || panel.details) ? buildExplainData(m.text) : null;

  return (
    <div className={'msg ' + (isUser ? 'user' : 'agent')}>
      <div className="msg-row">
        <div className={'avatar ' + (isUser ? 'avatar-user' : 'avatar-agent')}>{isUser ? '👤' : <img src={odysseyLogo} alt="Odyssey" />}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: isUser ? 'flex-end' : 'flex-start' }}>
          <div className="who">
            <span>{isUser ? userLabel : 'Odyssey'}</span>
            {!isUser && m.modelLabel && <span className="model-badge">{m.modelLabel}</span>}
          </div>
          {m.image && <img className="msg-image" src={m.image} alt="gambar terlampir" onClick={() => onImage(m.image)} />}
          {hasText && (isUser ? <div className="bubble">{m.text}</div> : <AgentBubble text={m.text} instant={m.instant} onTick={onTick} />)}
          {m.attachUnits && m.attachUnits.length > 0 && <AttachCard units={m.attachUnits} />}
          {!isUser && hasText && (
            <>
              {panel.explain && (
                <details className="note-details explain-panel" open>
                  <summary>💡 Kenapa jawaban ini?</summary>
                  <div className="inner">
                    {!data ? 'Gak nemu data trip spesifik yang cocok buat di-audit dari balasan ini — coba klik Details buat liat data mentahnya.' : (
                      <>
                        Dari {data.total} trip {data.entityValue ? data.entityLabel + ' ' + data.entityValue : data.entityLabel} {data.scopeLabel}:
                        {data.counts['Late Arrival'] ? <><br />• {data.counts['Late Arrival']} Late</> : null}
                        {data.counts['On Time'] ? <><br />• {data.counts['On Time']} On Time</> : null}
                        {data.counts['Early Arrived'] ? <><br />• {data.counts['Early Arrived']} Early</> : null}
                        {data.counts['In Transit'] ? <><br />• {data.counts['In Transit']} In Transit</> : null}
                        <br /><br /><b>Late rate: {data.lateRate}%</b>
                      </>
                    )}
                  </div>
                </details>
              )}
              {panel.details && (
                <details className="note-details details-panel" open>
                  <summary>📄 Data mentah trip</summary>
                  <div className="inner">
                    {!data || !data.scopeTrips.length ? 'Gak ada trip mentah yang bisa ditampilkan buat balasan ini.' : <AttachCard units={data.scopeTrips} />}
                  </div>
                </details>
              )}
              <div className="msg-actions">
                <button type="button" className={'copy-btn' + (copied ? ' copied' : '')} onClick={copy}>{copied ? '✓ Tersalin' : '📋 Copy'}</button>
                <button type="button" className="copy-btn explain-btn" onClick={() => setPanel((p) => ({ ...p, explain: !p.explain }))}>{panel.explain ? '💡 Tutup' : '💡 Explain'}</button>
                <button type="button" className="copy-btn details-btn" onClick={() => setPanel((p) => ({ ...p, details: !p.details }))}>{panel.details ? '📄 Tutup' : '📄 Details'}</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// Props: visible (popup/tab sedang tampil) dan refreshSignal (naik tiap tombol "Refresh Data" di title bar ditekan)
export default function OdysseyApp({ visible, refreshSignal }) {
  const { user, canDelete } = useAuth();
  const [messages, setMessages] = useState([]);
  const [typing, setTyping] = useState(false);
  const [input, setInput] = useState('');
  const [pendingImage, setPendingImage] = useState(null);
  const [palette, setPalette] = useState({ matches: [], index: 0 });
  const [lightbox, setLightbox] = useState(null);
  const [sidebar, setSidebar] = useState(false);
  const [sessions, setSessions] = useState(undefined); // undefined=memuat, null=belum login, []/[...]
  const [sessionsError, setSessionsError] = useState('');
  const [activeSession, setActiveSession] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fontSize, setFontSize] = useState(() => ls('odysseyFontSize', 'normal'));
  const [chatWidth, setChatWidth] = useState(() => ls('odysseyChatWidth', 'normal'));
  const [sound, setSound] = useState(() => S.soundEnabled);
  const [model, setModel] = useState('');

  const idRef = useRef(0), logRef = useRef(null), inputRef = useRef(null), modelRef = useRef(''), settingsRef = useRef(null);
  modelRef.current = model;
  const userLabel = getCurrentUserLabel();

  const scrollDown = useCallback(() => { const el = logRef.current; if (el) el.scrollTop = el.scrollHeight; }, []);
  useEffect(scrollDown, [messages, typing, scrollDown]);

  const push = useCallback((item) => setMessages((list) => list.concat(Object.assign({ id: ++idRef.current }, item))), []);

  const refreshSessions = useCallback(async () => {
    try {
      const items = await listSessions();
      setSessions(items); setSessionsError(''); setActiveSession(S.currentSessionId);
    } catch (e) { setSessionsError(e.message || String(e)); }
  }, []);

  // Hubungkan engine (ask-agent, agent-reply, load-data) ke tampilan ini
  useEffect(() => {
    const unreg = registerUi({
      addMessage: (role, text, attachUnits, image, modelLabel, instant) => {
        if (!instant) playChatSound(role === 'user' ? 'sent' : 'received');
        push({ kind: 'msg', role: role === 'user' ? 'user' : 'agent', text: text == null ? '' : String(text), attachUnits, image, modelLabel, instant: !!instant });
      },
      addTyping: () => setTyping(true),
      removeTyping: () => setTyping(false),
      renderInventoryActionConfirmCard: (action) => push({ kind: 'invAction', action }),
      renderRestActionConfirmCard: (action) => push({ kind: 'restAction', action }),
      getPreferredModel: () => modelRef.current,
    });
    setOnSessionSaved(refreshSessions);
    return () => { unreg(); setOnSessionSaved(null); };
  }, [push, refreshSessions]);

  // Awal: sinkron status login & hak hapus, muat data semua modul, sapaan, lalu riwayat sesi
  useEffect(() => {
    S.firebaseReady = !!user; S.authCanDelete = !!canDelete;
    let dead = false;
    loadData().then(() => {
      if (dead) return;
      if (!S.chatHistory.length && messagesRef.current === 0) push({ kind: 'msg', role: 'agent', text: 'Halo, ada yang bisa saya bantu?', instant: false });
      maybeShowDailyBriefing();
    });
    refreshSessions();
    return () => { dead = true; };
  }, [user, canDelete]); // eslint-disable-line react-hooks/exhaustive-deps
  const messagesRef = useRef(0);
  messagesRef.current = messages.length;

  // Tombol "Refresh Data" di title bar popup
  const firstRefresh = useRef(true);
  useEffect(() => {
    if (firstRefresh.current) { firstRefresh.current = false; return; }
    loadData();
  }, [refreshSignal]);

  // Ctrl/Cmd+K fokus ke kolom chat (hanya saat Odyssey tampil), Esc tutup lightbox
  useEffect(() => {
    if (!visible) return undefined;
    function onKey(e) {
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (inputRef.current) { inputRef.current.focus(); inputRef.current.select(); } }
      if (e.key === 'Escape') setLightbox(null);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [visible]);

  // Tutup popover pengaturan kalau klik di luar
  useEffect(() => {
    if (!settingsOpen) return undefined;
    const onDown = (e) => { if (settingsRef.current && !settingsRef.current.contains(e.target)) setSettingsOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [settingsOpen]);

  function commitSend(text) {
    const q = (text || '').trim();
    if (!q && !pendingImage) return; // minimal harus ada teks ATAU gambar
    const img = pendingImage;
    setPendingImage(null);
    askAgent(q, img);
  }
  function send() { const q = input; setInput(''); setPalette({ matches: [], index: 0 }); commitSend(q); }
  function runCommand(c) { setInput(''); setPalette({ matches: [], index: 0 }); commitSend(c.query); }

  function onKeyDown(e) {
    if (palette.matches.length) {
      const n = palette.matches.length;
      if (e.key === 'ArrowDown') { e.preventDefault(); setPalette((p) => ({ ...p, index: (p.index + 1) % n })); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setPalette((p) => ({ ...p, index: (p.index - 1 + n) % n })); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); runCommand(palette.matches[palette.index]); return; }
      if (e.key === 'Escape') { e.preventDefault(); setPalette({ matches: [], index: 0 }); return; }
    }
    if (e.key === 'Enter') send();
  }
  function onPaste(e) {
    const items = (e.clipboardData && e.clipboardData.items) || [];
    for (const item of items) {
      if (item.type && item.type.indexOf('image') !== -1) {
        const file = item.getAsFile();
        if (!file) continue;
        const reader = new FileReader();
        reader.onload = (ev) => setPendingImage(ev.target.result);
        reader.readAsDataURL(file);
        e.preventDefault();
        break;
      }
    }
  }

  function startNewChat() {
    setMessages([]); S.chatHistory = []; S.currentSessionId = null; setPendingImage(null);
    push({ kind: 'msg', role: 'agent', text: 'Chat baru dimulai bro. Ada yang bisa gua bantu soal operasional Palangka Raya DC?', instant: false });
    setActiveSession(null);
    refreshSessions();
  }
  async function openSession(id) {
    try {
      const msgs = await fetchSessionMessages(id);
      if (!msgs) return;
      S.currentSessionId = id; S.chatHistory = []; setMessages([]); setPendingImage(null);
      msgs.forEach((m) => {
        const role = m.role === 'user' ? 'user' : 'assistant';
        S.chatHistory.push({ role, content: m.content });
        push({ kind: 'msg', role: role === 'user' ? 'user' : 'agent', text: m.content == null ? '' : String(m.content), instant: true });
      });
      setActiveSession(id);
    } catch (e) { console.warn('Gagal muat sesi:', e.message); }
  }

  function toggleSound() {
    S.soundEnabled = !S.soundEnabled; setSound(S.soundEnabled);
    try { localStorage.setItem('odysseySoundEnabled', S.soundEnabled ? '1' : '0'); } catch { /* abaikan */ }
  }
  const fmtSession = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };

  return (
    <div className="mod-odyssey" style={{ height: '100%', '--chat-font-size': FONT_SIZE_MAP[fontSize] || FONT_SIZE_MAP.normal, '--chat-msg-max-width': CHAT_WIDTH_MAP[chatWidth] || CHAT_WIDTH_MAP.normal }}>
      <div className="wrap">
        <div className="main-row">
          <div className={'sessions-sidebar' + (sidebar ? '' : ' hidden')}>
            <div className="sessions-sidebar-header">
              <span>Riwayat Chat</span>
              <button type="button" title="Tutup riwayat" onClick={() => setSidebar(false)}>✕</button>
            </div>
            <button className="new-session-btn" type="button" onClick={startNewChat}>+ Chat Baru</button>
            <div className="sessions-list">
              {sessionsError ? <div className="sessions-empty">Gagal muat riwayat: {sessionsError}</div>
                : sessions === undefined ? <div className="sessions-empty">Memuat riwayat…</div>
                  : sessions === null ? <div className="sessions-empty">Riwayat cuma kesimpen kalau lagi login &amp; online bro.</div>
                    : !sessions.length ? <div className="sessions-empty">Belum ada riwayat chat.</div>
                      : sessions.map((it) => (
                        <button key={it.id} type="button" className={'session-item' + (it.id === activeSession ? ' active' : '')} onClick={() => openSession(it.id)}>
                          <span className="session-title">{it.title}</span>
                          <span className="session-meta">{it.updatedAt ? fmtSession(it.updatedAt) : ''}</span>
                        </button>
                      ))}
            </div>
          </div>

          <div className="chat-panel">
            <div className="chat-header">
              <div className="avatar avatar-agent"><img src={odysseyLogo} alt="The Odyssey" /></div>
              <div className="chat-header-title"><span className="brand-the">The</span> <span className="brand-odyssey">Odyssey</span></div>
              <div className="header-actions">
                <button className="icon-btn" type="button" title="Riwayat chat" onClick={() => { const next = !sidebar; setSidebar(next); if (next) refreshSessions(); }}>🗂</button>
                <button className="icon-btn" type="button" title={sound ? 'Sound efek: nyala (klik buat mute)' : 'Sound efek: mute (klik buat nyalain)'} onClick={toggleSound}>{sound ? '🔊' : '🔇'}</button>
                <span ref={settingsRef} style={{ position: 'relative', display: 'inline-block' }}>
                  <button className="icon-btn" type="button" title="Pengaturan tampilan" onClick={() => setSettingsOpen((o) => !o)}>⚙</button>
                  <div className={'settings-popover' + (settingsOpen ? ' show' : '')}>
                    <div className="field">
                      <label htmlFor="odFont">Ukuran Font</label>
                      <select id="odFont" value={fontSize} onChange={(e) => { setFontSize(e.target.value); try { localStorage.setItem('odysseyFontSize', e.target.value); } catch { /* abaikan */ } }}>
                        <option value="small">Kecil</option><option value="normal">Sedang</option><option value="large">Besar</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="odWidth">Lebar Chat</label>
                      <select id="odWidth" value={chatWidth} onChange={(e) => { setChatWidth(e.target.value); try { localStorage.setItem('odysseyChatWidth', e.target.value); } catch { /* abaikan */ } }}>
                        <option value="narrow">Sempit</option><option value="normal">Normal</option><option value="wide">Lebar</option>
                      </select>
                    </div>
                  </div>
                </span>
              </div>
              <button className="new-chat-btn" type="button" title="Mulai percakapan baru" onClick={startNewChat}>🗘 New Chat</button>
            </div>

            <div id="chatLog" ref={logRef}>
              {messages.map((m) => {
                if (m.kind === 'invAction') return <InventoryActionCard key={m.id} action={m.action} avatar={odysseyLogo} />;
                if (m.kind === 'restAction') return <RestActionCard key={m.id} action={m.action} avatar={odysseyLogo} />;
                return <Message key={m.id} m={m} userLabel={userLabel} onImage={setLightbox} onTick={scrollDown} />;
              })}
              {typing && (
                <div className="msg agent">
                  <div className="msg-row">
                    <div className="avatar avatar-agent"><img src={odysseyLogo} alt="Odyssey" /></div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div className="who">Odyssey</div>
                      <div className="typing-dots"><span /><span /><span /></div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="chat-input-row">
              <div className="model-select-row">
                <select className="model-select" title="Pilih model AI" value={model} onChange={(e) => setModel(e.target.value)}>
                  <option value="">Auto</option>
                  {MODEL_OPTIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
              </div>
              <div className={'img-preview-row' + (pendingImage ? ' show' : '')}>
                <div className="thumb-wrap">
                  <img src={pendingImage || ''} alt="preview" />
                  <button className="remove-img" type="button" title="Hapus gambar" onClick={() => setPendingImage(null)}>✕</button>
                </div>
                <span className="hint">Gambar siap dikirim — tambahin pertanyaan (opsional) lalu Kirim</span>
              </div>
              <div className={'cmd-palette' + (palette.matches.length ? ' show' : '')}>
                {palette.matches.length > 0 && <div className="cmd-palette-hint">Command — ↑↓ pilih, Enter jalanin</div>}
                {palette.matches.map((c, i) => (
                  <div key={c.cmd} className={'cmd-palette-item' + (i === palette.index ? ' active' : '')} onMouseDown={(e) => { e.preventDefault(); runCommand(c); }}>
                    <span className="cmd-icon">{c.icon}</span>
                    <div className="cmd-text"><span className="cmd-name">{c.cmd}</span><span className="cmd-desc">{c.label} — {c.desc}</span></div>
                  </div>
                ))}
              </div>
              <div className="chat-input-inner">
                <input ref={inputRef} type="text" value={input} placeholder={'⌘K · Ask Odyssey anything... ketik "/" buat command (misal /late, /vendor) — bisa paste gambar Ctrl+V'}
                  onChange={(e) => { setInput(e.target.value); setPalette({ matches: matchCommands(e.target.value), index: 0 }); }} onKeyDown={onKeyDown} onPaste={onPaste} />
                <button type="button" onClick={send}>Kirim</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className={'lightbox-overlay' + (lightbox ? ' show' : '')} onClick={(e) => { if (e.target === e.currentTarget) setLightbox(null); }}>
        <button className="lightbox-close" type="button" onClick={() => setLightbox(null)}>✕</button>
        <img src={lightbox || ''} alt="preview gambar" />
      </div>
    </div>
  );
}
