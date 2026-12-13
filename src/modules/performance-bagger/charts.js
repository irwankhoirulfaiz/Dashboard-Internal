// Chart.js untuk modal detail operator (dulu chart-helpers.js + bagian chart di agency-and-detail.js / reset-and-raw-import.js).
import { BarController, BarElement, CategoryScale, Chart, LinearScale, Tooltip } from 'chart.js';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

// Plugin kecil: nampilin angka di atas tiap bar (cuma dataset bertipe bar, nilai > 0)
const barValueLabelsPlugin = {
  id: 'barValueLabels',
  afterDatasetsDraw(chart) {
    const opt = (chart.options.plugins && chart.options.plugins.barValueLabels) || {};
    const ctx = chart.ctx;
    ctx.save();
    ctx.fillStyle = opt.dark ? '#e2e8f0' : '#334155';
    ctx.font = '700 ' + (opt.fontSize || 9) + 'px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    chart.data.datasets.forEach(function (ds, i) {
      if (ds.type && ds.type !== 'bar') return;
      const meta = chart.getDatasetMeta(i);
      if (meta.hidden) return;
      meta.data.forEach(function (bar, idx) {
        const v = ds.data[idx];
        if (v === null || v === undefined || !(v > 0)) return;
        ctx.fillText(Number(v).toLocaleString('id-ID'), bar.x, bar.y - 3);
      });
    });
    ctx.restore();
  },
};

// Garis putus-putus target
const targetLinePlugin = {
  id: 'pbdTargetLine',
  afterDatasetsDraw(chart) {
    const o = chart.options.plugins && chart.options.plugins.pbdTargetLine;
    if (!o || !o.value) return;
    const a = chart.chartArea, y = chart.scales.y, ctx = chart.ctx;
    const py = y.getPixelForValue(o.value);
    if (py < a.top || py > a.bottom) return;
    ctx.save();
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = '#f59e0b';
    ctx.font = '700 10.5px Inter, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillText(o.label, a.right - 4, py - 4);
    ctx.restore();
  },
};

function theme(dark) {
  return { grid: dark ? 'rgba(148,163,184,.14)' : '#e2e8f0', tick: dark ? '#94a3b8' : '#64748b', tip: dark ? '#050b16' : '#0f172a' };
}
function tip(th, extra) {
  return Object.assign({ backgroundColor: th.tip, titleColor: '#fff', bodyColor: '#e2e8f0', padding: 10, cornerRadius: 8, displayColors: false }, extra);
}
const fmt = (n) => Number(n).toLocaleString('id-ID');

// Grafik batang harian. onBarClick(index) dipanggil saat sebuah batang diklik (pindah ke chart per jam tanggal itu).
export function createDailyChart(canvas, { values, shortLabels, fullLabels, threshold, dark, t, onBarClick }) {
  const th = theme(dark);
  return new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: { labels: shortLabels, datasets: [{ label: 'Packed Harian', data: values, borderRadius: 6, maxBarThickness: 56,
      backgroundColor: values.map((v) => (v >= threshold ? '#10b981' : '#f43f5e')) }] },
    options: {
      responsive: true, maintainAspectRatio: false, layout: { padding: { top: 16 } },
      onHover(e, els) { if (e.native) e.native.target.style.cursor = els.length ? 'pointer' : 'default'; },
      onClick(e, els) { if (els.length) onBarClick(els[0].index); },
      plugins: {
        legend: { display: false }, barValueLabels: { fontSize: 10.5, dark },
        pbdTargetLine: { value: threshold, label: t('pb.detail.targetLbl') + ': ' + fmt(threshold) },
        tooltip: tip(th, { callbacks: {
          title: (items) => fullLabels[items[0].dataIndex],
          label: (c) => fmt(c.parsed.y) + ' ' + t('pb.unit.pcs'),
          afterLabel: (c) => t('pb.detail.ofTarget', { n: Math.round(c.parsed.y / threshold * 100) }),
        } }),
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { autoSkip: true, maxTicksLimit: 10, maxRotation: 0, font: { size: 11 }, color: th.tick } },
        y: { beginAtZero: true, suggestedMax: threshold * 1.2, grace: '12%', grid: { color: th.grid }, border: { display: false }, ticks: { color: th.tick, font: { size: 11 }, maxTicksLimit: 6, callback: (v) => fmt(v) } },
      },
    },
    plugins: [barValueLabelsPlugin, targetLinePlugin],
  });
}

export function createHourChart(canvas, { labels, data, target, dark, t }) {
  const th = theme(dark);
  return new Chart(canvas, {
    type: 'bar',
    data: { labels, datasets: [{ label: 'Packed/jam', data, borderRadius: 6, maxBarThickness: 34,
      backgroundColor: data.map((v) => (v === null ? 'transparent' : (v >= target ? '#10b981' : '#f43f5e'))) }] },
    options: {
      responsive: true, maintainAspectRatio: false, layout: { padding: { top: 16 } },
      plugins: {
        legend: { display: false }, barValueLabels: { fontSize: 10.5, dark },
        pbdTargetLine: { value: target, label: t('pb.detail.targetLbl') + ': ' + target.toLocaleString('id-ID') },
        tooltip: tip(th, { callbacks: {
          label: (c) => c.parsed.y.toLocaleString('id-ID') + ' ' + t('pb.unit.pcs'),
          afterLabel: (c) => (target ? t('pb.detail.ofTarget', { n: Math.round(c.parsed.y / target * 100) }) : ''),
        } }),
      },
      scales: {
        y: { beginAtZero: true, suggestedMax: target * 1.5, grace: '12%', grid: { color: th.grid }, border: { display: false }, ticks: { color: th.tick, font: { size: 11 }, maxTicksLimit: 5, callback: (v) => v.toLocaleString('id-ID') } },
        x: { grid: { display: false }, border: { display: false }, ticks: { autoSkip: false, maxRotation: 0, font: { size: 10 }, color: (c) => (data[c.index] === null ? th.grid : th.tick) } },
      },
    },
    plugins: [barValueLabelsPlugin, targetLinePlugin],
  });
}
