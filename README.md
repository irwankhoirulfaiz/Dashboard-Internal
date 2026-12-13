# Dashboard Palangka Raya DC — React (migrasi bertahap)

Vite + React 18 + React Router + Firebase v10 (modular).

## Jalanin
```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # hasil di dist/
```
Function Netlify (`/.netlify/functions/gemini-proxy`, dst) TIDAK ada di zip asli.
Copy folder `netlify/` lama ke root project ini, lalu pakai `netlify dev` biar function ikut jalan lokal.
`netlify.toml` di sini baru: kalau yang lama punya header/redirect/env lain, gabungin manual.

## Struktur
```
src/
  main.jsx, App.jsx          router: /login dan / (shell, wajib login)
  auth/                      AuthProvider (useAuth), RequireAuth
  lib/firebase.js            init Firebase (config sama dgn auth-guard.js lama)
  lib/access.js              ACCESS_MAP, DELETE_ALLOWED_EMAILS, nama welcome
  lib/modules.js             daftar tab/modul
  pages/LoginPage.jsx        login + lupa password + ganti password
  pages/ShellPage.jsx        topnav, tab, popup Odyssey (semua modul React, tanpa iframe)
  components/                WelcomeScreen, OdysseyPopup, AuthOverlay
  shared/                    dipakai SEMUA modul React:
    i18n/I18nProvider.jsx      bahasa (id/en/ja/zh), localStorage 'pkydcAppLang' (sinkron dgn modul lama)
    context/ShellContext.jsx   showTab() & logout() dari shell
    components/ModuleLayout    hamburger + sidebar + papan saran + area scroll modul
    components/AppSidebar      sidebar utama (daftar MODULES & GROUPS ada di sini)
    components/FeedbackBoard   papan Saran & Masukan (Firebase RTDB prDcGlobal/feedback)
    components/ToastProvider   useToast() pengganti showToast()
  modules/inbound/           modul Inbound (React): InboundModule, ExportModal, compute, hooks, sheet, ...
  modules/outbound/          modul Outbound (React): OutboundModule + Header, ExecSummary, Kpi, Grids, Occupancy, PackerSection, ScheduleSection, Modals; logika murni (data, routes, aggregate, history, packer, schedule, sortCodes) + db.js (Firebase) + tes unit
  modules/rest-time/         modul Rest Time (React): scan, tabel, alarm, Pre-Work, Asset/PDA, FMS, Summary. Logika murni (cycle, assets, prework, monitoring, attendance) + tes unit
  modules/inventory-control/ modul Inventory Control (React): stock, master nama asset, log usage, highlight, audit log
  modules/performance-bagger/ modul Performance Bagger (React): tabel, detail + chart, statistik Top 20, log, import Excel, rapor PDF
  modules/odyssey/           Odyssey (chat AI): OdysseyApp + ActionCards + AttachCard + markdown.js; engine/ = logika data/prompt/API hasil konversi skrip lama (lihat bagian "Odyssey")
postcss.config.js            scoping CSS lama otomatis (lihat bagian "CSS")
tests/unit/                  tes unit + paritas Odyssey (npm run test:unit)
tests/ui/                    tes UI jsdom Odyssey & Riwayat Schedule (npm run test:ui)
tests/e2e/                   tes browser (Playwright python), lihat bagian "Tes"
public/_redirects            URL lama (/rest-time.html dst) -> shell React
legacy-tools/docs/           dokumen arsitektur lama (historis, tidak ikut dipublish)
```

## Status migrasi
| Bagian | Status |
|---|---|
| Shell (index), Login, Auth, welcome screen, popup Odyssey | ✅ React, tanpa iframe |
| Komponen bersama: sidebar, i18n, papan saran, toast | ✅ React (`src/shared`) |
| **inbound** | ✅ React (`src/modules/inbound`), file lamanya sudah dihapus dari `public/legacy` |
| **performance-bagger** | ✅ React (`src/modules/performance-bagger`), Tailwind build-time (bukan CDN), file lamanya sudah dihapus |
| **inventory-control** | ✅ React (`src/modules/inventory-control`), file lamanya sudah dihapus. Kode tab "Asset IT & NCA" (QR/foto) tidak dibawa: di HTML lama tab itu sudah dihapus |
| **rest-time** | ✅ React penuh (`src/modules/rest-time`): Rest, Asset, Pre-Work by Attendance FMS, Summary per Vendor. File lamanya sudah dihapus dari `public/legacy` |
| **outbound** | ✅ React (`src/modules/outbound`): import Excel, sinkron Firebase (`latestImportData` terkompresi), riwayat snapshot, SLA, Executive Summary, KPI, grid destinasi, Occupancy (rute, Outer Island, Top 5), papan packer, 3 chart, semua modal, dan tabel Schedule Outbound. Riwayat Perubahan & backup Schedule juga sudah (`ScheduleHistory.jsx`, `scheduleBackup.js`, `scheduleBackupDb.js`; struktur Firebase `prDcOutboundMonitoring/scheduleBackup` sama dengan versi lama). Tidak dibawa (sengaja dibuang): export gambar laporan dan notifikasi lucu per aging |
| **report-agent (Odyssey)** | ✅ React (`src/modules/odyssey`). Logika lama dikonversi ke ES module dan dijaga tes paritas; UI ditulis ulang. `public/legacy` sudah dihapus seluruhnya |
| auth-guard.js, common.js, i18n-engine.js, app-sidebar.js | ✅ dihapus bersama `public/legacy` |

