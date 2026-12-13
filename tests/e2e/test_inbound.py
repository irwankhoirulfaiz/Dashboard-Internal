import json, base64, time, csv, io, datetime, sys
from playwright.sync_api import sync_playwright

def b64(o): return base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
now=int(time.time())
EMAIL='tester.satu@spxexpress.com'
JWT=b64({'alg':'none','typ':'JWT'})+'.'+b64({'iss':'https://securetoken.google.com/x','aud':'x','auth_time':now,'user_id':'u1','sub':'u1','iat':now,'exp':now+3600,'email':EMAIL,'firebase':{'identities':{},'sign_in_provider':'password'}})+'.sig'
USER={'localId':'u1','email':EMAIL,'emailVerified':True,'passwordHash':'x','providerUserInfo':[],'validSince':str(now),'lastLoginAt':str(now*1000),'createdAt':str(now*1000)}

# fixture sheet (kolom A..AC)
today=datetime.date.today()
def mk(i,vendor,status,shift,day,hh):
    r=['']*29
    d=datetime.date(today.year,today.month,day)
    r[0]=d.strftime('%d/%m/%Y'); r[1]=f'LT{1000+i}'; r[3]='Sea' if i%2 else 'Air'; r[4]=f'JKT-PKY{i}'; r[5]=str(10+i); r[6]=str(1000*i+250)
    r[7]=f'KH{i}AB'; r[8]=f'Driver {i}'; r[10]=vendor
    r[12]=f'{day:02d}/{today.month:02d}/{today.year} {max(hh-1,0):02d}:00'
    r[15]=f'{day:02d}/{today.month:02d}/{today.year} {hh:02d}:15'
    r[16]=d.strftime('%d-%b-%Y'); r[18]=status
    r[23]='0:15' if i%3 else '0:40'; r[24]='1:10' if i%3 else '1:30'; r[25]='1:25' if i%3 else '2:10'
    r[26]=shift; r[27]='Lead A' if i%2 else 'Lead B'; r[28]='TL X'
    return r
hdr=['Date Input','LT','x','Trip Type','Route','TO','Parcel','Nopol','Driver','x','Vendor']+['c']*4+['ATA']+['Date Arr','x','Status']+['c']*4+['Dur Unload','Dur FU','Dur Finish','Shift','Shift Lead','Team Lead']
hdr[12]='STA'; hdr[15]='ATA'
rows=[mk(1,'Vendor Alpha','Early','Shift 1',2,6),mk(2,'Vendor Alpha','Ontime','Shift 1',3,7),mk(3,'Vendor Beta','Late','Shift 2',3,14),
      mk(4,'Vendor Beta','Late','Shift 2',5,15),mk(5,'Vendor Gamma','Ontime','Shift 3',6,22),mk(6,'Vendor Alpha','Early','Shift 1',7,8)]
buf=io.StringIO(); w=csv.writer(buf); w.writerow(hdr); [w.writerow(r) for r in rows]
CSV=buf.getvalue()

errors=[]; results=[]
def check(name,cond,extra=''):
    results.append((name,bool(cond))); print(('PASS' if cond else 'FAIL'),name,extra)

