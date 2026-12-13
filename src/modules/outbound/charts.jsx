// Chart.js Outbound (dulu charts.js + bagian chart di drilldown-and-history.js). Chart "Perbandingan Volume per Shift" tidak dibawa:
// di HTML lama chart itu sudah dihapus dari halaman (fungsinya cuma keluar kalau elemen canvas-nya tidak ada).
import { useEffect, useRef } from 'react';
import { BarController, BarElement, CategoryScale, Chart, Filler, Legend, LineController, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, LineController, LineElement, PointElement, Tooltip, Legend, Filler);

export const AGING_LABELS = ['D-Day', 'D-1', 'D-2', 'D-3', 'D-4', 'D-5', 'D-6', '>D-6'];
export const AGING_COLORS = ['#10b981', '#34d399', '#fbbf24', '#f59e0b', '#f97316', '#fb7185', '#f43f5e', '#be123c'];

export function chartColors(dark) {
  return {
    grid: dark ? 'rgba(148,163,184,0.12)' : 'rgba(100,116,139,0.12)',
    tick: dark ? '#94a3b8' : '#475569',
    tooltipBg: dark ? '#1e293b' : '#0f172a',
    tooltipText: '#f1f5f9',
  };
}

// Distribusi aging (dipakai halaman utama & modal destination; beda ukuran font/bar saja)
export function agingChartConfig(data, dark, { label, small = false } = {}) {
  const c = chartColors(dark), fs = small ? 9 : 10;
  return {
    type: 'bar',
    data: { labels: AGING_LABELS, datasets: [{ label, data, backgroundColor: AGING_COLORS, borderRadius: 4, maxBarThickness: small ? 26 : 34 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { backgroundColor: c.tooltipBg, titleColor: c.tooltipText, bodyColor: c.tooltipText } },
      scales: {
        x: { grid: { display: false }, ticks: { color: c.tick, font: { size: fs } } },
        y: { beginAtZero: true, grid: { color: c.grid }, ticks: { color: c.tick, font: { size: fs } } },
      },
    },
  };
}

// Tren antar import: volume total (kiri) vs backlog kritis (kanan)
export function trendChartConfig(series, dark, { totalLabel, criticalLabel }) {
  const c = chartColors(dark);
  return {
    type: 'line',
    data: {
      labels: series.map((s) => s.dateLabel),
      datasets: [
        { label: totalLabel, data: series.map((s) => s.dcTotal), borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,0.12)', tension: 0.3, fill: true, yAxisID: 'y', pointRadius: 3, pointHoverRadius: 5 },
        { label: criticalLabel, data: series.map((s) => s.dcCritical), borderColor: '#f43f5e', backgroundColor: 'rgba(244,63,94,0.12)', tension: 0.3, fill: true, yAxisID: 'y1', pointRadius: 3, pointHoverRadius: 5 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: true, labels: { color: c.tick, font: { size: 9 }, boxWidth: 10 } },
        tooltip: { backgroundColor: c.tooltipBg, titleColor: c.tooltipText, bodyColor: c.tooltipText },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: c.tick, font: { size: 8 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 6 } },
        y: { position: 'left', beginAtZero: true, grid: { color: c.grid }, ticks: { color: c.tick, font: { size: 9 } }, title: { display: true, text: totalLabel, color: c.tick, font: { size: 8 } } },
        y1: { position: 'right', beginAtZero: true, grid: { display: false }, ticks: { color: c.tick, font: { size: 9 } }, title: { display: true, text: criticalLabel, color: c.tick, font: { size: 8 } } },
      },
    },
  };
}

// Canvas Chart.js: dibuat ulang kalau `config` berubah (config harus di-useMemo oleh pemanggil), dibersihkan saat unmount
export function ChartCanvas({ config, id }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!config || !ref.current) return undefined;
    const chart = new Chart(ref.current, config);
    return () => chart.destroy();
  }, [config]);
  return <canvas ref={ref} id={id} />;
}
