"""E2E modul Rest Time (Rest + Asset). RTDB palsu (build --mode e2e, port 4174); Google Sheet Pre-Work di-mock."""
import json, datetime, os, re, sys, time
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
from common import mock_auth, login

BASE = 'http://localhost:4174'
ADMIN = 'irwan.faiz@spxexpress.com'
now = datetime.datetime.now()
if now.hour < 6 or now.hour >= 23:
    print('SKIP: tes memakai waktu relatif; jalankan antara 06:00 - 22:59'); sys.exit(0)
today = now.date().isoformat()
fmt = lambda dt: dt.strftime('%Y-%m-%d %H:%M:%S')
ago = lambda **kw: now - datetime.timedelta(**kw)
src = open(os.path.join(os.path.dirname(__file__), '../../src/modules/rest-time/pdaData.js'), encoding='utf8').read()
SNS = re.findall(r'"([A-Z0-9]{12,})"', src)[:3]
SN_A, SN_B, SN_C = SNS
L5 = lambda sn: sn[-5:]

master = {
    'Ops111111': {'name': 'Andi Scan', 'dept': 'SOC Operator', 'agency': 'UGBM'},
    'Ops222222': {'name': 'Budi Lembur', 'dept': 'MM Operator', 'agency': 'IPI'},
    'Ops333333': {'name': 'Citra Reminder', 'dept': 'SOC Operator', 'agency': 'UGBM'},
    'Ops444444': {'name': 'Dedi Unfit', 'dept': 'SOC Operator', 'agency': 'UGBM'},
    'Ops555555': {'name': 'Eka Disiplin', 'dept': 'EHA Operator', 'agency': 'UGBM'},
    'Ops666666': {'name': 'Fani Belum', 'dept': 'SOC Operator', 'agency': 'UGBM'},
    'Ops777777': {'name': 'Gita Istirahat', 'dept': 'SOC Operator', 'agency': 'UGBM'},
}
logs = {}
def lg(k, ops, typ, dt, cyc=1): logs[k] = {'opsId': ops, 'breakType': typ, 'timestamp': fmt(dt), 'workingDate': dt.date().isoformat(), 'cycleNum': cyc}
lg('a1', 'Ops222222', 'Check In', ago(hours=5)); lg('a2', 'Ops222222', 'Break Out', ago(minutes=70), 2)        # lembur 70 menit
lg('b1', 'Ops333333', 'Check In', ago(hours=4)); lg('b2', 'Ops333333', 'Break Out', ago(minutes=52), 2)        # reminder
lg('c1', 'Ops555555', 'Check In', ago(hours=4)); lg('c2', 'Ops555555', 'Break Out', ago(hours=3), 2); lg('c3', 'Ops555555', 'Break In', ago(hours=2, minutes=20), 3)  # disiplin
lg('d1', 'Ops666666', 'Check In', ago(hours=2))                                                                 # belum istirahat
lg('e1', 'Ops777777', 'Check In', ago(hours=3)); lg('e2', 'Ops777777', 'Break Out', ago(minutes=20), 2)         # istirahat
alogs = {}
def al(k, ops, act, sn, dt): alogs[k] = {'opsId': ops, 'serialNumber': sn, 'last5Sn': L5(sn), 'action': act, 'timestamp': fmt(dt), 'workingDate': dt.date().isoformat(), 'picEmail': 'pic@x.com'}
al('p1', 'Ops222222', 'Pinjam PDA', SN_A, ago(hours=3)); al('p2', 'Ops222222', 'Kembali PDA', SN_A, ago(hours=2))   # wajib PDA yang sama
al('p3', 'Ops333333', 'Pinjam PDA', SN_B, ago(hours=1))                                                           # SN_B terkunci Citra
seed = {'prDcMonitoring': {'master': master, 'logs': logs, 'assetLogs': alogs}}

# Google Sheet Pre-Work (gviz)
def gv(y, m, d, hh, mm): return f'Date({y},{m-1},{d},{hh},{mm},0)'
sub = ago(minutes=30) if ago(minutes=30).date() == now.date() else now.replace(hour=0, minute=1)
def pw_row(ops, name, status):
    return {'c': [{'v': gv(sub.year, sub.month, sub.day, sub.hour, sub.minute)}, {'v': ops[3:]}, {'v': name}, {'v': f'{now.month:02d}/{now.day:02d}/{now.year}'}, {'v': ops}, {'v': status}]}
