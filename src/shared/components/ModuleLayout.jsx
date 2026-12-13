import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useT } from '../i18n/I18nProvider.jsx';
import { useShell } from '../context/ShellContext.jsx';
import AppSidebar from './AppSidebar.jsx';
import FeedbackBoard from './FeedbackBoard.jsx';
import '../../styles/shared-module.css';

// Dipakai komponen di dalam modul yang punya tombol menu sendiri (mis. header Performance Bagger)
const ModuleUiContext = createContext({ toggleSidebar() {}, closeSidebar() {} });
export const useModuleUi = () => useContext(ModuleUiContext);

/**
 * Pembungkus semua modul React: konten (bisa di-scroll) + hamburger, sidebar utama,
 * dan papan saran. Menggantikan blok markup sidebar/feedback yang dulu disalin ke tiap HTML.
 *
 *  moduleKey  key tab (lihat MODULES di AppSidebar.jsx)
 *  dict       kamus modul { kunci: { id, en, ja, zh } }
 *  className  kelas scope CSS modul, mis. "mod-inbound" (lihat postcss.config.js)
 *  submenu    (opsional) sub menu khusus modul, lihat AppSidebar
 *  frameClassName  kelas tambahan di .mod-frame (untuk menyesuaikan elemen bersama seperti hamburger)
 *  scrollAttrs  atribut tambahan untuk elemen konten (mis. data-theme)
 *  hideHamburger  true kalau modul punya tombol menu sendiri (pakai useModuleUi().toggleSidebar)
 *  feedback   (opsional) { taggable, focusOnOpen } untuk papan saran
 */
export default function ModuleLayout({ moduleKey, dict, className = '', frameClassName = '', scrollAttrs, submenu, hideHamburger = false, feedback, children }) {
  const { activeTab, showTab, logout, allowedTabs, odysseyAllowed, odysseyOpen, toggleOdyssey } = useShell();
  const t = useT(dict);
  const active = activeTab === moduleKey;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState(() => new Set());
  const [fbOpen, setFbOpen] = useState(false);

  // Tiap tab ini jadi aktif: tutup semua grup sidebar (perilaku lama "collapseSidebarGroups").
  // Saat ditinggalkan: tutup sidebar & papan saran.
  useEffect(() => {
    if (active) setOpenGroups(new Set());
    else { setSidebarOpen(false); setFbOpen(false); }
  }, [active]);

  useEffect(() => {
    if (!active) return undefined;
    function onKey(e) {
      if (e.key !== 'Escape' && e.key !== 'Esc') return;
      setSidebarOpen(false);
      setFbOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  const ui = useMemo(() => ({ toggleSidebar: () => setSidebarOpen((o) => !o), closeSidebar: () => setSidebarOpen(false) }), []);

  function toggleGroup(id) {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  return (
    <div className={'mod-frame' + (frameClassName ? ' ' + frameClassName : '')}>
      <ModuleUiContext.Provider value={ui}><div className={'mod-scroll ' + className} {...scrollAttrs}>{children}</div></ModuleUiContext.Provider>

      {!hideHamburger && <button type="button" className="hamburger-btn" title={t('sidebar.openMenu')} onClick={() => setSidebarOpen((o) => !o)}>☰</button>}
      <div className={'sidebar-backdrop' + (sidebarOpen ? ' open' : '')} onClick={() => setSidebarOpen(false)} />
      <AppSidebar
        module={moduleKey}
        open={sidebarOpen}
        openGroups={openGroups}
        allowedTabs={allowedTabs}
        odyssey={odysseyAllowed ? { open: odysseyOpen, onToggle: () => { setSidebarOpen(false); toggleOdyssey(); } } : null}
        submenu={submenu && submenu.map((it) => ({ ...it, onClick: () => { setSidebarOpen(false); it.onClick(); } }))}
        t={t}
        onClose={() => setSidebarOpen(false)}
        onToggleGroup={toggleGroup}
        onNavigate={(tab, sub) => { setSidebarOpen(false); showTab(tab, sub); }}
        onFeedback={() => setFbOpen(true)}
        onLogout={logout}
      />
      <FeedbackBoard open={fbOpen} onClose={() => setFbOpen(false)} t={t} {...feedback} />
    </div>
  );
}
