"""E2E modul Inventory Control (RTDB palsu, build --mode e2e, port 4174)."""
import json, datetime, subprocess, sys, os
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
from common import mock_auth, login

BASE = 'http://localhost:4174'
ADMIN = 'irwan.faiz@spxexpress.com'
EHA = 'yoga.parera@spxexpress.com'
today = datetime.date.today().isoformat()
yday = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
now_ms = 1_790_000_000_000

seed = {'inventoryControl': {'SOC': {
    'assetMaster': {
        'm1': {'name': 'Lakban - Coklat', 'category': 'Consumable', 'unit': 'roll', 'createdAt': now_ms, 'createdBy': ADMIN},
        'm2': {'name': 'Bubble Wrap', 'category': 'Consumable', 'unit': 'roll'},
        'm3': {'name': 'Cable Ties - Biru (4,8 x 25 mm)', 'category': 'Consumable', 'unit': 'pack'},
    },
    'stock': {
        's1': {'name': 'Lakban - Coklat', 'category': 'Consumable', 'unit': 'roll', 'qty': 20, 'minStock': 7, 'createdAt': now_ms, 'createdBy': ADMIN},
        's2': {'name': 'Bubble Wrap', 'category': 'Consumable', 'unit': 'roll', 'qty': 2, 'minStock': 5},
        's3': {'name': 'Barang Lama', 'category': '', 'unit': 'pcs', 'qty': 0, 'minStock': 3},
    },
    'usageLogs': {
        'l1': {'assetId': 's1', 'assetName': 'Lakban - Coklat', 'unit': 'roll', 'qtyUsed': 4, 'workingDate': today, 'devisi': 'SOC', 'createdAt': now_ms + 1, 'createdBy': ADMIN},
        'l2': {'assetId': 's1', 'assetName': 'Lakban - Coklat', 'unit': 'roll', 'qtyUsed': 6, 'workingDate': yday, 'devisi': 'EHA', 'createdAt': now_ms + 2, 'createdBy': EHA},
        'l3': {'assetId': 's2', 'assetName': 'Bubble Wrap', 'unit': 'roll', 'qtyUsed': 3, 'workingDate': today, 'devisi': 'SOC', 'createdAt': now_ms + 3, 'createdBy': ADMIN},
    },
    'auditLog': {
        'a1': {'module': 'Stock', 'action': 'create', 'itemName': 'Lakban - Coklat', 'detail': 'awal', 'changedAt': now_ms, 'changedBy': ADMIN},
        'a2': {'module': 'Master Asset', 'action': 'update', 'itemName': 'Bubble Wrap', 'detail': 'x', 'changedAt': now_ms + 5, 'changedBy': EHA},
    },
}}}

os.makedirs('/tmp/icfiles', exist_ok=True)
js = r'''
const XLSX=require('xlsx');
const w=(rows,f)=>{const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'S');XLSX.writeFile(wb,f)};
w([{'Nama Asset':'cable ties - biru (4,8 x 25 mm)',Kategori:'Consumable',Unit:'pack',Qty:20,'Min Stock':0,Catatan:'impor'}],'/tmp/icfiles/ok.xlsx');
w([{Asset:'Bubble Wrap Tak Dikenal',Qty:5}],'/tmp/icfiles/bad.xlsx');
w([{Asset:'plastik sampah - hitam',Kategori:'Consumable',Unit:'pack',Qty:12}],'/tmp/icfiles/templatecol.xlsx');
'''
subprocess.check_call(['node', '-e', js], cwd='/home/claude/dashboard-react')

