import { BarController, BarElement, CategoryScale, Chart, Filler, LineController, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, LineController, LineElement, PointElement, Filler, Tooltip);

export function createDailyChart(canvas, labels, values) {
  return new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: { labels, datasets: [{ label: 'Qty Terpakai', data: values, backgroundColor: '#b45309', borderRadius: 4 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { ticks: { maxTicksLimit: labels.length > 30 ? 15 : 31, autoSkip: true } } },
    },
  });
}

export function createTrendChart(canvas, labels, values) {
  return new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: { labels, datasets: [{ label: 'Qty Terpakai / Bulan', data: values, borderColor: '#171717', backgroundColor: 'rgba(23,23,23,0.08)', fill: true, tension: 0.3, pointRadius: 4, pointBackgroundColor: '#171717' }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
  });
}