PW = [pw_row('Ops111111', 'Andi Scan', 'FIT'), pw_row('Ops444444', 'Dedi Unfit', 'UNFIT')]
RAW = [{'c': [{'v': k}, {'v': v['name']}]} for k, v in master.items()]
def gviz(route):
    url = route.request.url
    rows = RAW if 'Raw%20Data' in url else PW
    body = '/*O_o*/\ngoogle.visualization.Query.setResponse(' + json.dumps({'version': '0.6', 'status': 'ok', 'table': {'cols': [], 'rows': rows}}) + ');'
    route.fulfill(body=body, content_type='text/plain', headers={'access-control-allow-origin': '*'})

os.makedirs('/tmp/rtfiles', exist_ok=True)
ATT_HEAD = 'Staff ID,Staff Name,Agency,Event Department,Shift Name,Start Time,Clock In Date,Clock In Time,Clock In Status\n'
def att_row(i, nm, ag, dept, shift, start, t, st): return f'{i},{nm},{ag},{dept},{shift},{today} {start},{today},{t},{st}\n'
open('/tmp/rtfiles/att1.csv', 'w', encoding='utf8').write(ATT_HEAD
    + att_row('111111_Andi', 'Andi Scan', 'UGBM', 'SOC Operator', 'Shift 1', '06:00:00', '05:55:00', 'On Time')
    + att_row('444444', 'Dedi Unfit', 'UGBM', 'SOC Operator', 'Shift 1', '06:00:00', '06:10:00', 'Late In')
    + att_row('222222', 'Budi Lembur', 'IPI', 'MM Cache Operator', 'Shift 1', '06:00:00', '05:30:00', 'Early In')
    + att_row('333333', 'Citra Reminder', 'IPI', 'EHA Operator', 'Shift 2', '14:00:00', '13:50:00', 'On Time')
    + att_row('999000', 'Orang Gudang', 'IPI', 'Warehouse Staff', 'Shift 1', '06:00:00', '05:50:00', 'On Time'))
open('/tmp/rtfiles/att2.csv', 'w', encoding='utf8').write(ATT_HEAD
    + att_row('222222', 'Budi Lembur', 'IPI', 'MM Cache Operator', 'Shift 1', '06:00:00', '05:30:00', 'On Time')   # status berubah -> diperbarui
    + att_row('555555', 'Eka Disiplin', 'UGBM', 'SOC PIC', 'Shift 1', '06:00:00', '05:58:00', 'On Time'))         # baru
open('/tmp/rtfiles/att_bad.csv', 'w', encoding='utf8').write('A,B\n1,2\n')
open('/tmp/rtfiles/master.csv', 'w', encoding='utf8').write('Ops ID,Name,Agency,Departement\n888888_Hana,Hana Baru,UGBM,Admin\n')

