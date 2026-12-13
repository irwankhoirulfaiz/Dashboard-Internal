import { useCallback, useEffect, useRef, useState } from 'react';

// Modal konfirmasi in-app (pengganti confirm() bawaan). Pemakaian: const [confirm, dialog, isOpen] = useConfirm();
// lalu `if (await confirm('Yakin?', 'Ya, Hapus')) ...` dan render {dialog} di dalam wrapper modul.
export function useConfirm(t) {
  const [state, setState] = useState(null);
  const stateRef = useRef(null);
  stateRef.current = state;

  const confirm = useCallback((message, okLabel) => new Promise((resolve) => { setState({ message, okLabel, resolve }); }), []);
  const settle = useCallback((val) => { const s = stateRef.current; setState(null); if (s) s.resolve(val); }, []);

  // Esc = batal, Enter = lanjut (ditangkap di fase capture supaya tidak ikut memicu modal di bawahnya)
  useEffect(() => {
    if (!state) return undefined;
    function onKey(e) {
      if (e.key === 'Escape' || e.key === 'Esc') { e.stopPropagation(); settle(false); }
      else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); e.stopPropagation(); settle(true); }
    }
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [state, settle]);

  const dialog = (
    <div className={'confirm-backdrop' + (state ? ' open' : '')} id="confirmModalBackdrop">
      <div className="confirm-box">
        <p className="confirm-msg" id="confirmModalMsg">{state ? state.message : ''}</p>
        <div className="confirm-actions">
          <button type="button" className="confirm-btn confirm-btn-cancel" id="confirmModalCancelBtn" onClick={() => settle(false)}>{t('inv.action.cancel')}</button>
          <button type="button" className="confirm-btn confirm-btn-ok" id="confirmModalOkBtn" onClick={() => settle(true)}>{(state && state.okLabel) || t('inv.confirm.yesContinue')}</button>
        </div>
      </div>
    </div>
  );
  return [confirm, dialog, !!state];
}
