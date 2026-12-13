import { Suspense, lazy, useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider.jsx';
import { MODULE_TABS, WELCOME_SHOWN_KEY } from '../lib/modules.js';
import { ShellContext } from '../shared/context/ShellContext.jsx';
import WelcomeScreen from '../components/WelcomeScreen.jsx';
import OdysseyPopup from '../components/OdysseyPopup.jsx';
import '../styles/shell.css';

const OdysseyApp = lazy(() => import('../modules/odyssey/OdysseyApp.jsx'));

export default function ShellPage() {
  const { allowedTabs, displayName, logout } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const visibleTabs = MODULE_TABS.filter((t) => allowedTabs.includes(t.key));
  const odysseyAllowed = allowedTabs.includes('odyssey');

  // Welcome tampil sekali per sesi tab. Modul baru di-mount SETELAH welcome selesai
  // (sama seperti event "authReady" di versi lama).
  const [welcomeDone, setWelcomeDone] = useState(() => !!sessionStorage.getItem(WELCOME_SHOWN_KEY));

  // Tab awal: ?tab=... kalau diizinkan, kalau tidak tab pertama yang diizinkan
  const [activeTab, setActiveTab] = useState(() => {
    const wanted = params.get('tab');
    return wanted && allowedTabs.includes(wanted) ? wanted : allowedTabs[0];
  });
  // Tab modul terakhir yang dibuka: tujuan balik waktu Odyssey mode "tampilan penuh" ditutup (tidak ada topnav lagi)
  const lastModuleRef = useRef(activeTab && activeTab !== 'odyssey' ? activeTab : (visibleTabs[0] && visibleTabs[0].key));
  const [popupOpen, setPopupOpen] = useState(false);
  const [submenuReq, setSubmenuReq] = useState(null); // permintaan buka sub menu tertentu di modul
  const [odysseyRefresh, setOdysseyRefresh] = useState(0); // naik tiap tombol "Refresh Data" Odyssey ditekan

  const showTab = useCallback((tab, submenu) => {
    if (!allowedTabs.includes(tab)) return;
    if (tab !== 'odyssey' && !MODULE_TABS.some((t) => t.key === tab)) return;

    if (tab !== 'odyssey') lastModuleRef.current = tab;
    setActiveTab(tab);
    setPopupOpen(false); // pindah tab selalu menutup popup Odyssey (perilaku lama)

    if (submenu) setSubmenuReq({ tab, submenu, n: Date.now() });
  }, [allowedTabs]);

  async function onLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  const toggleOdyssey = useCallback(() => setPopupOpen((o) => !o), []);
  const shellCtx = useMemo(
    () => ({ activeTab, showTab, logout: onLogout, submenuReq, allowedTabs, odysseyAllowed, odysseyOpen: popupOpen, toggleOdyssey }),
    [activeTab, showTab, submenuReq, allowedTabs, odysseyAllowed, popupOpen, toggleOdyssey], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const odysseyMode = activeTab === 'odyssey' ? 'tab' : popupOpen ? 'popup' : 'hidden';

  return (
    <ShellContext.Provider value={shellCtx}>
      <div className="shell">
        <div className="frames">
          {visibleTabs.map((t) => (
            // Modul tetap ter-mount (state & auto-refresh jalan di background) dan cuma disembunyikan
            <div key={t.key} className={'mod-host' + (activeTab === t.key ? ' active' : '')}>
              {welcomeDone && <Suspense fallback={null}><t.component /></Suspense>}
            </div>
          ))}
        </div>
      </div>

      {odysseyAllowed && (
        <OdysseyPopup
          mode={odysseyMode}
          onClose={() => (odysseyMode === 'tab' ? showTab(lastModuleRef.current) : setPopupOpen(false))}
          onExpand={() => showTab('odyssey')}
          onRefresh={() => setOdysseyRefresh((n) => n + 1)}
        >
          {/* Tetap ter-mount (tidak pernah dipindah): riwayat chat & data tidak reload waktu ganti popup <-> tab */}
          {welcomeDone && <Suspense fallback={null}><OdysseyApp visible={odysseyMode !== 'hidden'} refreshSignal={odysseyRefresh} /></Suspense>}
        </OdysseyPopup>
      )}

      {!welcomeDone && <WelcomeScreen name={displayName} onDone={() => setWelcomeDone(true)} />}
    </ShellContext.Provider>
  );
}