with sync_playwright() as p:
    br=p.chromium.launch()
    ctx=br.new_context(viewport={'width':1280,'height':800},accept_downloads=True)
    page=ctx.new_page()
    page.on('pageerror',lambda e:errors.append('pageerror: '+str(e)))
    page.on('console',lambda m: errors.append('console.'+m.type+': '+m.text) if m.type=='error' else None)

    def fb(route):
        u=route.request.url
        if 'signInWithPassword' in u: route.fulfill(json={'idToken':JWT,'refreshToken':'r','expiresIn':'3600','localId':'u1','email':EMAIL,'registered':True})
        elif 'accounts:lookup' in u: route.fulfill(json={'users':[USER]})
        elif 'securetoken' in u: route.fulfill(json={'id_token':JWT,'refresh_token':'r','expires_in':'3600','user_id':'u1'})
        else: route.fulfill(json={})
    ctx.route('**/identitytoolkit.googleapis.com/**',fb)
    ctx.route('**/securetoken.googleapis.com/**',fb)
    ctx.route('**docs.google.com/**',lambda r:r.fulfill(body=CSV,content_type='text/csv'))
    # legacy iframes & CDN tidak relevan di tes ini
    ctx.route('**/*.firebasedatabase.app/**',lambda r:r.abort())
    ctx.route('**/legacy/**',lambda r:r.fulfill(body='<html><body>legacy stub</body></html>',content_type='text/html'))
    ctx.route('**fonts.g**',lambda r:r.abort())

    page.goto('http://localhost:4173/?tab=inbound')
    page.wait_for_url('**/login?redirect=*')
    check('belum login -> redirect ke /login membawa ?redirect', 'redirect=%2F%3Ftab%3Dinbound' in page.url, page.url)
    page.fill('input[type=email]',EMAIL); page.fill('input[type=password]','rahasia123')
    page.click('button.login-btn')
    page.wait_for_selector('.welcome-greeting',timeout=8000)
    check('welcome screen tampil dgn nama', 'Tester Satu' in page.inner_text('.welcome-greeting'), page.inner_text('.welcome-greeting'))
    page.wait_for_selector('.mod-inbound .container',timeout=15000)
    page.wait_for_selector('.welcome-greeting',state='detached',timeout=15000)
    check('URL kembali ke /?tab=inbound', page.url.endswith('/?tab=inbound'), page.url)
    check('tab Inbound aktif', 'active' in (page.get_attribute('.tab-btn:has-text("Inbound")','class') or ''))
    page.wait_for_function("document.querySelector('#sumLast').textContent !== '-'",timeout=10000)

    kpi=page.inner_text('.forecast-grid')
    print(kpi.replace('\n',' | '))
    check('KPI Total Trip = 6', page.locator('.sum-k').first.inner_text().split('\n')[1].strip()=='6')
    check('KPI Late = 2', page.locator('.sum-k.a-red .forecast-value').inner_text().strip()=='2')
    check('rekap vendor: 3 vendor + TOTAL', page.locator('.sum-sec:has(h3:has-text("Rekap Performance Vendor")) tbody tr').count()==4)
    check('tabel Data Lengkap 6 baris', page.locator('#sumDetailBody tr').count()==6)
    check('line chart SVG ada', page.locator('.sumln-body svg').count()==1)
    check('bar chart trend ada', page.locator('.sum-plot .sum-col').count()>=4)

    # klik KPI Late -> filter status
    page.click('.sum-k.a-red')
    check('klik KPI Late memfilter detail jadi 2 baris', page.locator('#sumDetailBody tr').count()==2)
    page.click('.sum-k.a-red')
    check('klik lagi menghapus filter', page.locator('#sumDetailBody tr').count()==6)

    # filter vendor
    page.select_option('.projection-filter-bar select >> nth=0','Vendor Beta')
    check('filter vendor Beta -> 2 baris', page.locator('#sumDetailBody tr').count()==2)
    page.click('.mod-inbound >> text=Reset Filter')
    check('reset filter -> 6 baris', page.locator('#sumDetailBody tr').count()==6)

    # freeze columns
    page.wait_for_timeout(500)
    check('freeze kolom: style sumFreezeStyle terpasang', page.locator('style#sumFreezeStyle').count()==1)
    pos=page.evaluate("getComputedStyle(document.querySelector('#sumDetailBody td')).position")
    check('sel kolom pertama sticky', pos=='sticky', pos)

    page.screenshot(path='/home/claude/e2e/inbound.png')

    # sidebar
    page.click('.mod-host.active .hamburger-btn')
    check('sidebar terbuka', 'open' in page.get_attribute('.mod-host.active .app-sidebar','class'))
    box=page.locator('.mod-host.active .app-sidebar').bounding_box()
    check('sidebar mulai di bawah topnav (bukan nutup topnav)', box['y']>=30, str(box))
    page.click('.mod-host.active .app-sidebar-group-label[data-group=Productivity]')
    check('grup sidebar bisa dibuka', 'collapsed' not in page.get_attribute('.mod-host.active .app-sidebar-group[data-group-body=Productivity]','class'))
    page.select_option('.mod-host.active .app-lang-select','en')
    check('ganti bahasa -> label sidebar Inggris', 'language' in page.inner_text('.mod-host.active .app-sidebar-lang label').lower(), page.inner_text('.mod-host.active .app-sidebar-lang label'))
    check('bahasa tersimpan di localStorage', page.evaluate("localStorage.getItem('pkydcAppLang')")=='en')
    page.screenshot(path='/home/claude/e2e/sidebar.png')
    page.keyboard.press('Escape')
    check('ESC menutup sidebar', 'open' not in page.get_attribute('.mod-host.active .app-sidebar','class'))

    # papan saran
    page.click('.mod-host.active .hamburger-btn'); page.click('.mod-host.active .app-sidebar-feedback-btn')
    check('papan saran terbuka', 'open' in page.get_attribute('.mod-host.active .fb-board-backdrop','class'))
    page.click('.mod-host.active .fb-board-submit-btn')
    page.wait_for_selector('.toast-item.err')
    check('submit tanpa pilih modul/kategori -> toast error', True, page.inner_text('.toast-item.err'))
    page.keyboard.press('Escape')

    # export pdf
    page.click('text=Export PDF')
    page.wait_for_selector('#expModal.open')
    check('modal export terbuka, 6 baris preview', page.locator('#expModal tbody tr').count()==6)
    page.click('#expStatusSeg button:has-text("Late")')
    check('pilih status Late -> preview 2 baris', page.locator('#expModal tbody tr').count()==2)
    with page.expect_download(timeout=20000) as dl:
        page.click('#expGo')
    fn=dl.value.suggested_filename
    check('PDF terunduh', fn.endswith('.pdf') and 'Late' in fn, fn)
    dl.value.save_as('/home/claude/e2e/out.pdf')
    page.wait_for_selector('#expModal:not(.open)',state='attached')
    check('modal export menutup setelah download', 'open' not in (page.get_attribute('#expModal','class') or ''))

    # pindah ke tab lain lewat sidebar -> sidebar tertutup & tab berganti
    page.click('.mod-host.active .hamburger-btn'); page.click('.mod-host.active .app-sidebar-group-label[data-group=Productivity]')
    page.click('.mod-host.active .app-sidebar-link:has-text("Rest Time")')
    page.wait_for_function("document.querySelector('.tab-btn.active')?.textContent.includes('Rest Time')")
    check('navigasi sidebar -> pindah ke tab Rest Time', True)
    page.click('.tab-btn:has-text("Inbound")')
    check('kembali ke Inbound: data tetap (tidak reload)', page.locator('#sumDetailBody tr').count()==6)

    # logout
    page.click('.logout-btn'); page.wait_for_url('**/login**')
    check('logout -> /login', '/login' in page.url)
    br.close()

print('\nERRORS:'); [print(' ',e) for e in errors] or print('  (tidak ada)')
fails=[n for n,ok in results if not ok]
print(f'\n{len(results)-len(fails)}/{len(results)} lulus', 'GAGAL:' if fails else '', fails)
sys.exit(1 if fails else 0)
