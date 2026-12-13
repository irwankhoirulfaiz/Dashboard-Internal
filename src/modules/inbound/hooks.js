import { useCallback, useEffect, useRef, useState } from 'react';
import Papa from 'papaparse';
import { C, SUM_AUTO_REFRESH_MS, fetchSheetCsv } from './sheet.js';

// Ambil data sheet saat mount, lalu auto-refresh tiap 5 menit (sama seperti versi lama).
export function useInboundData() {
  const [state, setState] = useState({ headers: [], rows: [], error: '', last: '-', loading: false });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const txt = await fetchSheetCsv();
      const p = Papa.parse(txt, { skipEmptyLines: true });
      const headers = p.data[0].map((h) => String(h).replace(/\s+/g, ' ').trim());
      const rows = p.data.slice(1).filter((r) => r[C.lt] && String(r[C.lt]).trim());
      setState({ headers, rows, error: '', last: new Date().toLocaleTimeString('id-ID'), loading: false });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: '⛔ Gagal ambil data dari Google Sheet: ' + e.message }));
    }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, SUM_AUTO_REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  return { ...state, reload: load };
}

// Lebar elemen (dengan debounce 200ms) buat menggambar SVG line chart. 0 kalau elemen tersembunyi.
export function useElementWidth(ref) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let timer;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(() => setW(el.clientWidth), 200); });
    ro.observe(el);
    return () => { ro.disconnect(); clearTimeout(timer); };
  }, [ref]);
  return w;
}

// ===== Freeze kolom "Date Input" s.d "Nopol" (8 kolom pertama) di tabel Data Lengkap =====
// Dipindah dari sumFreezeCols() lama: posisi `left` tiap kolom dihitung dari lebar header sebenarnya,
// dipasang lewat satu <style>, jadi baris yang dirender ulang otomatis ikut ter-freeze.
const SUM_FREEZE_N = C.nopol + 1;

function freezeCols(head, body) {
  if (!head || !body) return;
  const ths = head.children, n = Math.min(SUM_FREEZE_N, ths.length); if (!n) return;
  const opaque = (el, fb) => { const c = el ? getComputedStyle(el).backgroundColor : ''; return (!c || c === 'transparent' || /,\s*0\)$/.test(c)) ? fb : c; };
  const r1 = body.children[0], r2 = body.children[1];
  const hb = opaque(ths[n] || ths[ths.length - 1], '#64748b'), odd = opaque(r1 && r1.children[n], '#fff'), even = opaque(r2 && r2.children[n], '#f8fafc');
  // border-collapse:separate supaya latar kolom beku menutup penuh (tidak ada celah 1px)
  const tbl = body.parentElement, ref = r1 && r1.children[n] ? getComputedStyle(r1.children[n]) : null;
  let dbl = '';
  if (tbl && tbl.tagName === 'TABLE') {
    tbl.style.borderCollapse = 'separate'; tbl.style.borderSpacing = '0';
    if (ref) {
      if (parseFloat(ref.borderTopWidth) > 0 && parseFloat(ref.borderBottomWidth) > 0) dbl += '#sumDetailBody td,#sumDetailHead th{border-top-width:0}';
      if (parseFloat(ref.borderLeftWidth) > 0 && parseFloat(ref.borderRightWidth) > 0) dbl += '#sumDetailBody td,#sumDetailHead th{border-left-width:0}';
    }
  }
  const nth = ':nth-child(-n+' + n + ')', cell = '#sumDetailBody td' + nth + ':not([colspan])';
  const edge = 'box-shadow:3px 0 4px -2px rgba(15,23,42,.3)', last = ':nth-child(' + n + ')';
  let css = dbl + '#sumDetailHead th' + nth + ',' + cell + '{position:sticky;z-index:2}' +
    '#sumDetailHead th' + nth + '{z-index:6;background:' + hb + '}' +
    '#sumDetailHead th' + last + ',#sumDetailBody td' + last + ':not([colspan]){' + edge + '}' +
    '#sumDetailBody tr td' + nth + ':not([colspan]){background:' + odd + '}' +
    '#sumDetailBody tr:nth-child(even) td' + nth + ':not([colspan]){background:' + even + '}';
  let x = 0;
  for (let i = 0; i < n; i++) {
    css += '#sumDetailHead th:nth-child(' + (i + 1) + '),#sumDetailBody td:nth-child(' + (i + 1) + '):not([colspan]){left:' + x + 'px}';
    x += ths[i].getBoundingClientRect().width;
  }
  let st = document.getElementById('sumFreezeStyle');
  if (!st) { st = document.createElement('style'); st.id = 'sumFreezeStyle'; document.head.appendChild(st); }
  st.textContent = css;
}

export function useFreezeCols(headRef, bodyRef, scrollRef, dep) {
  const timer = useRef(null);
  const run = useCallback(() => freezeCols(headRef.current, bodyRef.current), [headRef, bodyRef]);

  // Setiap data tabel berubah
  useEffect(() => {
    const id = requestAnimationFrame(run);
    return () => cancelAnimationFrame(id);
  }, [dep, run]);

  // Resize jendela, font selesai dimuat, atau tab modul baru terlihat (lebar kolom berubah dari 0)
  useEffect(() => {
    const later = () => { clearTimeout(timer.current); timer.current = setTimeout(run, 200); };
    window.addEventListener('resize', later);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(run);
    const ro = scrollRef.current ? new ResizeObserver(later) : null;
    if (ro) ro.observe(scrollRef.current);
    return () => {
      window.removeEventListener('resize', later);
      if (ro) ro.disconnect();
      clearTimeout(timer.current);
      const st = document.getElementById('sumFreezeStyle');
      if (st) st.remove();
    };
  }, [run, scrollRef]);
}