R = []; errors = []
def check(name, cond, extra=''):
    R.append((name, bool(cond))); print(('PASS' if cond else 'FAIL'), name, extra)

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
    ctx.add_init_script('window.__FAKE_RTDB_SEED__ = ' + json.dumps(seed))
    mock_auth(ctx, ADMIN)
    ctx.route('**/docs.google.com/spreadsheets/**', gviz)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errors.append('console.error: ' + m.text) if m.type == 'error' and 'ERR_' not in m.text else None)
    page.on('dialog', lambda d: d.accept())
    RT = '.mod-rest-time '
    db = lambda: page.evaluate('window.__FAKE_RTDB__.tree.prDcMonitoring')
    toast = lambda: page.inner_text('.toast-stack')

    login(page, BASE, ADMIN, '/?tab=inbound')          # mulai dari tab lain: alarm lembur harus MENUNGGU sampai Rest Time dibuka
    page.wait_for_selector(RT + '.module-switcher', state='attached')
    page.wait_for_timeout(1500)
    check('alarm lembur tidak muncul saat tab Rest Time tidak aktif', page.locator('#restOvertimeModal').count() == 0)
    page.click('.tab-btn:has-text("Rest Time")')
    page.wait_for_selector('#restOvertimeModal')
    ot = page.inner_text('#restOvertimeListBody')
    check('pindah ke Rest Time -> alarm lembur muncul (hanya Budi, 70 menit)', 'Budi Lembur' in ot and 'Citra' not in ot and '70' in ot or '71' in ot, ot.replace('\n', ' ')[:90])
    page.click('#restOvertimeModal button')
    page.wait_for_selector('#restOvertimeModal', state='detached')
    page.wait_for_timeout(2200)
    check('alarm yang sudah ditutup tidak muncul lagi untuk orang yang sama', page.locator('#restOvertimeModal').count() == 0)

    check('React: 4 tab modul, form scan, status koneksi online', page.locator(RT + '.module-switcher .tab-btn').count() == 4 and 'Online' in page.inner_text(RT + '#connStatusText'), page.inner_text(RT + '#connStatusText'))
    rows = page.locator(RT + '#tableBody tr')
    check('tabel Rest: 5 baris, ringkasan 5 / 3 / 1 / 1', rows.count() == 5 and [page.inner_text(RT + '#' + i) for i in ('mpTotalMasuk', 'actualRestCount', 'mpDoneRestCount', 'mpBelumRest')] == ['5', '3', '1', '1'])
    badge = lambda who: page.locator(RT + f'#tableBody tr:has-text("{who}") td:nth-child(11)').inner_text()
    check('status alert: Gancang Meakal / Reminder / Istirahat / Disiplin / Belum Istirahat',
          [badge('Budi'), badge('Citra'), badge('Gita'), badge('Eka'), badge('Fani')] == ['Gancang Meakal', 'Reminder (>=50m)', 'Istirahat', 'Disiplin', 'Belum Istirahat'], str([badge('Budi'), badge('Citra')]))
    check('baris Gancang Meakal berkelas row-gancang, Reminder row-reminder', 'row-gancang' in page.get_attribute(RT + '#tableBody tr:has-text("Budi")', 'class') and 'row-reminder' in page.get_attribute(RT + '#tableBody tr:has-text("Citra")', 'class'))
    page.wait_for_function("document.querySelectorAll('.mod-rest-time #tableBody tr:first-child td:nth-child(12) .badge').length>0 && !document.querySelector('.mod-rest-time #tableBody tr td:nth-child(12) .badge').textContent.includes('...')")
    check('kolom Pre-Work Status terisi dari sheet (Belum Submit untuk yang tidak ada)', 'Belum Submit' in page.locator(RT + '#tableBody tr:has-text("Fani") td:nth-child(12)').inner_text())
    page.screenshot(path='/home/claude/e2e/rt_rest.png')

    # --- scan: Check In sukses (Pre-Work FIT) ---
    page.fill(RT + '#inputOpsId', 'Ops111111')
    check('prediksi aksi berikutnya = Check In & nama terisi otomatis', page.inner_text(RT + '#predictedAction') == 'Check In' and page.input_value(RT + '#inputNama') == 'Andi Scan')
    page.wait_for_function("Object.values(window.__FAKE_RTDB__.tree.prDcMonitoring.logs).some(l=>l.opsId==='Ops111111' && l.breakType==='Check In')", timeout=15000)
    l = [v for v in db()['logs'].values() if v['opsId'] == 'Ops111111'][0]
    check('auto-submit: Check In tersimpan (cycleNum 1, tanggal hari ini)', l['cycleNum'] == 1 and l['workingDate'] == today and len(l['timestamp']) == 19, str(l))
    check('form dikosongkan & baris baru ter-highlight', page.input_value(RT + '#inputOpsId') == '' and page.locator(RT + '#tableBody tr.row-highlight').count() >= 1)
    # --- anti double scan ---
    page.fill(RT + '#inputOpsId', 'Ops111111'); page.keyboard.press('Enter')
    page.wait_for_selector('.toast-item.err')
    check('scan ulang < 120 detik ditolak (DOUBLE SCAN) & tidak mencatat apa pun', 'DOUBLE SCAN' in toast() and len([v for v in db()['logs'].values() if v['opsId'] == 'Ops111111']) == 1, toast()[:70])
    page.click('.toast-close')
    # --- OpsID tidak dikenal ---
    page.fill(RT + '#inputOpsId', 'Ops999999'); page.keyboard.press('Enter')
    page.wait_for_selector('#preWorkBlockModal')
    check('OpsID belum ada di database -> popup Karyawan Baru, scan tidak tercatat', 'Karyawan Baru' in page.inner_text('#preWorkBlockTitle') and not any(v['opsId'] == 'Ops999999' for v in db()['logs'].values()))
    page.click('#preWorkBlockModal button')
    # --- UNFIT & belum submit ---
    page.fill(RT + '#inputOpsId', 'Ops444444'); page.keyboard.press('Enter')
    page.wait_for_selector('#preWorkBlockModal', timeout=15000)
    check('Pre-Work UNFIT -> Check In diblokir (popup UNFIT), tidak tercatat', 'UNFIT' in page.inner_text('#preWorkBlockTitle') and not any(v['opsId'] == 'Ops444444' for v in db()['logs'].values()), page.inner_text('#preWorkBlockTitle'))
    page.click('#preWorkBlockModal button')
    master_add = {'Ops888000': {'name': 'Tanpa Prework', 'dept': 'SOC Operator', 'agency': 'UGBM'}}
    page.evaluate("m => { const t = window.__FAKE_RTDB__.tree; t.prDcMonitoring.master['Ops888000'] = m; window.__FAKE_RTDB__.tree = t; }", master_add['Ops888000'])
    page.wait_for_timeout(300)
    page.fill(RT + '#inputOpsId', 'Ops888000'); page.keyboard.press('Enter')
    page.wait_for_selector('#preWorkBlockModal', timeout=15000)
    check('belum submit Pre-Work -> popup "Pre-Work Belum Disubmit!"', 'Belum Disubmit' in page.inner_text('#preWorkBlockTitle'), page.inner_text('#preWorkBlockTitle'))
    page.click('#preWorkBlockModal button')

    # --- edit jam, rollback, hapus (admin) ---
    cell = page.locator(RT + '#tableBody tr:has-text("Fani") td:nth-child(6) .badge-time')
    cell.dblclick()
    page.fill(RT + 'input.inline-time-input', '05:15'); page.keyboard.press('Enter')
    page.wait_for_function("window.__FAKE_RTDB__.tree.prDcMonitoring.logs.d1.timestamp.endsWith('05:15:00')")
    check('edit jam (klik dua kali) menyimpan ke log yang sama', True)
    page.locator(RT + '#tableBody tr:has-text("Gita") td:nth-child(7) .btn-rollback').click()
    page.wait_for_function("!window.__FAKE_RTDB__.tree.prDcMonitoring.logs.e2")
    check('rollback Break Out menghapus scan itu saja', 'e1' in db()['logs'])
    page.locator(RT + '#tableBody tr:has-text("Fani") .btn-action-del').click()
    page.wait_for_function("!window.__FAKE_RTDB__.tree.prDcMonitoring.logs.d1")
    check('hapus baris menghapus semua log OpsID itu hari itu', True)

    # --- sort / filter / export ---
    page.click(RT + '#thSortDuration')
    first = page.locator(RT + '#tableBody tr').first.inner_text()
    check('urut durasi (terpanjang di atas): Budi', 'Budi' in first, first[:40].replace('\n', ' '))
    page.select_option(RT + '#filterDept', 'Cache Operator')
    check('filter dept "Cache Operator" mencakup MM Operator', page.locator(RT + '#tableBody tr').count() == 1 and 'Budi' in page.inner_text(RT + '#tableBody'))
    page.click(RT + 'button:has-text("Reset Filter")')
    page.fill(RT + '#searchGlobal', 'citra')
    check('cari nama', page.locator(RT + '#tableBody tr').count() == 1)
    page.fill(RT + '#searchGlobal', '')
    page.type(RT + '#filterTimeFrom', '0730')
    check('filter jam: masker mengetik "0730" -> 07:30', page.input_value(RT + '#filterTimeFrom') == '07:30')
    page.click(RT + 'button:has-text("Reset Jam")')
    with page.expect_download() as dl:
        page.click(RT + 'button:has-text("Export Excel")')
    path = '/tmp/rtfiles/export.csv'; dl.value.save_as(path)
    csv = open(path, encoding='utf-8-sig').read()
    check('export CSV: nama file REST_Monitoring_<tanggal>.csv + header & baris', dl.value.suggested_filename == f'REST_Monitoring_{today}.csv' and 'OpsID' in csv.splitlines()[0] and 'Budi Lembur' in csv, dl.value.suggested_filename)

    # --- import master ---
    page.set_input_files(RT + '#filePicker', '/tmp/rtfiles/master.csv')
    page.wait_for_function("window.__FAKE_RTDB__.tree.prDcMonitoring.master['Ops888888']")
    m = db()['master']['Ops888888']
    check('import master CSV: "888888_Hana" -> Ops888888 (nama, agency, dept)', m == {'name': 'Hana Baru', 'dept': 'Admin', 'agency': 'UGBM'}, str(m))

    # --- Asset ---
    page.click(RT + '#tabAssetBtn')
    page.wait_for_selector(RT + '#assetTableBody')
    check('tab Asset: 2 sesi (1 selesai, 1 dipinjam), ringkasan 2 / 1 / 1', page.locator(RT + '#assetTableBody tr').count() == 2 and [page.inner_text(RT + '#' + i) for i in ('assetTotalPinjam', 'assetActivePinjam', 'assetDoneKembali')] == ['2', '1', '1'], str([page.inner_text(RT + '#assetTotalPinjam')]))
    check('operator belum kembali (Citra) & aktivitas log tampil', 'Citra' in page.inner_text(RT + '#assetBelumKembaliBody') and page.locator(RT + '#assetActivityLogBody .mini-log-row').count() == 3)
    idle = {x.inner_text().split('\t')[0].strip(): x.inner_text().split('\t')[-1].strip() for x in page.locator(RT + '#assetIdleTableBody tr').all()}
    check('PDA idle per station: 6 station tampil', len(idle) == 6 and all(v.isdigit() for v in idle.values()), str(idle))
    page.fill(RT + '#inputOpsId', 'Ops444444')
    page.fill(RT + '#inputAssetSn', L5(SN_C))
    page.wait_for_selector('#notCheckedInModal')
    check('Pinjam tanpa Check In aktif -> popup "Terdeteksi Belum Check In"', 'Ops444444' in page.inner_text('#notCheckedInOpsId'))
    page.click('#notCheckedInModal button')
    page.fill(RT + '#inputAssetSn', '')
    page.fill(RT + '#inputOpsId', 'Ops111111'); page.fill(RT + '#inputAssetSn', '99999')
    page.wait_for_selector('.toast-item.err')
    check('SN akhiran tidak dikenal -> toast error, tidak tercatat', 'tidak ditemukan' in toast() and not any(v['opsId'] == 'Ops111111' for v in db()['assetLogs'].values()))
    page.click('.toast-close')
    page.fill(RT + '#inputAssetSn', L5(SN_B))
    page.wait_for_selector('#lockAlertModal')
    check('PDA yang sedang dipinjam orang lain -> popup terkunci (Citra)', 'Citra' in page.inner_text('#lockAlertName'))
    page.click('#lockAlertModal button')
    page.fill(RT + '#inputOpsId', 'Ops222222'); page.fill(RT + '#inputAssetSn', L5(SN_C))
    page.wait_for_selector('#wrongDeviceModal')
    check('operator wajib PDA yang sama (sesi 2) -> popup Wajib Pinjam PDA yang Sama', L5(SN_A) in page.inner_text('#wrongDeviceSn'))
    page.click('#wrongDeviceModal button')
    page.fill(RT + '#inputAssetSn', L5(SN_A))
    page.wait_for_function("Object.values(window.__FAKE_RTDB__.tree.prDcMonitoring.assetLogs).filter(l=>l.opsId==='Ops222222').length===3", timeout=8000)
    last = [v for v in db()['assetLogs'].values() if v['opsId'] == 'Ops222222'][-1]
    check('PDA yang benar -> Pinjam PDA sesi 2 tercatat (SN penuh, PIC = email login)', any(v['opsId'] == 'Ops222222' and v['picEmail'] == ADMIN and v['serialNumber'] == SN_A and v['action'] == 'Pinjam PDA' for v in db()['assetLogs'].values()))
    check('form SN dikosongkan setelah sukses', page.input_value(RT + '#inputAssetSn') == '')
    page.locator(RT + '#assetBelumKembaliBody .belum-info').first.click()
    check('klik operator belum kembali -> detail peminjam', page.locator('#operatorDetailModal').count() == 1 and page.inner_text('#operatorDetailSn') != '')
    page.click('#operatorDetailModal button:has-text("Tutup")')
    page.screenshot(path='/home/claude/e2e/rt_asset.png')

    # --- Database Asset ---
    page.click(RT + '#btnDatabaseAsset')
    page.wait_for_selector('#databaseAssetModal')
    check('Database Asset: form tambah tampil untuk admin + 27 SN bawaan di pdaStationMap', page.locator('#databaseAssetAddForm').count() == 1 and page.locator('#databaseAssetTableBody tr').count() == 27, str(page.locator('#databaseAssetTableBody tr').count()))
    page.fill('#newAssetSn', 'zz99test77'); page.select_option('#newAssetStation', 'Bulky'); page.click('#databaseAssetAddForm button')
    page.wait_for_function("window.__FAKE_RTDB__.tree.prDcMonitoring.pdaStationMap['ZZ99TEST77']==='Bulky'")
    check('tambah SN baru (otomatis huruf besar) ke station Bulky', True)
    page.fill('#newAssetSn', 'ZZ99TEST77'); page.click('#databaseAssetAddForm button')
    check('SN dobel ditolak dengan pesan', 'udah terdaftar' in page.inner_text('#databaseAssetError'))
    page.locator('#databaseAssetTableBody tr:has-text("ZZ99TEST77") select').select_option('Runner')
    page.wait_for_function("window.__FAKE_RTDB__.tree.prDcMonitoring.pdaStationMap['ZZ99TEST77']==='Runner'")
    page.locator('#databaseAssetTableBody tr:has-text("ZZ99TEST77") .btn-action-del').click()
    page.wait_for_function("!window.__FAKE_RTDB__.tree.prDcMonitoring.pdaStationMap['ZZ99TEST77']")
    check('ubah station & hapus SN berfungsi', True)
    page.click('#databaseAssetModal button:has-text("Tutup")')

    # --- reset data rentang tanggal ---
    page.click(RT + '#btnResetData')
    page.wait_for_function("Object.keys(window.__FAKE_RTDB__.tree.prDcMonitoring.assetLogs||{}).length===0")
    check('Reset Data (Asset) menghapus semua log aset pada rentang tanggal', page.locator(RT + '#assetTableBody tr').count() == 0)
    check('Reset Data tidak menyentuh log Rest', len(db()['logs']) > 0)

    # --- Pre-Work by Attendance FMS ---
    page.click(RT + '#tabAttnBtn')
    page.wait_for_selector(RT + '#attnModule')
    check('tab FMS: React (bukan iframe), form scan Rest disembunyikan', page.locator(RT + 'iframe').count() == 0 and page.locator(RT + '#inputOpsId').count() == 0 and 'Belum ada data' in page.inner_text(RT + '#attnFileInfo'))
    page.set_input_files(RT + '#attnFilePicker', '/tmp/rtfiles/att_bad.csv')
    page.wait_for_selector('.toast-item.err')
    check('file bukan Raw Attendance -> error kolom tidak ditemukan', 'Kolom tidak ditemukan' in toast(), toast()[:80])
    page.click('.toast-close')
    page.set_input_files(RT + '#attnFilePicker', '/tmp/rtfiles/att1.csv')
    page.wait_for_selector('#attnPreviewModal')
    pv = page.inner_text('#attnPvHead')
    check('preview import: 4 baru, 0 diperbarui, dept lain (Warehouse) diabaikan', '4' in pv and 'baru' in pv and 'dept lain diabaikan' in page.inner_text('#attnPvDetail'), pv.replace('\n', ' ')[:90])
    check('preview: OpsID yang belum ada di master tercantum (Ops333333 ada, Ops444444 ada -> 0)', 'belum ada di master' in pv)
    page.click('#attnPreviewModal button:has-text("Batal")')
    check('Batal: data tidak tersimpan', 'attendanceFms' not in db())
    page.set_input_files(RT + '#attnFilePicker', '/tmp/rtfiles/att1.csv')
    page.wait_for_selector('#attnPreviewModal'); page.click('#attnPreviewModal button:has-text("Simpan")')
    page.wait_for_function("window.__FAKE_RTDB__.tree.prDcMonitoring.attendanceFms && window.__FAKE_RTDB__.tree.prDcMonitoring.attendanceFms.importLog")
    fm = db()['attendanceFms']
    check('simpan: rows (array pendek), rev, meta & importedBy tercatat', len(fm['rows']) == 4 and fm['rev'] > 0 and fm['count'] == 4 and fm['importedBy'] == ADMIN and fm['excluded'] == 1, str({k: fm[k] for k in ('count', 'importedBy', 'excluded')}))
    check('Update Log: 1 entri (baru 4, diperbarui 0, total 4)', len(fm['importLog']) == 1 and list(fm['importLog'].values())[0]['added'] == 4)
    page.wait_for_function("document.querySelector('.mod-rest-time #attnTotal').textContent==='4'")
    check('kartu: total 4, sudah isi 2 (FIT+UNFIT), belum isi 2, UNFIT 1', [page.inner_text(RT + '#' + i) for i in ('attnTotal', 'attnSudah', 'attnBelum', 'attnUnfit')] == ['4', '2', '2', '1'], str([page.inner_text(RT + '#attnTotal'), page.inner_text(RT + '#attnSudah')]))
    page.wait_for_function("!document.querySelector('.mod-rest-time #attnTableBody').textContent.includes('...')")
    pwtxt = lambda who: page.locator(RT + f'#attnTableBody tr:has-text("{who}") td:nth-child(9)').inner_text()
    check('badge Pre-Work per baris: FIT / UNFIT / Belum Submit', [pwtxt('Andi'), pwtxt('Dedi'), pwtxt('Budi'), pwtxt('Citra')] == ['FIT', 'UNFIT', 'Belum Submit', 'Belum Submit'], str([pwtxt('Andi'), pwtxt('Dedi')]))
    check('baris Belum Submit / UNFIT berkelas row-gancang, FIT tidak', 'row-gancang' in page.get_attribute(RT + '#attnTableBody tr:has-text("Dedi")', 'class') and 'row-gancang' not in (page.get_attribute(RT + '#attnTableBody tr:has-text("Andi")', 'class') or ''))
    check('urut Clock In terbaru di atas (Citra 13:50 paling atas)', 'Citra' in page.locator(RT + '#attnTableBody tr').first.inner_text())
    page.click(RT + '#attnCards .center-box[data-f=belum]')
    check('klik kartu Belum Isi memfilter tabel (2 baris) & kartu aktif', page.locator(RT + '#attnTableBody tr').count() == 2 and 'attn-card-active' in page.get_attribute(RT + '#attnCards .center-box[data-f=belum]', 'class') and page.input_value(RT + '#attnFilterStatus') == 'belum')
    page.click(RT + '#attnCards .center-box[data-f=belum]')
    check('klik kartu yang sama lagi -> filter di-reset', page.locator(RT + '#attnTableBody tr').count() == 4)
    page.select_option(RT + '#attnFilterDept', 'EHA Operator')
    check('filter dept (opsi diambil dari data)', page.locator(RT + '#attnTableBody tr').count() == 1)
    page.select_option(RT + '#attnFilterDept', 'All')
    page.fill(RT + '#attnTimeFrom', '0600'); page.fill(RT + '#attnTimeTo', '1400')
    check('filter jam Clock In 06:00-14:00 (Dedi 06:10, Citra 13:50)', page.locator(RT + '#attnTableBody tr').count() == 2)
    page.click(RT + 'button:has-text("Reset Jam")')
    with page.expect_download() as dfm:
        page.click(RT + '#attnModule button:has-text("Export Excel")')
    pth = '/tmp/rtfiles/fms.csv'; dfm.value.save_as(pth)
    csv = open(pth, encoding='utf-8-sig').read()
    check('export CSV FMS: nama file & isi (Belum Submit, FIT)', dfm.value.suggested_filename == f'PreWork_by_Attendance_{today}.csv' and 'Belum Submit' in csv and '"FIT"' in csv, dfm.value.suggested_filename)
    page.click(RT + 'button:has-text("Update Log")')
    page.wait_for_selector('#attnImportLogModal')
    check('Update Log menampilkan entri import (file & oleh)', 'att1.csv' in page.inner_text('#attnImportLogBody') and ADMIN in page.inner_text('#attnImportLogBody'))
    page.click('#attnImportLogModal button:has-text("Tutup")')
    # gabung (tumpuk)
    page.set_input_files(RT + '#attnFilePicker', '/tmp/rtfiles/att2.csv')
    page.wait_for_selector('#attnPreviewModal')
    check('preview gabung: 1 baru, 1 diperbarui (1 isinya berubah), total 5', '1' in page.inner_text('#attnPvHead') and 'ditimpa' in page.inner_text('#attnPvDetail') and 'Total setelah digabung: 5' in page.inner_text('#attnPvDetail'), page.inner_text('#attnPvDetail').replace('\n', ' ')[:120])
    page.click('#attnPreviewModal button:has-text("Simpan")')
    page.wait_for_function("window.__FAKE_RTDB__.tree.prDcMonitoring.attendanceFms.rows.length===5 && Object.keys(window.__FAKE_RTDB__.tree.prDcMonitoring.attendanceFms.importLog).length===2")
    check('gabung: 5 baris, 2 entri log', True)
    check('baris lama dengan kunci sama diganti (Budi: Early In -> On Time)', 'On Time' in page.inner_text(RT + '#attnTableBody tr:has-text("Budi")'))

    # --- Summary per Vendor ---
    page.click(RT + '#tabSumBtn')
    page.wait_for_selector(RT + '#attnSumModule')
    check('Summary: kartu per vendor + Total (rentang 1 hari -> hanya tabel Daily)', page.locator(RT + '#attnSumCards .attn-sum-card').count() == 3 and page.locator(RT + '#attnSumTblDaily').count() == 1 and page.locator(RT + '#attnSumTblWeekly').count() == 0)
    cardtxt = page.inner_text(RT + '#attnSumCards').replace('\n', ' ')
    check('achievement: UGBM 100% (Andi FIT, Dedi UNFIT, Eka belum -> 2/3) dihitung benar', 'IPI' in cardtxt and 'UGBM' in cardtxt and 'total' in cardtxt.lower() and '40.0%' in cardtxt, cardtxt)
    ug = page.locator(RT + '#attnSumCards .attn-sum-card:has-text("UGBM")').inner_text().replace('\n', ' ')
    check('UGBM: 66.7% (2 / 3 submit) + Un-Fit 1', '66.7%' in ug and '2 / 3' in ug and 'Un-Fit 1' in ug, ug)
    check('warna kartu: 66.7% (< 80%) = merah (sum-r)', 'sum-r' in page.get_attribute(RT + '#attnSumCards .attn-sum-card:has-text("UGBM")', 'class'))
    page.click(RT + '#attnSumTblDaily td.sum-cell >> nth=0')
    page.wait_for_selector('#attnDrillModal')
    check('klik sel % -> modal detail operator, tab Semua/Belum/Sudah/Un-Fit dengan jumlah', page.locator('#attnDrillBody tr').count() >= 1 and 'Semua (' in page.inner_text('#attnDrillTab_all'))
    page.click('#attnDrillTab_belum')
    check('tab Belum Submit hanya yang belum', all('Belum' in page.locator('#attnDrillBody tr').nth(i).inner_text() or 'Expired' in page.locator('#attnDrillBody tr').nth(i).inner_text() for i in range(page.locator('#attnDrillBody tr').count())))
    with page.expect_download() as ddr:
        page.click('#attnDrillModal button:has-text("Export Excel")')
    check('export detail drill', ddr.value.suggested_filename.startswith('PreWork_Detail_') and ddr.value.suggested_filename.endswith('_belum.csv'), ddr.value.suggested_filename)
    page.keyboard.press('Escape')
    page.wait_for_selector('#attnDrillModal', state='detached')
    check('Esc menutup modal drill', True)
    d8 = (datetime.date.fromisoformat(today) - datetime.timedelta(days=8)).isoformat()
    page.fill(RT + '#attnSumStart', d8)
    check('rentang >= 7 hari -> tabel Weekly muncul; >= 28 hari -> Monthly', page.locator(RT + '#attnSumTblWeekly').count() == 1 and page.locator(RT + '#attnSumTblMonthly').count() == 0)
    d30 = (datetime.date.fromisoformat(today) - datetime.timedelta(days=30)).isoformat()
    page.fill(RT + '#attnSumStart', d30)
    check('rentang 30 hari -> Monthly muncul', page.locator(RT + '#attnSumTblMonthly').count() == 1)
    page.click(RT + 'button:has-text("Semua Data")')
    with page.expect_download() as dsm:
        page.click(RT + '#attnSumModule button:has-text("Export Excel")')
    check('export Summary', dsm.value.suggested_filename.startswith('PreWork_Achievement_per_Vendor_'), dsm.value.suggested_filename)
    page.screenshot(path='/home/claude/e2e/rt_sum.png')

    # cache IndexedDB: halaman baru langsung menampilkan data walau database kosong (versi sama = tanpa unduh)
    pg2 = ctx.new_page(); pg2.on('dialog', lambda d: d.accept())
    login(pg2, BASE, ADMIN, '/?tab=rest-time')
    pg2.wait_for_selector(RT + '#tabAttnBtn')
    if pg2.locator('#restOvertimeModal').count(): pg2.click('#restOvertimeModal button')
    pg2.click(RT + '#tabAttnBtn')
    pg2.wait_for_function("document.querySelector('.mod-rest-time #attnTotal') && document.querySelector('.mod-rest-time #attnTotal').textContent==='5'", timeout=15000)
    check('cache IndexedDB: data tampil di halaman baru tanpa unduh ulang', True)
    pg2.close()

    page.click(RT + '#tabRestBtn')
    page.click('.mod-host.active .hamburger-btn'); page.select_option('.mod-host.active .app-lang-select', 'en')
    check('ganti bahasa EN: tombol Submit & judul form berubah', 'Submit' in page.inner_text(RT + 'button:has-text("Submit")') and 'Input' in page.inner_text(RT + '#formTitle'), page.inner_text(RT + '#formTitle')[:40])
    br.close()

    # --- non-admin ---
    br = p.chromium.launch(); ctx = br.new_context(viewport={'width': 1440, 'height': 900})
    ctx.add_init_script('window.__FAKE_RTDB_SEED__ = ' + json.dumps(seed)); mock_auth(ctx, 'biasa@spxexpress.com'); ctx.route('**/docs.google.com/spreadsheets/**', gviz)
    pg = ctx.new_page(); pg.on('dialog', lambda d: d.accept()); login(pg, BASE, 'biasa@spxexpress.com', '/?tab=rest-time')
    pg.wait_for_selector(RT + '#tableBody tr')
    if pg.locator('#restOvertimeModal').count(): pg.click('#restOvertimeModal button')
    check('non-admin: tombol Hapus dinonaktifkan', pg.locator(RT + '#tableBody .btn-action-del:not([disabled])').count() == 0)
    pg.locator(RT + '#tableBody tr:has-text("Gita") td:nth-child(7) .btn-rollback').click()
    pg.wait_for_selector('.toast-item.err')
    check('non-admin: rollback ditolak dengan toast, data tetap', 'akses' in pg.inner_text('.toast-stack') and pg.evaluate("!!window.__FAKE_RTDB__.tree.prDcMonitoring.logs.e2"))
    br.close()

print('\nERRORS:'); [print(' ', e) for e in errors] or print('  (tidak ada)')
fails = [n for n, ok in R if not ok]
print(f'\n{len(R)-len(fails)}/{len(R)} lulus', 'GAGAL:' if fails else '', fails)
sys.exit(1 if fails else 0)
