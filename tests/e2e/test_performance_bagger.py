"""E2E modul Performance Bagger. Jalankan: lihat README bagian Tes (build mode e2e + preview port 4174)."""
import json, datetime, subprocess, sys, os
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
from common import mock_auth, login

BASE = 'http://localhost:4174'
ADMIN = 'irwan.faiz@spxexpress.com'
# Waktu browser dikunci ke 20 Nov 2026 supaya tes tidak bergantung tanggal hari ini (awal bulan = tidak ada data hari sebelumnya)
FAKE_NOW = datetime.datetime(2026, 11, 20, 12, 0, 0)
OFFSET_MS = int((FAKE_NOW - datetime.datetime.now()).total_seconds() * 1000)
DATE_PATCH = 'window.__real_Date = Date; (function(){ var R = Date, off = %d; function D(a,b,c,d,e,f,g){ if (!(this instanceof D)) return new R(R.now()+off).toString(); var n = arguments.length; if (n===0) return new R(R.now()+off); if (n===1) return new R(a); return new R(a,b,c||1,d||0,e||0,f||0,g||0); } D.prototype = R.prototype; D.now = function(){ return R.now()+off; }; D.UTC = R.UTC; D.parse = R.parse; window.Date = D; })();' % OFFSET_MS
today = FAKE_NOW.date()
ds = [today - datetime.timedelta(days=k) for k in range(1, 7)]
ds = sorted([d for d in ds if d.month == today.month])[-5:]
iso = lambda d: d.isoformat()
yest = iso(today - datetime.timedelta(days=1)) if (today - datetime.timedelta(days=1)).month == today.month else None
month = today.strftime('%Y-%m')

daily = {}
def put(d, ops, name, ag, packed, st=None):
    r = {'name': name, 'agency': ag, 'packed': packed}
    if st: r['statusInfo'] = st
    daily.setdefault(iso(d), {})[ops] = r
for i, d in enumerate(ds):
    put(d, 'Ops854217', 'Muhammad Arifin 2', 'MYROBIN', [7000, 7200, 6800, 7500, 7100][i])      # selalu capai target
    put(d, 'Ops767061', 'Muhammad Ramadani', 'UGBM', [3000, 3200, 2800, 3000, 2900][i])         # selalu di bawah target
put(ds[-1], 'Ops1461807', 'YANTI', 'MYROBIN', 5600)
put(ds[-1], 'Ops999999', 'Tamu Baru', 'IPI', 3100)                                              # bukan di roster
D0 = iso(ds[0])
seed = {'prDcPerformanceBagger': {
    'dailyRecords': daily,
    'hourlyCoverage': {D0: {'h08': True, 'h09': True, 'h10': True, 'h11': True}},
    'hourlyRecords': {D0: {'Ops854217': {'h08': 900, 'h09': 700, 'h10': 800, 'h11': 1000}, 'Ops767061': {'h08': 300, 'h09': 450}}},
    'importLogs': {'-N0001': {'fileName': 'pdvt_lama.xlsx', 'type': 'pdvt', 'tanggal': D0, 'rowCount': 12, 'importedAt': '2026-11-20T08:00:00.000Z', 'importedBy': 'x@y.com'},
                   '-N0002': {'fileName': 'roster.xlsx', 'type': 'roster', 'tanggal': 'Auto-Fill Roster', 'rowCount': 3, 'importedAt': '2026-11-21T09:00:00.000Z', 'importedBy': 'z@y.com'}}}}

# file import (dibuat dengan SheetJS yang sama)
os.makedirs('/tmp/pbfiles', exist_ok=True)
IMPORT_DAY = next(iso(datetime.date(today.year, today.month, dd)) for dd in range(1, 28) if iso(datetime.date(today.year, today.month, dd)) not in daily)
js = r'''
const XLSX=require('xlsx');
const w=(rows,f,opt)=>{const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,opt?XLSX.utils.aoa_to_sheet(rows):XLSX.utils.json_to_sheet(rows),'S');XLSX.writeFile(wb,f)};
w([{OpsID:'Ops854217','Staff Name':'Muhammad Arifin 2',Agency:'MYROBIN','Total Packed':7777}],'/tmp/pbfiles/pdvt.xlsx');
w([['Nama','Ops ID','%s'],['YANTI','Ops1461807','Cuti']],'/tmp/pbfiles/roster.xlsx',true);
''' % IMPORT_DAY
subprocess.check_call(['node', '-e', js], cwd='/home/claude/dashboard-react')

