import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import '../../styles/toast.css';

const ToastContext = createContext(null);
const ICONS = { ok: '✅', err: '⛔', info: 'ℹ️' };

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const idRef = useRef(0);

  const remove = useCallback((id) => setItems((list) => list.filter((x) => x.id !== id)), []);

  // Sama seperti showToast() lama: type 'ok' | 'err' | 'info'; error tampil lebih lama
  const showToast = useCallback((message, type = 'info', durationMs) => {
    const id = ++idRef.current;
    setItems((list) => [...list, { id, message, type }]);
    setTimeout(() => remove(id), durationMs || (type === 'err' ? 7000 : 4500));
  }, [remove]);

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack">
        {items.map((it) => (
          <div key={it.id} className={'toast-item ' + it.type}>
            <span className="toast-icon">{ICONS[it.type] || ICONS.info}</span>
            <span className="toast-msg">{it.message}</span>
            <button type="button" className="toast-close" onClick={() => remove(it.id)}>✕</button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast harus dipakai di dalam <ToastProvider>');
  return ctx.showToast;
}
