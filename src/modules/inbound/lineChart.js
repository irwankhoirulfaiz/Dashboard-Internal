// SVG line chart murni (tanpa library), dipindah apa adanya dari inbound-summary.js.
// Isi SVG hanya angka & label jam hasil hitungan sendiri (bukan input user).
export function lnNum(v, d) { return Number(v).toLocaleString('id-ID', { maximumFractionDigits: d == null ? 0 : d }); }
export function lnNice(v) { // v = batas atas mentah; hasil = batas atas dgn 4 interval bersih
  const raw = v / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p, steps = [1, 2, 2.5, 3, 4, 5, 6, 8, 10];
  for (let i = 0; i < steps.length; i++) if (f <= steps[i] + 1e-9) return steps[i] * p * 4;
  return 10 * p * 4;
}

// labels[i] = teks sumbu X, vals[i] = nilai, o = { color, W, avg, d (desimal label), tip: function(i) }
export function lnSvg(labels, vals, o) {
  const W = o.W, H = 230, L = 50, R = 58, T = 24, B = 30, pw = W - L - R, ph = H - T - B, n = vals.length;
  const maxV = Math.max.apply(null, vals.concat([o.avg || 0, 0.0001])), top = lnNice(maxV * 1.06);
  const X = function (i) { return n === 1 ? L + pw / 2 : L + i * pw / (n - 1); }, Y = function (v) { return T + ph - v / top * ph; };
  const gap = n > 1 ? pw / (n - 1) : pw, every = Math.max(1, Math.ceil(30 / gap)), lblEvery = Math.max(1, Math.ceil(26 / gap));
  const tickFmt = function (v) { return v >= 1000 ? lnNum(v / 1000, v >= 10000 ? 0 : 1) + 'k' : lnNum(v, v % 1 ? 1 : 0); };
  const muted = 'style="fill:var(--text-muted,#64748b)"', grid = 'stroke="var(--border-color,#e2e8f0)"';
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" font-family="inherit">';
  for (let g = 0; g <= 4; g++) {
    const v = top * g / 4, y = Y(v);
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" ' + grid + ' stroke-width="1"' + (g ? ' stroke-dasharray="3 3"' : '') + '/>' +
      '<text x="' + (L - 8) + '" y="' + (y + 3.5) + '" text-anchor="end" font-size="10" ' + muted + '>' + tickFmt(v) + '</text>';
  }
  labels.forEach(function (lb, i) { if (i % lblEvery === 0) s += '<text x="' + X(i) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="10" ' + muted + '>' + lb + '</text>'; });
  if (o.avg != null) {
    const y = Y(o.avg);
    s += '<line x1="' + L + '" x2="' + (W - R + 6) + '" y1="' + y + '" y2="' + y + '" stroke="#f59e0b" stroke-width="1.2" stroke-dasharray="5 4"/>' +
      '<text x="' + (W - R + 10) + '" y="' + (y - 1) + '" font-size="9" fill="#d97706">rata-rata</text>' +
      '<text x="' + (W - R + 10) + '" y="' + (y + 10) + '" font-size="10" font-weight="700" fill="#d97706">' + (o.avgTxt || lnNum(o.avg, o.d)) + '</text>';
  }
  const pts = vals.map(function (v, i) { return X(i) + ',' + Y(v); });
  if (n > 1) {
    s += '<path d="M' + X(0) + ',' + Y(0) + ' L' + pts.join(' L') + ' L' + X(n - 1) + ',' + Y(0) + ' Z" fill="' + o.color + '" fill-opacity="0.09"/>' +
      '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + o.color + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>';
  }
  const peak = vals.indexOf(Math.max.apply(null, vals));
  vals.forEach(function (v, i) {
    const x = X(i), y = Y(v), big = i === peak;
    s += '<circle cx="' + x + '" cy="' + y + '" r="' + (big ? 4 : 2.8) + '" fill="' + (big ? o.color : '#fff') + '" stroke="' + o.color + '" stroke-width="1.8"/>';
    if (i % every === 0 || big) s += '<text x="' + x + '" y="' + (y - 8) + '" text-anchor="middle" font-size="10" font-weight="' + (big ? 800 : 600) + '" ' + muted + '>' + (o.fmt ? o.fmt(v) : lnNum(v, o.d)) + '</text>';
    s += '<circle cx="' + x + '" cy="' + y + '" r="9" fill="transparent"><title>' + o.tip(i) + '</title></circle>';
  });
  return s + '</svg>';
}

