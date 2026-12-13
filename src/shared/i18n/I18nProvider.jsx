import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

// Bahasa disimpan di localStorage 'pkydcAppLang' dan DIPAKAI BERSAMA semua modul
// (termasuk modul lama di iframe: mereka mendengarkan event 'storage' yang sama).
export const LANGS = ['id', 'en', 'ja', 'zh'];
const STORAGE_KEY = 'pkydcAppLang';
const LEGACY_KEYS = ['pr_dc_app_language'];

function readStored() {
  for (const k of [STORAGE_KEY, ...LEGACY_KEYS]) {
    let v = null;
    try { v = window.localStorage.getItem(k); } catch { /* storage diblokir */ }
    if (v && LANGS.includes(v)) return v;
  }
  return 'id';
}

// Kamus modul berformat { kunci: { id, en, ja, zh } }. Kunci yang tidak ada -> balikin kuncinya.
export function makeT(dict, lang) {
  return (key, params) => {
    const e = dict[key];
    let v;
    if (e) v = e[lang] != null ? e[lang] : e.id;
    let str = v != null ? String(v) : key;
    if (params) Object.keys(params).forEach((p) => { str = str.split('{' + p + '}').join(params[p]); });
    return str;
  };
}

const I18nContext = createContext(null);

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(readStored);

  const setLang = useCallback((l) => {
    const next = LANGS.includes(l) ? l : 'id';
    setLangState(next);
    try { window.localStorage.setItem(STORAGE_KEY, next); } catch { /* abaikan */ }
  }, []);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  useEffect(() => {
    function onStorage(e) {
      if (e.key !== STORAGE_KEY || !e.newValue || !LANGS.includes(e.newValue)) return;
      setLangState(e.newValue);
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n harus dipakai di dalam <I18nProvider>');
  return ctx;
}

export function useT(dict) {
  const { lang } = useI18n();
  return useMemo(() => makeT(dict, lang), [dict, lang]);
}
