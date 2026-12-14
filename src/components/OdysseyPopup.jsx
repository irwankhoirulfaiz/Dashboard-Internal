import { useEffect, useRef, useState } from 'react';

function pointerXY(e) {
  const p = (e.touches && e.touches[0]) || e;
  return { x: p.clientX, y: p.clientY };
}

export default function OdysseyPopup({ mode, children, onClose, onExpand, onRefresh }) {
  const popupRef = useRef(null);
  const startRef = useRef(null);
  const [resizing, setResizing] = useState(false);

  function onDown(e) {
    const rect = popupRef.current.getBoundingClientRect();
    const p = pointerXY(e.nativeEvent);
    startRef.current = { x: p.x, y: p.y, w: rect.width, h: rect.height };
    if (e.type === 'mousedown') e.preventDefault();
    setResizing(true);
  }

  useEffect(() => {
    if (!resizing) return undefined;
    const move = (e) => {
      if (e.cancelable) e.preventDefault();
      const p = pointerXY(e);
      const s = startRef.current;
      popupRef.current.style.width = s.w - (p.x - s.x) + 'px';
      popupRef.current.style.height = s.h + (p.y - s.y) + 'px';
    };
    const up = () => setResizing(false);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', up);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', up);
    };
  }, [resizing]);

  const cls = 'odyssey-popup' + (mode !== 'hidden' ? ' show' : '') + (mode === 'tab' ? ' tab-mode' : '') + (resizing ? ' resizing' : '');

  return (
    <div ref={popupRef} className={cls}>
      <div className="odyssey-popup-head">
        <span className="odyssey-popup-title">The <span className="odyssey-accent">Odyssey</span></span>
        <div className="odyssey-popup-head-actions">
          <button type="button" className="odyssey-refresh-btn" title="Refresh data trip Inbound" onClick={onRefresh}>Refresh Data</button>
          <button type="button" title="Buka tampilan penuh" onClick={onExpand}>⛶</button>
          <button type="button" title="Tutup" onClick={onClose}>✕</button>
        </div>
      </div>
      <div className="odyssey-popup-body">
        {children}
      </div>
      <div className="odyssey-resize-handle" title="Tarik untuk resize" onMouseDown={onDown} onTouchStart={onDown} />
    </div>
  );
}