## Cara migrasi satu modul (pola dari Inbound)
1. `src/modules/<nama>/`: pindahkan logika murni apa adanya ke `sheet.js`/`compute.js` (fungsi murni, tanpa DOM), data/polling ke `hooks.js`, tampilan ke `<Nama>Module.jsx`.
2. Bungkus dengan `<ModuleLayout moduleKey="<nama>" dict={dict} className="mod-<nama>">`. Kamus dari `assets/js/<nama>/i18n*.js` dikonversi jadi JSON (`{kunci:{id,en,ja,zh}}`).
3. Daftarkan CSS modul di `postcss.config.js` (satu baris `scoped('.mod-<nama>', [...])`).
4. Di `lib/modules.js` ganti `src` jadi `component: lazy(() => import(...))`.
Modul yang punya sub menu (Outbound, Inventory Control): kirim prop `submenu` ke `ModuleLayout` (sudah didukung `AppSidebar`).

## CSS & Tailwind
CSS lama ditulis dengan selector global (`body`, `:root`, `*`, `html.dark`). Supaya tidak saling bentrok di satu SPA,
`postcss.config.js` otomatis menambah prefix: `styles/shared-module.css` -> `.mod-frame`, `modules/inbound/*.css` -> `.mod-inbound`,
`modules/performance-bagger/*.css` -> `.mod-performance-bagger`. Isi file CSS-nya tidak diubah.
- **Tailwind** (`tailwind.config.js`) cuma dipakai Performance Bagger. Hasilnya, termasuk preflight, ikut di-scope ke `.mod-performance-bagger`,
  jadi tidak mengubah tampilan shell dan modul lain. Kalau modul berikutnya (mis. Rest Time) juga pakai Tailwind, tambahkan folder modulnya ke `content`
  dan satu baris `scoped(...)` di postcss.
- **Mode gelap** per modul: kelas `dark` dipasang di wrapper modul (bukan `<html>`), jadi tidak menular ke modul lain. Kunci `localStorage.theme` tetap sama.
- **Font Awesome** sekarang dari npm (`@fortawesome/fontawesome-free`), bukan CDN.
- **Sub menu antar-modul:** modul React yang punya sub menu (mis. Inventory Control, nanti Outbound) menerima permintaan dari shell lewat `useShell().submenuReq`; sub menunya dikirim ke `ModuleLayout` lewat prop `submenu`.
- **Penyesuaian elemen bersama per modul:** `ModuleLayout` punya prop `frameClassName`; CSS di `modules/<nama>/frame.css` di-scope ke `.mod-frame.<kelas>` (dipakai Inventory Control untuk hamburger 44px).
- **Rest Time (FMS):** data absen disimpan di `prDcMonitoring/attendanceFms` (baris sebagai array pendek + `rev` + `importLog`). Tab FMS dipantau lewat dua field kecil (`rev`, `importedAt`); isi lengkap hanya diunduh kalau versinya beda dari salinan IndexedDB di browser (`pkyDcCache`). Import memakai mode tumpuk (kunci OpsID + tanggal).
- **Rest Time:** modal "Hubungkan ke Database Online" (config Firebase per device) dan fungsi backup JSON tidak dibawa (tidak ada tombol yang memanggilnya; koneksi memakai Firebase bersama). Tombol "Oke" di popup blokir baru difokuskan setelah 300 md, supaya Enter dari scanner tidak langsung menutup popup. Export tabel sekarang CSV bersih (tanpa tanda ↩ dari tombol rollback).
- Cetak (`window.print()`): `shell.css` menyembunyikan topnav & sidebar saat print. Belum gua uji dengan printer/PDF print sungguhan.

