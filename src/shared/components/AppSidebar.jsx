import { Fragment, useId, useMemo } from 'react';
import { LANGS, makeT, useI18n } from '../i18n/I18nProvider.jsx';
import { SIDEBAR_TEXT } from '../i18n/sidebarText.js';

// Daftar modul & grup sidebar (satu tempat, dipindah dari assets/js/app-sidebar.js).
// Kunci = key tab di ShellPage.
export const MODULES = {
  'rest-time':          { icon: '⏳', group: 'Productivity',       linkKey: 'link.restTime',   subtitleKey: 'link.restTime' },
  'performance-bagger': { icon: '🏆', group: 'Productivity',       linkKey: 'link.perfBagger', subtitleKey: 'link.perfBagger' },
  'inbound':            { icon: '🚚', group: 'Inbound',            linkKey: 'link.inbound',    subtitleKey: 'group.inbound' },
  'outbound':           { icon: '📦', group: 'OutboundMonitoring', linkKey: 'link.outbound',   subtitleKey: 'group.outbound', bridgeSubmenu: 'aging' },
  'inventory-control':  { icon: '🗃️', group: 'SOC',                linkKey: 'link.inventory',  subtitleKey: 'group.inventory' },
};

export const GROUPS = [
  { id: 'Productivity',       labelKey: 'group.productivity', modules: ['rest-time', 'performance-bagger'] },
  { id: 'Inbound',            labelKey: 'group.inbound',      modules: ['inbound'] },
  { id: 'OutboundMonitoring', labelKey: 'group.outbound',     modules: ['outbound'] },
  { id: 'SOC',                labelKey: 'group.inventory',    modules: ['inventory-control'] },
];

const LANG_OPTIONS = [
  ['id', '🇮🇩 Bahasa Indonesia'], ['en', '🇬🇧 English'], ['ja', '🇯🇵 日本語'], ['zh', '🇨🇳 中文'],
];

/**
 * Props:
 *  module       key modul yang sedang aktif
 *  open         sidebar terbuka (mobile/overlay)
 *  openGroups   Set id grup yang terbuka (default semua tertutup)
 *  submenu      (opsional) [{ tab, icon, onClick, labelKey | text + t(i18n), id, active }]
 *               menggantikan link modul sendiri di grupnya (Outbound, Inventory Control)
 *  t            terjemah kamus modul (untuk label submenu)
 */
export default function AppSidebar({
  module, open, onClose, openGroups, onToggleGroup, onNavigate, onFeedback, onLogout, submenu, t: moduleT,
}) {
  const { lang, setLang } = useI18n();
  const langId = useId(); // beberapa modul ter-mount bersamaan: id harus unik
  const st = useMemo(() => makeT(SIDEBAR_TEXT, lang), [lang]);
  const me = MODULES[module];

  function submenuItem(it) {
    const label = it.labelKey ? st(it.labelKey) : (moduleT && it.i18n ? moduleT(it.i18n) : it.text);
    return (
      <button key={it.tab} type="button" id={it.id} data-tab={it.tab}
        className={'app-sidebar-link' + (it.active ? ' active' : '')} onClick={it.onClick}>
        {it.icon} <span>{label}</span>
      </button>
    );
  }

  function link(id) {
    const m = MODULES[id];
    const isCurrent = id === module;
    return (
      <a key={id} href="#" className={'app-sidebar-link' + (isCurrent ? ' active' : '')}
        onClick={(e) => { e.preventDefault(); onNavigate(id, m.bridgeSubmenu); }}>
        {m.icon} <span>{st(m.linkKey)}</span>
      </a>
    );
  }

  return (
    <nav className={'app-sidebar' + (open ? ' open' : '')}>
      <div>
        <div className="app-sidebar-header">
          <div className="app-sidebar-header-inner">
            <div className="app-sidebar-icon-box">{me.icon}</div>
            <div className="app-sidebar-title-group">
              <span className="app-sidebar-title">Palangka Raya DC</span>
              <span className="app-sidebar-subtitle">{st(me.subtitleKey)}</span>
            </div>
          </div>
          <button type="button" onClick={onClose}>✕</button>
        </div>
        <div className="app-sidebar-body">
          {GROUPS.map((g) => {
            const collapsed = !openGroups.has(g.id);
            return (
              <Fragment key={g.id}>
                <div className={'app-sidebar-group-label collapsible' + (collapsed ? ' collapsed' : '')}
                  data-group={g.id} onClick={() => onToggleGroup(g.id)}>
                  <span>{st(g.labelKey)}</span><span className="chevron">▾</span>
                </div>
                <div className={'app-sidebar-group' + (collapsed ? ' collapsed' : '')} data-group-body={g.id}>
                  {g.modules.map((id) => (id === module && submenu && submenu.length ? submenu.map(submenuItem) : link(id)))}
                </div>
              </Fragment>
            );
          })}
        </div>
      </div>
      <div className="app-sidebar-footer">
        <div className="app-sidebar-lang">
          <label htmlFor={langId}>🌐 <span>{st('lang.label')}</span></label>
          <select id={langId} className="app-lang-select" value={lang} onChange={(e) => setLang(e.target.value)}>
            {LANG_OPTIONS.filter(([v]) => LANGS.includes(v)).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </div>
        <button type="button" className="app-sidebar-feedback-btn" onClick={onFeedback}>💬 <span>{st('feedback.title')}</span></button>
        <button type="button" onClick={onLogout}>🚪 <span>{st('logout.btn')}</span></button>
      </div>
    </nav>
  );
}
