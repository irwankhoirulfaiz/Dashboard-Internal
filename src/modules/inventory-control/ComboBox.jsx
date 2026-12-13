import { useEffect, useRef, useState } from 'react';

// Dropdown yang bisa dicari (ketik untuk filter, klik/Enter untuk pilih; ↑/↓ untuk pindah). Pengganti enhanceAssetCombo().
// options: [{ value, label }]; value: nilai terpilih ('' = belum).
export default function ComboBox({ options, value, onChange, placeholder, noResult }) {
  const labelOf = (v) => { const o = options.find((x) => x.value === v); return o && o.value ? o.label : ''; };
  const label = labelOf(value);
  const [text, setText] = useState(label);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listRef = useRef(null);

  useEffect(() => { setText(label); }, [label]);

  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  const items = options.filter((o) => o.value && tokens.every((tk) => o.label.toLowerCase().indexOf(tk) !== -1));

  useEffect(() => {
    if (active < 0 || !listRef.current) return;
    const el = listRef.current.children[active];
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function choose(v) {
    onChange(v);
    setText(labelOf(v));
    setOpen(false);
  }
  const move = (i) => { if (!items.length) { setActive(-1); return; } setActive((i + items.length) % items.length); };

  return (
    <div className={'asset-combo' + (open ? ' open' : '')}>
      <input type="text" autoComplete="off" placeholder={placeholder} value={text}
        onFocus={(e) => { e.target.select(); setQ(''); setOpen(true); setActive(-1); }}
        onClick={() => { setQ(''); setOpen(true); }}
        onChange={(e) => { setText(e.target.value); setQ(e.target.value); setOpen(true); setActive(0); }}
        onBlur={() => { setOpen(false); setText(label); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); move(active + 1); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); move(active - 1); }
          else if (e.key === 'Enter') {
            e.preventDefault(); e.stopPropagation();
            const it = items[active >= 0 ? active : 0];
            if (it) choose(it.value);
          } else if (e.key === 'Escape') { e.target.blur(); }
        }} />
      <div className="asset-combo-list" ref={listRef}
        // mousedown (bukan click) + preventDefault biar input tidak keburu blur sebelum item kepilih
        onMouseDown={(e) => { e.preventDefault(); const el = e.target.closest('.asset-combo-item'); if (el) choose(el.getAttribute('data-value')); }}>
        {items.length ? items.map((o, i) => (
          <div key={o.value} data-value={o.value}
            className={'asset-combo-item' + (/\(stock:\s*(0|-\d+)\b/i.test(o.label) ? ' empty-stock' : '') + (i === active ? ' active' : '')}>{o.label}</div>
        )) : <div className="asset-combo-none">{noResult}</div>}
      </div>
    </div>
  );
}