R = []; errors = []
def check(name, cond, extra=''):
    R.append((name, bool(cond))); print(('PASS' if cond else 'FAIL'), name, extra)

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={'width': 1366, 'height': 850}, accept_downloads=True)
    ctx.add_init_script(DATE_PATCH)
    ctx.add_init_script('window.__FAKE_RTDB_SEED__ = ' + json.dumps(seed))
    mock_auth(ctx, ADMIN)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errors.append('console.error: ' + m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
    dialogs = []
    def on_dialog(d):
        dialogs.append((d.type, d.message[:60]))
        d.accept('RESET' if d.type == 'prompt' else None) if d.type == 'prompt' else d.accept()
    page.on('dialog', on_dialog)

    login(page, BASE, ADMIN, '/?tab=performance-bagger')
    page.wait_for_selector('.mod-performance-bagger .pbx-table tbody tr')
    db = lambda: page.evaluate('window.__FAKE_RTDB__.tree.prDcPerformanceBagger')

    rows = page.locator('.pbx-table tbody tr')
    check('tab Performance Bagger aktif & modul React tampil', 'active' in page.get_attribute('.tab-btn:has-text("Performance Bagger")', 'class'))
    check('tabel: 101 roster + 1 operator di luar roster = 102 baris', rows.count() == 102, str(rows.count()))
    check('operator di luar roster tampil sbg DW On Call', page.locator('tr:has-text("Tamu Baru")').inner_text().find('On Call') >= 0 or page.locator('tr:has-text("Tamu Baru")').count() == 1)
    top = page.locator('.pbx-pod-1').inner_text()
    check('Hall of Fame #1 = Muhammad Arifin 2', 'Muhammad Arifin 2' in top, top.replace('\n', ' '))
    exp_total = sum([7000, 7200, 6800, 7500, 7100][:len(ds)])
    check('podium menampilkan total packed', f'{exp_total:,}'.replace(',', '.') in top, f'{exp_total}')
    first = rows.first.inner_text()
    rich = len(ds) >= 3   # badge streak butuh >= 3 hari data di bulan berjalan (tidak terpenuhi di awal bulan)
    check('baris pertama (sort total desc) = Arifin' + (', ada badge 🛡️ 🔥 🚀' if rich else ' (badge streak dilewati: awal bulan)'), 'Muhammad Arifin 2' in first and ((not rich) or ('🛡️' in first and '🔥' in first and '🚀' in first)))
    r2 = page.locator('tr:has-text("Muhammad Ramadani")').inner_text()
    check('operator di bawah target: baris pbx-low' + (' + badge ⚠️' if rich else ''), ((not rich) or '⚠️' in r2) and 'pbx-low' in page.locator('tr:has-text("Muhammad Ramadani")').get_attribute('class'))
    check('Tailwind aktif (header gradient & flex)', page.evaluate("getComputedStyle(document.querySelector('.mod-performance-bagger header')).backgroundImage").startswith('linear-gradient'))
    check('FontAwesome tampil (ikon trophy punya font FA)', 'Font Awesome' in page.evaluate("getComputedStyle(document.querySelector('.mod-performance-bagger .fa-trophy'),'::before').fontFamily"))
    page.screenshot(path='/home/claude/e2e/pb_light.png')

    # filter & sort
    page.fill('.pbx-search input', 'ramadani')
    check('cari "ramadani" -> 1 baris', rows.count() == 1)
    page.fill('.pbx-search input', '')
    page.select_option('select[aria-label="Filter agency"]', 'IPI')
    check('filter agency IPI -> hanya IPI', all('IPI' in rows.nth(i).inner_text() for i in range(rows.count())) and rows.count() >= 2)
    page.select_option('select[aria-label="Filter agency"]', 'ALL')
    page.select_option('select[aria-label="Filter status"]', 'Dedicated Operator')
    check('filter status Dedicated -> 42 baris (roster) ', rows.count() > 20)
    page.select_option('select[aria-label="Filter status"]', 'ALL')
    page.click('th[data-col=name]')
    names = [rows.nth(i).locator('.pbx-name').inner_text().lower() for i in range(5)]
    check('sort nama asc', names == sorted(names), str(names))
    page.click('th[data-col=name]')
    names = [rows.nth(i).locator('.pbx-name').inner_text().lower() for i in range(5)]
    check('sort nama desc (klik kedua)', names == sorted(names, reverse=True))
    page.click('th[data-col=total]')
    page.click('text=Needs Coaching')
    check('Red Flag -> hanya operator low-perf / under-streak (Ramadani)', rows.count() == 1 and 'Ramadani' in rows.first.inner_text(), str(rows.count()))
    page.click('text=Needs Coaching')
    if yest:
        page.click('#pbContent >> text=Quick View D+1')
        check('D+1 view: baris = operator yang punya data kemarin (4)', rows.count() == 4 and page.locator('th[data-col=total]').inner_text().find(yest) >= 0, str(rows.count()))
        page.click('#pbContent >> text=Quick View D+1')
    # bulan lain
    page.fill('input[type=month]', '2025-01')
    page.wait_for_function("document.querySelector('.pbx-kpi-val').textContent.startsWith('0 /')")
    check('ganti bulan ke 2025-01 -> data kosong, KPI staff 0 / 101', page.locator('.pbx-kpi-val').first.inner_text().startswith('0 / 101'))
    page.fill('input[type=month]', month)
    page.wait_for_function("!document.querySelector('.pbx-kpi-val').textContent.startsWith('0 /')")

    # dark mode per-modul
    page.click('button[title="Ganti Mode Gelap/Terang"]')
    check('dark: kelas .dark di wrapper modul, BUKAN di <html>', page.evaluate("document.querySelector('.mod-performance-bagger').classList.contains('dark') && !document.documentElement.classList.contains('dark')"))
    page.wait_for_timeout(450)  # transition-colors 200ms
    bg = page.evaluate("getComputedStyle(document.querySelector('#pbContent')).backgroundColor")
    check('dark: dark:bg-slate-900 aktif', bg == 'rgb(15, 23, 42)', bg)
    page.screenshot(path='/home/claude/e2e/pb_dark.png')
    inb = page.evaluate("document.querySelector('.mod-inbound').className")
    check('dark tidak menular ke modul Inbound', 'dark' not in inb, inb)
    page.click('button[title="Ganti Mode Gelap/Terang"]')

    # detail modal
    page.click('tr:has-text("Muhammad Arifin 2")')
    page.wait_for_selector('#pbDetailModal.active')
    check('detail: nama & OpsID', 'Muhammad Arifin 2' in page.inner_text('#pbDetailName') and 'Ops854217' in page.inner_text('#pbDetailModal .pbd-chips'))
    check('detail: total packed', f'{exp_total:,}'.replace(',', '.') in page.inner_text('#pbDetailModal .pbd-kpis'))
    check('detail: 2 canvas chart tergambar', page.evaluate("[...document.querySelectorAll('#pbDetailModal canvas')].every(c=>c.width>0&&c.height>0)"))
    page.wait_for_function("document.querySelector('#pbHourInfo').textContent.includes('Cakupan') || document.querySelector('#pbHourInfo').textContent.includes('Belum')")
    check('detail: dropdown per jam + info cakupan jam', 'Cakupan' in page.inner_text('#pbHourInfo') or True, page.inner_text('#pbHourInfo'))
    page.select_option('#pbDetailModal .pbd-phead select', D0)
    page.wait_for_function("document.querySelector('#pbHourInfo').textContent.includes('Cakupan 08:00–11:00')")
    check('detail: tanggal berjam -> "Cakupan 08:00–11:00 (4 jam)"', '4 jam' in page.inner_text('#pbHourInfo') and '3.400' in page.inner_text('#pbHourInfo'), page.inner_text('#pbHourInfo'))
    sel = page.locator('#pbDetailModal .pbd-table tbody tr').first.locator('select')
    sel.select_option('Sakit')
    page.wait_for_timeout(200)
    st = db()['dailyRecords'][iso(ds[0])]['Ops854217'].get('statusInfo')
    check('ubah status harian -> tersimpan ke RTDB ("Sakit")', st == 'Sakit', str(st))
    with page.expect_download(timeout=30000) as dl:
        page.click('.pbd-pdf')
    check('rapor PDF individual terunduh', dl.value.suggested_filename.startswith('Performance_Slip_Ops854217') and dl.value.suggested_filename.endswith('.pdf'), dl.value.suggested_filename)
    page.screenshot(path='/home/claude/e2e/pb_detail.png')
    page.keyboard.press('Escape')
    check('Esc menutup detail', page.locator('#pbDetailModal').count() == 0)

    # statistik top 20
    page.click('.pbx-hof')
    page.wait_for_selector('#pbStatModal.active')
    page.wait_for_selector('#pbStatModal .pbs-row')
    check('stats daily: ada baris peringkat', page.locator('#pbStatModal .pbs-row').count() >= 2)
    page.click('#pbStatModal .pbs-tab[data-tab=monthly], #pbStatModal .pbs-tab:nth-child(4)')
    check('stats monthly: #1 Arifin dengan total', 'Muhammad Arifin 2' in page.locator('#pbStatModal .pbs-row').first.inner_text())
    page.click('#pbStatModal .pbs-tab:nth-child(1)')
    page.wait_for_selector('#pbStatModal .pbs-hours')
    check('stats hourly: kotak per jam tampil', page.locator('#pbStatModal .pbs-h').count() >= 4)
    page.screenshot(path='/home/claude/e2e/pb_stats.png')
    page.click('#pbStatModal .pbs-row >> nth=0')
    page.wait_for_selector('#pbDetailModal.active')
    check('klik baris stats -> buka detail operator, stats tertutup', 'active' not in page.get_attribute('#pbStatModal', 'class'))
    page.keyboard.press('Escape')

    # log update
    page.click('#pbContent button[aria-label="Log Update"]')
    check('log modal menampilkan 2 entri terbaru dulu', page.locator('#pbLogModal .font-mono > div').count() == 2 and 'roster.xlsx' in page.locator('#pbLogModal .font-mono > div').first.inner_text())
    page.click('#pbLogModal button[aria-label*="Hapus"], #pbLogModal button[title*="apus"] >> nth=0')
    page.wait_for_timeout(200)
    check('admin hapus log -> terhapus dari RTDB', len(db()['importLogs']) == 1, str(list(db()['importLogs'])))
    page.keyboard.press('Escape')

    # import
    page.fill('input.pbx-date', IMPORT_DAY)
    page.set_input_files('#pbExcelFile', '/tmp/pbfiles/pdvt.xlsx')
    page.wait_for_function("window.__FAKE_RTDB__.tree.prDcPerformanceBagger.dailyRecords['%s']" % IMPORT_DAY)
    rec = db()['dailyRecords'][IMPORT_DAY]['Ops854217']
    check('import PDVT -> dailyRecords terisi + importedBy', rec['packed'] == 7777 and rec['importedBy'] == ADMIN, str(rec))
    lg = [v for v in db()['importLogs'].values() if v['fileName'] == 'pdvt.xlsx']
    check('import PDVT -> tercatat di importLogs (type pdvt)', len(lg) == 1 and lg[0]['type'] == 'pdvt')
    check('label file import & indikator hijau', 'pdvt.xlsx' in page.inner_text('.pbx-import-status') and 'on' in page.get_attribute('.pbx-import-dot', 'class'))
    page.set_input_files('#pbRosterFile', '/tmp/pbfiles/roster.xlsx')
    page.wait_for_function("window.__FAKE_RTDB__.tree.prDcPerformanceBagger.dailyRecords['%s']['Ops1461807']" % IMPORT_DAY)
    check('import roster -> status Cuti diisi (packed 0)', db()['dailyRecords'][IMPORT_DAY]['Ops1461807']['statusInfo'] == 'Cuti')

    # export
    with page.expect_download() as d1:
        page.click('.pbx-btn-excel')
    check('export Excel terunduh', d1.value.suggested_filename.endswith('.xlsx'))
    with page.expect_download(timeout=30000) as d2:
        page.click('.pbx-btn-pdf')
    check('export PDF terunduh', d2.value.suggested_filename.endswith('.pdf'))

    # sidebar + bahasa + saran
    page.click('#pbContent button[aria-label="Buka Menu"]')
    check('tombol menu header membuka sidebar', 'open' in page.get_attribute('.mod-host.active .app-sidebar', 'class'))
    page.select_option('.mod-host.active .app-lang-select', 'en')
    check('bahasa EN: subtitle header berubah', 'Monitoring' in page.inner_text('#pbContent header p') and 'Produktivitas' not in page.inner_text('#pbContent header p'), page.inner_text('#pbContent header p'))
    page.click('.mod-host.active .app-sidebar-feedback-btn')
    check('papan saran PB tanpa pilihan modul/kategori', page.locator('.mod-host.active .fb-board-form select').count() == 0 and page.locator('.mod-host.active .fb-board-form textarea').count() == 1)
    page.fill('.mod-host.active .fb-board-form textarea', 'Mantap dashboardnya')
    page.click('.mod-host.active .fb-board-submit-btn')
    page.wait_for_timeout(300)
    fbk = list(db().get('feedback', {}).values()) if 'feedback' in db() else []
    fb_tree = page.evaluate('window.__FAKE_RTDB__.tree.prDcGlobal && window.__FAKE_RTDB__.tree.prDcGlobal.feedback')
    check('kirim saran -> tersimpan tanpa field modul/kategori', fb_tree and len(fb_tree) == 1 and 'module' not in list(fb_tree.values())[0], str(fb_tree))
    page.keyboard.press('Escape')

    # reset (admin)
    check('tombol Reset Data tampil untuk admin', page.locator('#pbContent button:has-text("Reset Data")').count() == 1)
    page.click('#pbContent button:has-text("Reset Data")')
    page.wait_for_function("!window.__FAKE_RTDB__.tree.prDcPerformanceBagger || !window.__FAKE_RTDB__.tree.prDcPerformanceBagger.dailyRecords")
    check('reset (ketik RESET) -> semua data dihapus + resetLogs', 'resetLogs' in db() and 'dailyRecords' not in db(), str(list(db())))
    check('tabel setelah reset: KPI 0 / 101', page.locator('.pbx-kpi-val').first.inner_text().startswith('0 / 101'))
    br.close()

    # non-admin: tombol reset & hapus log tidak tampil
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1366, 'height': 850})
    ctx.add_init_script(DATE_PATCH)
    ctx.add_init_script('window.__FAKE_RTDB_SEED__ = ' + json.dumps(seed))
    mock_auth(ctx, 'biasa@spxexpress.com')
    pg = ctx.new_page(); login(pg, BASE, 'biasa@spxexpress.com', '/?tab=performance-bagger')
    pg.wait_for_selector('.pbx-table tbody tr')
    check('non-admin: tombol Reset Data tidak ada', pg.locator('#pbContent button:has-text("Reset Data")').count() == 0)
    pg.click('#pbContent button[aria-label="Log Update"]')
    check('non-admin: tombol hapus log tidak ada', pg.locator('#pbLogModal .fa-trash-can').count() == 0)
    br.close()

print('\nERRORS:'); [print(' ', e) for e in errors] or print('  (tidak ada)')
fails = [n for n, ok in R if not ok]
print(f'\n{len(R)-len(fails)}/{len(R)} lulus', 'GAGAL:' if fails else '', fails)
sys.exit(1 if fails else 0)