## Tes
- `npm run test:unit`: tes unit semua modul + **paritas askAgent**: 65 skenario dijalankan lewat engine hasil konversi dan dibandingkan dengan golden file yang direkam dari kode Odyssey LAMA (system prompt, body request, urutan panggilan, riwayat akhir, error). Butuh Node >= 22.3 (`--experimental-test-module-mocks`).
- `npm run test:ui`: tes jsdom (bukan browser asli) untuk Odyssey (kirim chat, command palette, kartu konfirmasi tulis ke RTDB palsu, riwayat sesi) dan Riwayat Perubahan Schedule.
Jam "sekarang" disuntik di tes unit supaya hasilnya deterministik.

Tes browser end-to-end (Playwright python). Firebase Auth di-mock lewat intercept jaringan; Realtime Database diganti RTDB palsu di memori
(`tests/e2e/fake-firebase-database.js`) lewat build khusus `--mode e2e`, jadi tes tidak butuh akun/akses Firebase asli.
```bash
pip install playwright && playwright install chromium
# Inbound (build biasa, Sheet di-mock)
npm run build && npx vite preview --port 4173 &
python tests/e2e/test_inbound.py
# Performance Bagger (build e2e dengan RTDB palsu)
npm run build:e2e && npm run preview:e2e &
python tests/e2e/test_performance_bagger.py
python tests/e2e/test_inventory_control.py
python tests/e2e/test_rest_time.py        # jalankan antara 06:00-22:59 (memakai waktu relatif)
```
RTDB palsu menguji kode React kita, bukan perilaku Firebase asli (aturan Rules, latensi, offline).

## Catatan
- `xlsx` dipasang di versi 0.18.5 (sama dengan versi CDN lama; paket npm ini sudah tidak diupdate dan punya advisory keamanan untuk file tak tepercaya). Aman selama file Excel hanya dari tim sendiri. Kalau mau lebih ketat, ganti ke build resmi SheetJS dari situs mereka.
- Tombol Reset Data & hapus log di Performance Bagger dibatasi per email di UI (`PB_RESET_ALLOWED_EMAIL`). Penolakan sebenarnya harus dari Firebase Rules.
- `ACCESS_MAP` & `DELETE_ALLOWED_EMAILS` cuma menyembunyikan UI. Yang bener-bener ngunci data tetap Firebase Rules.

## Status akhir: tanpa iframe
Tidak ada iframe lagi: semua modul (Inbound, Outbound, Rest Time, Performance Bagger, Inventory Control) dan Odyssey adalah komponen React. `public/legacy/` (termasuk `auth-guard.js`, `login.html`, `report-agent.html`) dan `legacy-tools/tools` sudah dihapus; `_redirects` tetap menjaga URL lama.
Konverter HTML->JSX yang dipakai untuk markup Tailwind ada di `tools/html2jsx.py`.

## Catatan Outbound
- Pengaturan kapasitas & target SLA dibaca dari `localStorage` (`aggregate.js` `loadSettings`); di versi lama juga tidak ada layar untuk mengubahnya.
- Rute tabel Occupancy dan Next Slot/Next Depart diambil dari Google Sheet Schedule V.5 (polling 30 detik, `schedule.js` + `useSchedule`); kalau Sheet gagal dimuat, rute memakai jadwal bawaan (`scheduleData.js`).
- Chart "Volume per Shift" tidak dibawa: di HTML lama sudah dihapus dari halaman.

## Odyssey (chat AI)
- `src/modules/odyssey/engine/` = skrip lama `assets/js/report-agent/*.js` yang dikonversi otomatis jadi ES module (scope dianalisis, bukan disalin manual). Variabel global `let`/`var` jadi `S.<nama>` di `engine/state.js`. Prompt, deteksi topik, pemanggilan proxy AI, dan perhitungan data TIDAK diubah.
- Bagian yang menyentuh DOM ditulis ulang di React: `OdysseyApp.jsx` (chat, sidebar riwayat, command palette, paste gambar, pengaturan), `ActionCards.jsx` (kartu konfirmasi aksi tulis Inventory/Rest Time), `AttachCard.jsx`, `markdown.js`. Engine bicara ke tampilan lewat `engine/ui.js`.
- Balasan AI sekarang disanitasi (DOMPurify) sebelum dirender; tabel lampiran memakai JSX, jadi data otomatis di-escape.
- `engine/rtdb.js` = adaptor tipis gaya `db.ref(p).once()` di atas Firebase modular, supaya kode data lama tidak perlu diubah. SDK compat/CDN tidak dipakai lagi.
- `engine/sessions.js` (riwayat chat per user di `prDcOdysseyChats/{uid}`) ditulis ulang dengan struktur data yang sama.
- Hak hapus (Rest Time delete activity) dibaca dari `useAuth().canDelete` lewat `S.authCanDelete`.