R = []; errors = []
def check(name, cond, extra=''):
    R.append((name, bool(cond))); print(('PASS' if cond else 'FAIL'), name, extra)

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={'width': 1366, 'height': 850}, accept_downloads=True)
    ctx.add_init_script('window.__FAKE_RTDB_SEED__ = ' + json.dumps(seed))
    mock_auth(ctx, ADMIN)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errors.append('console.error: ' + m.text) if m.type == 'error' and 'ERR_' not in m.text else None)
    login(page, BASE, ADMIN, '/?tab=inventory-control')
    page.wait_for_selector('.mod-inventory-control .inv-tabs')
    IC = '.mod-inventory-control '
    soc = lambda: page.evaluate('window.__FAKE_RTDB__.tree.inventoryControl.SOC')
    toast = lambda: page.inner_text('.toast-stack')

    check('tab Inventory Control aktif, 5 submenu', 'active' in page.get_attribute('.tab-btn:has-text("Inventory Control")', 'class') and page.locator(IC + '.inv-tab-btn').count() == 5)
    check('submenu awal = Log Activity Usage', 'active' in page.get_attribute(IC + '#invPanelUsage', 'class'))
    bn = page.inner_text(IC + '#lowStockBannerText')
    check('banner stok: level danger, HABIS (Barang Lama) + menipis (Bubble Wrap)', 'level-danger' in page.get_attribute(IC + '#lowStockBanner', 'class') and 'HABIS' in bn and 'Barang Lama' in bn and 'Bubble Wrap' in bn, bn)
    check('riwayat log: 3 baris, terbaru dulu', page.locator(IC + '#usageLogBody tr').count() == 3 and 'Bubble Wrap' in page.locator(IC + '#usageLogBody tr').first.inner_text())
    check('badge divisi form = Sortation Center', 'Sortation' in page.inner_text(IC + '#devisiFormBadge'))
    page.screenshot(path='/home/claude/e2e/ic_usage.png')

    # --- form usage + combo ---
    combo = IC + '.usage-item-row .asset-combo input'
    page.click(combo); page.fill(combo, 'lakban')
    check('combo: filter ketik "lakban" -> 1 opsi', page.locator(IC + '.asset-combo-item').count() == 1)
    page.keyboard.press('Enter')
    check('combo: Enter memilih opsi', 'Lakban - Coklat' in page.input_value(combo))
    page.fill(IC + '.usage-item-qty', '3')
    page.click(IC + 'button:has-text("Simpan Log")')
    page.wait_for_function("window.__FAKE_RTDB__.tree.inventoryControl.SOC.stock.s1.qty === 17")
    check('simpan log -> qty stock berkurang (20 -> 17) + stock ditandai updatedBy', soc()['stock']['s1']['qty'] == 17 and soc()['stock']['s1']['updatedBy'] == ADMIN)
    newlog = [v for k, v in soc()['usageLogs'].items() if k not in ('l1', 'l2', 'l3')]
    check('log baru tersimpan: qty 3, divisi SOC, oleh admin', len(newlog) == 1 and newlog[0]['qtyUsed'] == 3 and newlog[0]['devisi'] == 'SOC' and newlog[0]['createdBy'] == ADMIN)
    check('audit "Log Usage/create" tercatat', any(v['module'] == 'Log Usage' and v['action'] == 'create' for v in soc()['auditLog'].values()))
    check('pesan sukses form + baris form direset', 'ok' in page.get_attribute(IC + '#usageFormMsg', 'class') and page.input_value(IC + '.usage-item-qty') == '')
    check('riwayat log bertambah jadi 4', page.locator(IC + '#usageLogBody tr').count() == 4)

    # over stock -> konfirmasi
    page.click(combo); page.fill(combo, 'bubble'); page.keyboard.press('Enter'); page.fill(IC + '.usage-item-qty', '5')
    page.click(IC + 'button:has-text("Simpan Log")')
    page.wait_for_selector('#confirmModalBackdrop.open')
    check('qty > stok -> modal konfirmasi muncul', 'Bubble Wrap' in page.inner_text('#confirmModalMsg'))
    page.keyboard.press('Escape')
    page.wait_for_function("!document.querySelector('#confirmModalBackdrop').classList.contains('open')")
    check('Esc membatalkan konfirmasi: stok tidak berubah', soc()['stock']['s2']['qty'] == 2)
    page.click(IC + 'button:has-text("Simpan Log")')
    page.wait_for_selector('#confirmModalBackdrop.open'); page.click('#confirmModalOkBtn')
    page.wait_for_function("window.__FAKE_RTDB__.tree.inventoryControl.SOC.stock.s2.qty === -3")
    check('konfirmasi "Ya, Lanjut" -> tersimpan (stok jadi -3 seperti versi lama)', True)

    # multi baris
    page.click(IC + 'button:has-text("Tambah Asset Lain")')
    check('tambah baris -> 2 baris & tombol hapus muncul', page.locator(IC + '.usage-item-row').count() == 2 and page.locator(IC + '.usage-item-remove:visible').count() == 2)
    page.click(IC + '.usage-item-remove >> nth=1')
    check('hapus baris -> 1 baris, tombol hapus hilang', page.locator(IC + '.usage-item-row').count() == 1 and page.locator(IC + '.usage-item-remove:visible').count() == 0)
    page.click(IC + 'button:has-text("Simpan Log")')
    check('simpan tanpa isi -> pesan error', 'err' in page.get_attribute(IC + '#usageFormMsg', 'class'))

    # filter riwayat
    page.fill(IC + '#logFilterAssetInput', 'bubble')
    check('filter nama asset "bubble" -> hanya log Bubble Wrap', all('Bubble Wrap' in page.locator(IC + '#usageLogBody tr').nth(i).inner_text() for i in range(page.locator(IC + '#usageLogBody tr').count())))
    page.click(IC + 'button:has-text("Reset")')
    check('reset filter -> semua log', page.locator(IC + '#usageLogBody tr').count() == 5)

    # hapus log (admin) -> stok dikembalikan
    page.fill(IC + '#logFilterAssetInput', 'lakban')
    row = page.locator(IC + '#usageLogBody tr:has-text("4 roll")')
    row.locator('.btn-danger-sm').click()
    page.wait_for_selector('#confirmModalBackdrop.open')
    check('hapus log: konfirmasi menyebut stok akan dikembalikan', '4' in page.inner_text('#confirmModalMsg'))
    page.click('#confirmModalOkBtn')
    page.wait_for_function("!window.__FAKE_RTDB__.tree.inventoryControl.SOC.usageLogs.l1")
    check('log dihapus -> qty dikembalikan (17 + 4 = 21)', soc()['stock']['s1']['qty'] == 21)
    page.fill(IC + '#logFilterAssetInput', '')

    # edit log
    page.locator(IC + '#usageLogBody tr:has-text("6 roll") .btn-edit-sm').click()
    page.wait_for_selector('#logModalBackdrop.open')
    page.fill('#logModalQtyInput', '8')
    page.click('#logModalBackdrop button:has-text("Simpan")')
    page.wait_for_function("window.__FAKE_RTDB__.tree.inventoryControl.SOC.usageLogs.l2.qtyUsed === 8")
    check('edit log 6 -> 8: stok disesuaikan (21 + 6 - 8 = 19)', soc()['stock']['s1']['qty'] == 19 and soc()['usageLogs']['l2']['updatedBy'] == ADMIN)

    # --- dashboard ---
    page.click(IC + '.inv-tab-btn[data-tab=dashboard]')
    page.wait_for_function("document.querySelector('#dailyUsageChart').width > 0")
    page.wait_for_timeout(300)
    check('highlight: KPI usage hari ini = 3 (Bubble Wrap) + 5 (log baru) ', page.inner_text(IC + '#kpiTodayUsage') in ('8', '11'), page.inner_text(IC + '#kpiTodayUsage'))
    check('highlight: 2 chart tergambar', page.evaluate("['dailyUsageChart','monthlyTrendChart'].every(id=>{const c=document.getElementById(id);return c.width>0&&c.height>0})"))
    check('highlight: stok menipis = 2 (Bubble Wrap, Barang Lama)', page.inner_text(IC + '#kpiLowStock') == '2' and page.locator(IC + '#lowStockDetailBody tr').count() == 2)
    check('highlight: Barang Lama habis -> 0 hari lagi & saran reorder', '0 hari lagi' in page.inner_text(IC + '#lowStockDetailBody tr:has-text("Barang Lama")'))
    all_total = page.inner_text(IC + '#kpiMonthUsage')
    page.select_option(IC + '#dashboardDevisiFilter', 'EHA')
    check('filter divisi EHA -> total berubah', page.inner_text(IC + '#kpiMonthUsage') != all_total, all_total + ' -> ' + page.inner_text(IC + '#kpiMonthUsage'))
    page.select_option(IC + '#dashboardDevisiFilter', '')
    page.fill(IC + '#dailyRangeStart', today); page.fill(IC + '#dailyRangeEnd', yday)
    page.click(IC + 'button:has-text("Terapkan")')
    page.wait_for_selector('.toast-item.err')
    check('rentang tanggal terbalik -> toast error', True)
    with page.expect_download() as d1:
        page.click(IC + '#btnExportExcel')
    check('export Excel laporan', d1.value.suggested_filename.startswith('Laporan_Usage_SOC_') and d1.value.suggested_filename.endswith('.xlsx'))
    with page.expect_download(timeout=30000) as d2:
        page.click(IC + '#btnExportPdf')
    check('export PDF laporan', d2.value.suggested_filename.startswith('Laporan_Inventory_SOC_') and d2.value.suggested_filename.endswith('.pdf'))
    page.screenshot(path='/home/claude/e2e/ic_dashboard.png')

    # --- stock ---
    page.click(IC + '.inv-tab-btn[data-tab=stock]')
    check('stock: 3 baris, badge Menipis di Bubble Wrap', page.locator(IC + '#stockBody tr').count() == 3 and 'Menipis' in page.locator(IC + '#stockBody tr:has-text("Bubble Wrap")').inner_text())
    page.wait_for_timeout(300)
    fit = page.evaluate("document.querySelector('.mod-inventory-control .inv-panel.active .table-wrapper').style.getPropertyValue('--fit-h')")
    check('tabel stock dipanjangkan sampai bawah (--fit-h terpasang) & kelas fit-page', fit.endswith('px') and 'fit-page' in page.get_attribute('.mod-inventory-control', 'class'), fit)
    page.click(IC + '#btnAddAsset')
    page.wait_for_selector('#assetModalBackdrop')
    page.click('#assetModalBackdrop .asset-combo input'); page.fill('#assetModalBackdrop .asset-combo input', 'cable'); page.keyboard.press('Enter')
    check('modal tambah asset: pilih dari Master mengisi kategori & unit', page.input_value('#assetCategoryInput') == 'Consumable' and page.input_value('#assetUnitInput') == 'pack')
    page.fill('#assetQtyInput', '10')
    check('Min Stock otomatis 35% (10 -> 4)', page.input_value('#assetMinStockInput') == '4')
    page.fill('#assetMinStockInput', '6'); page.fill('#assetQtyInput', '20')
    check('Min Stock manual tidak ditimpa lagi saat Qty diubah', page.input_value('#assetMinStockInput') == '6')
    page.click('#assetModalBackdrop button:has-text("Simpan")')
    page.wait_for_function("Object.values(window.__FAKE_RTDB__.tree.inventoryControl.SOC.stock).some(s=>s.name==='Cable Ties - Biru (4,8 x 25 mm)')")
    check('asset baru tersimpan + audit Stock/create', any(v['module'] == 'Stock' and v['action'] == 'create' and 'Cable Ties' in v['itemName'] for v in soc()['auditLog'].values()))
    page.click(IC + '#btnAddAsset'); page.wait_for_selector('#assetModalBackdrop')
    page.click('#assetModalBackdrop .asset-combo input'); page.fill('#assetModalBackdrop .asset-combo input', 'cable'); page.keyboard.press('Enter')
    page.click('#assetModalBackdrop button:has-text("Simpan")')
    check('nama dobel ditolak (pesan menyebut nama)', 'Cable Ties' in page.inner_text('#assetModalMsg'), page.inner_text('#assetModalMsg'))
    page.keyboard.press('Escape')
    check('Esc menutup modal asset', page.locator('#assetModalBackdrop').count() == 0)

    page.locator(IC + '#stockBody tr:has-text("Barang Lama") .btn-edit-sm >> nth=1').click()
    page.wait_for_selector('#assetModalBackdrop')
    check('edit data lama: nama lama (di luar Master) tetap bisa diedit', 'Barang Lama' in page.input_value('#assetModalBackdrop .asset-combo input'))
    page.fill('#assetQtyInput', '9')
    page.keyboard.press('Enter')
    page.wait_for_function("window.__FAKE_RTDB__.tree.inventoryControl.SOC.stock.s3.qty === 9")
    check('Enter di modal = Simpan (qty 0 -> 9)', True)

    page.locator(IC + '#stockBody tr:has-text("Bubble Wrap") .btn-edit-sm >> nth=0').click()
    page.wait_for_selector('#itemHistoryModalBackdrop')
    check('riwayat pemakaian per item: 2 log Bubble Wrap + info pemakai terbanyak', page.locator('#itemHistoryBody tr').count() == 2 and ADMIN in page.inner_text('#itemHistoryInfoBox'), page.inner_text('#itemHistoryInfoBox').replace(chr(10), ' ')[:120])
    page.keyboard.press('Escape')

    # import excel
    page.set_input_files(IC + '#stockImportFileInput', '/tmp/icfiles/bad.xlsx')
    page.wait_for_selector('.toast-item.err')
    check('import: nama tidak ada di Master -> dibatalkan + toast error', 'Tak Dikenal' in toast())
    page.click('.toast-close')
    page.set_input_files(IC + '#stockImportFileInput', '/tmp/icfiles/ok.xlsx')
    page.wait_for_selector('.toast-item.err')
    check('import: nama sudah ada di Stock -> dobel ditolak (toast menyebut baris & nama)', 'Cable' in toast() or 'cable' in toast(), toast()[:80])
    with page.expect_download() as d3:
        page.click(IC + '#btnBulkTemplate')
    check('Bulk Template terunduh', d3.value.suggested_filename == 'Template_Import_Stock_SOC.xlsx')

    # --- master ---
    page.click(IC + '.inv-tab-btn[data-tab=assetMaster]')
    check('master: 3 nama + kotak data lama (Barang Lama)', page.locator(IC + '#assetMasterBody tr').count() == 3 and page.locator(IC + '#assetMasterLegacyBox button:has-text("Barang Lama")').count() == 1)
    page.click(IC + '#assetMasterLegacyBox button:has-text("Barang Lama")')
    page.wait_for_function("Object.values(window.__FAKE_RTDB__.tree.inventoryControl.SOC.assetMaster).some(m=>m.name==='Barang Lama')")
    check('1 klik tambah nama dari Stock ke Master', page.locator(IC + '#assetMasterLegacyBox').is_hidden())
    page.click(IC + '#btnAddMaster'); page.wait_for_selector('#assetMasterModalBackdrop')
    page.fill('#assetMasterNameInput', 'lakban -  coklat'); page.click('#assetMasterModalBackdrop button:has-text("Simpan")')
    check('master: nama dobel (beda spasi/huruf) ditolak', page.inner_text('#assetMasterModalMsg') != '', page.inner_text('#assetMasterModalMsg'))
    page.fill('#assetMasterNameInput', 'Plastik Sampah  -  Hitam'); page.click('#assetMasterModalBackdrop button:has-text("Simpan")')
    page.wait_for_function("Object.values(window.__FAKE_RTDB__.tree.inventoryControl.SOC.assetMaster).some(m=>m.name==='Plastik Sampah - Hitam')")
    check('master: nama baru dirapikan (spasi/strip) sebelum disimpan', True)
    page.locator(IC + '#assetMasterBody tr:has-text("Lakban - Coklat") .btn-danger-sm').click()
    page.wait_for_selector('.toast-item.err')
    check('master: hapus nama yang dipakai Stock diblokir', 'Lakban - Coklat' in toast())
    # import memakai judul kolom 'Asset' (seperti template Bulk Template) — versi lama menolak ini
    page.set_input_files(IC + '#invPanelStock #stockImportFileInput', '/tmp/icfiles/templatecol.xlsx')
    page.wait_for_selector('#confirmModalBackdrop.open'); page.click('#confirmModalOkBtn')
    page.wait_for_function("Object.values(window.__FAKE_RTDB__.tree.inventoryControl.SOC.stock).some(s=>s.name==='Plastik Sampah - Hitam' && s.qty===12 && s.minStock===4)")
    check('import kolom "Asset" (template) berhasil: nama dikoreksi ke nama Master, Min Stock otomatis 4', True)
    page.fill(IC + '#assetMasterSearch', 'bubble')
    check('master: pencarian', page.locator(IC + '#assetMasterBody tr').count() == 1)

    # --- audit ---
    page.click(IC + '.inv-tab-btn[data-tab=auditLog]')
    n_all = page.locator(IC + '#auditLogBody tr').count()
    page.select_option(IC + '#auditLogModuleFilter', 'Master Asset')
    n_m = page.locator(IC + '#auditLogBody tr').count()
    check('audit log: filter modul', 0 < n_m < n_all, f'{n_m}/{n_all}')
    page.fill(IC + '#auditLogFilterInput', 'tidak-ada-xyz')
    check('audit log: filter tanpa hasil -> pesan kosong', page.locator(IC + '#auditLogBody tr.empty-row').count() == 1)
    page.screenshot(path='/home/claude/e2e/ic_audit.png')

    # --- sidebar submenu ---
    page.click('.mod-host.active .hamburger-btn')
    page.click('.mod-host.active .app-sidebar-group-label[data-group=SOC]')  # grup tertutup dulu, sama seperti versi lama
    check('sidebar: submenu Inventory Control tampil (5 tombol)', page.locator('.mod-host.active .app-sidebar button.app-sidebar-link[data-tab]').count() == 5)
    check('sidebar: hamburger 44px (penyesuaian tampilan modul)', page.evaluate("getComputedStyle(document.querySelector('.mod-host.active .hamburger-btn')).width") == '44px')
    page.click('.mod-host.active .app-sidebar button[data-tab=usage]')
    check('klik submenu sidebar -> pindah tab & sidebar menutup', 'active' in page.get_attribute(IC + '#invPanelUsage', 'class') and 'open' not in page.get_attribute('.mod-host.active .app-sidebar', 'class'))
    page.click('.mod-host.active .hamburger-btn'); page.select_option('.mod-host.active .app-lang-select', 'en')
    check('bahasa EN: label tab ikut berubah', 'Usage' in page.inner_text(IC + '.inv-tab-btn[data-tab=usage]') and 'Log Activity' not in page.inner_text(IC + '.inv-tab-btn[data-tab=usage]'), page.inner_text(IC + '.inv-tab-btn[data-tab=usage]'))
    br.close()

    # non-admin
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1366, 'height': 850})
    ctx.add_init_script('window.__FAKE_RTDB_SEED__ = ' + json.dumps(seed)); mock_auth(ctx, 'biasa@spxexpress.com')
    pg = ctx.new_page(); login(pg, BASE, 'biasa@spxexpress.com', '/?tab=inventory-control')
    pg.wait_for_selector(IC + '#usageLogBody tr')
    check('non-admin: log tanpa tombol edit/hapus', pg.locator(IC + '#usageLogBody .btn-danger-sm').count() == 0)
    pg.click(IC + '.inv-tab-btn[data-tab=stock]')
    check('non-admin: tombol Tambah/Import disembunyikan + catatan baca-saja', pg.locator(IC + '#btnAddAsset').is_hidden() and pg.locator(IC + '#stockReadonlyNote').is_visible())
    pg.click(IC + '.inv-tab-btn[data-tab=assetMaster]')
    check('non-admin: master baca-saja', pg.locator(IC + '#btnAddMaster').is_hidden() and pg.locator(IC + '#assetMasterReadonlyNote').is_visible())
    pg.click(IC + '.inv-tab-btn[data-tab=usage]')
    check('non-admin dapat mencatat usage (form tersedia)', pg.locator(IC + '.usage-item-row').count() == 1)
    br.close()

print('\nERRORS:'); [print(' ', e) for e in errors] or print('  (tidak ada)')
fails = [n for n, ok in R if not ok]
print(f'\n{len(R)-len(fails)}/{len(R)} lulus', 'GAGAL:' if fails else '', fails)
sys.exit(1 if fails else 0)
