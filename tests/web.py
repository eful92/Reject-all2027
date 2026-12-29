"""Tes aplikasi React. Jalankan `npm run build && npm run preview -- --port 4173` di web/, lalu: python3 tests/web.py
Set ONLINE=1 bila build memakai VITE_API_URL=/api dan server API jalan di :8787 dengan database kosong."""
import base64, json, os, pathlib, tempfile
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('BASE', 'http://localhost:4173/')
ONLINE = os.environ.get('ONLINE') == '1'
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
LAMA = {'id': 1, 'tgl': '2026-12-01', 'asal': 'Produksi', 'plant': 'Plant Cibitung', 'pic': 'Nama PIC Cbt', 'jenis': 'Pipa Standart', 'item': 'ITEM LAMA',
        'defect': 'Basah', 'kategori': 'Handling Muat', 'qty': '3', 'total': '300.000', 'tonase': '0,015', 'oleh': 'Nama PIC Cbt', 'status': 'Menunggu SPV',
        'foto64': 'data:image/png;base64,' + base64.b64encode(PNG).decode()}


def ke(pg, k):
    """Buka langkah k: sudah tampil, atau ketuk jawabannya di atas."""
    langkah = pg.locator(f'#p0 [data-s="{k}"]')
    chip = pg.locator(f'.jawaban button[data-k="{k}"]')
    expect(langkah.or_(chip).first).to_be_visible()
    if not langkah.count():
        chip.click()


def jawab(pg, k, teks=None):
    ke(pg, k)
    buka = pg.locator(f'#v-{k} button.fld')
    if buka.count():
        buka.click()
    pilihan = pg.locator('.pilih .isi button' if buka.count() else f'#v-{k} .seg button')
    (pilihan.filter(has_text=teks) if teks else pilihan).first.click()
    if pg.locator('.pilih').count():
        pg.locator('.pilih .tutup').click()


def isi(pg):
    jawab(pg, 'asal', 'Produksi')
    jawab(pg, 'jenis', 'Pipa Standart')
    if pg.locator('#p0 [data-s="sub"]').count():
        jawab(pg, 'sub')
    jawab(pg, 'item')
    jawab(pg, 'defect')
    expect(pg.locator('#v-kategori')).to_have_count(0)  # Produksi: kategori otomatis
    jawab(pg, 'warna')


def cek_defect(pg):
    # layar pilih defect: semua defect terjangkau tanpa mengetik, cari per kata, terpilih tampil di bawah
    pg.locator('#v-defect .fld').click()
    d = pg.locator('.pilihdefect')
    n = int(d.locator('input').get_attribute('placeholder').split()[2])
    assert n > 60 and len(set(d.locator('section .isi button, .isi section button').all_inner_texts())) == n
    d.locator('.grupdefect button', has_text='Uji lab').click()
    expect(d.locator('.isi button')).to_have_count(6)
    d.locator('input').fill('hilang stempel')
    expect(d.locator('.isi button')).to_have_text(['Stempel Sebagian Hilang', 'Stempel Hilang'])
    d.locator('.isi button').last.click()
    expect(d.locator('.tutup')).to_have_text('Selesai (2)')
    d.get_by_role('button', name='Hapus Stempel Hilang').click()
    d.locator('.tutup').click()
    expect(pg.locator('#v-defect .seg .on')).to_have_count(1)


def tab(pg, nama):
    pg.locator('nav button', has_text=nama).click()


def setel(pg, nama):
    # menu Setting: di HP kembali dulu ke daftar menu
    if pg.locator('.kembali').is_visible():
        pg.locator('.kembali').click()
    pg.locator(f'.menuset button[aria-label="{nama}"]').click()
    expect(pg.locator('.kepalaset h2')).to_have_text(nama)


def ubah(pg, nama):
    # baris di HP diringkas: ketuk untuk mengubah
    pg.locator('#mf .brs', has_text=nama).first.click()
    return pg.locator('#mf .tr:not(.brs)')


with sync_playwright() as p:
    b = p.chromium.launch()
    errs = []

    def buka(seed=None):
        ctx = b.new_context(viewport={'width': 390, 'height': 800})
        ctx.add_init_script('if(!localStorage.getItem("bentukData"))localStorage.setItem("bentukData","tabel")')  # alur utama diuji lewat tabel; kartu diuji terpisah
        if seed:
            ctx.add_init_script('if(!localStorage.getItem("rj_data"))localStorage.setItem("rj_data",%s)' % json.dumps(json.dumps(seed)))
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        if os.environ.get('DEBUG'):
            pg.on('response', lambda r: '/api/' in r.url and print('NET', r.request.method, r.url, r.status))
            pg.on('console', lambda m: print('CONSOLE', m.text))
        pg.goto(BASE)
        return ctx, pg

    def masuk(pg, nama, sandi=None):
        if not ONLINE:
            expect(pg.locator('nav')).to_be_attached()
            if pg.locator('nav button', has_text='Akun').count():  # HP: lembar akun
                tab(pg, 'Akun')
            pg.select_option('#akun', nama)
            expect(pg.locator('dialog.akun')).to_have_count(0)
            return
        if pg.locator('nav').count():
            tab(pg, 'Akun')
            pg.click('button#akun')
        if nama in ('Admin', 'Manager', 'Teknisi'):
            pg.get_by_role('button', name='Masuk sebagai Admin, Manager, atau Teknisi').click()
            pg.fill('#nama', nama)
            pg.fill('#password', sandi or 'sandi-uji-123')
            pg.click('.login .go')
        else:  # pilih plant (diingat), nama, lalu PIN
            expect(pg.locator('.masuk h2')).to_be_visible()
            if pg.locator('.pilihan1').count():
                pg.locator('.pilihan1 button', has_text='Lemah Abang' if nama.endswith(('LA', 'Lemah Abang')) else 'Cibitung').click()
            pg.locator('.orang button', has_text=nama).click()
            for angka in sandi or '482':
                pg.locator('.tombolpin').get_by_role('button', name=angka, exact=True).click()
        expect(pg.locator('nav button', has_text='Akun')).to_be_visible()

    ctx, pg = buka(seed=[LAMA])
    if ONLINE:
        expect(pg.locator('.masuk')).to_contain_text('Belum ada PIC atau SPV')
        if os.environ.get('MULAI'):  # server tanpa ADMIN_PASSWORD: sandi Admin dibuat lewat tautan sekali pakai
            pg.evaluate('k => { location.hash = "mulai=" + k }', os.environ['MULAI'])
            pg.fill('#baru', 'rahasia-admin')
            pg.fill('#ulang', 'rahasia-admim')
            pg.click('.login .go')
            expect(pg.locator('.err')).to_contain_text('belum sama')
            pg.fill('#ulang', 'rahasia-admin')
            pg.click('.login .go')
            expect(pg.locator('nav button', has_text='Akun')).to_be_visible()
            assert '#' not in pg.url, pg.url
            assert pg.request.post(BASE + 'api/mulai', data={'kode': os.environ['MULAI'], 'baru': 'sandi-kedua'}).status == 400
        else:
            masuk(pg, 'Admin', 'rahasia-admin')
        pg.get_by_role('button', name='Unggah data lama di HP ini').click()
        expect(pg.locator('#toast')).to_contain_text('1 data lama')
        tab(pg, 'Setting')
        setel(pg, 'User & PIN')
        expect(pg.locator('#mf')).to_contain_text('belum ada sandi): Nama PIC Cbt')
        for nama in ('Nama PIC Cbt', 'SPV Cibitung'):
            pg.select_option('select[aria-label=User]', nama)
            pg.fill('input[aria-label="PIN baru"]', '11')
            expect(pg.get_by_role('button', name='Simpan PIN')).to_be_disabled()
            pg.fill('input[aria-label="PIN baru"]', '482')
            pg.get_by_role('button', name='Simpan PIN').click()
            expect(pg.locator('#pesansandi')).to_contain_text('PIN disimpan untuk ' + nama)
        # sisanya dibuatkan sekaligus, tampil sekali
        pg.get_by_role('button', name='Buat PIN untuk 3 orang').click()
        expect(pg.locator('.pinbaru tbody tr')).to_have_count(3)
        with pg.expect_download() as d:
            pg.locator('.pinbaru').get_by_role('button', name='Unduh Excel').click()
        assert d.value.suggested_filename == 'pin-user.xlsx'

    # PIC: data lama ikut pindah, validasi isian, simpan dengan foto
    masuk(pg, 'Nama PIC Cbt')
    tab(pg, 'Data')
    expect(pg.locator('tr[data-s]')).to_have_count(1)
    expect(pg.locator('tr[data-s]')).to_contain_text('ITEM LAMA')
    pg.locator('tr[data-s] button.rinci').first.click()
    expect(pg.locator('.detail img')).to_have_count(1)
    pg.locator('.detail .hd button').click()
    tab(pg, 'Input')
    pg.click('.save')
    expect(pg.locator('#msg')).to_contain_text('Lengkapi')
    isi(pg)
    cek_defect(pg)
    pg.fill('#qty', '1.5')
    pg.click('.save')
    expect(pg.locator('#msg')).to_contain_text('Qty')
    pg.fill('#qty', '2')
    pg.set_input_files('#foto', files=[{'name': 'a.png', 'mimeType': 'image/png', 'buffer': PNG}])
    expect(pg.locator('#prev')).to_be_visible()
    pg.set_input_files('#galeri', files=[{'name': 'b.png', 'mimeType': 'image/png', 'buffer': PNG}])
    expect(pg.locator('#prev')).to_be_visible()
    expect(pg.locator('#total')).to_have_count(0)  # harga tidak ditampilkan di form
    pg.click('.save')
    expect(pg.locator('#toast')).to_contain_text('tersimpan')
    tab(pg, 'Data')
    expect(pg.locator('tr[data-s]')).to_have_count(2)

    # Offline setelah service worker aktif: aplikasi terbuka dan bisa menyimpan
    pg.evaluate('navigator.serviceWorker.ready.then(()=>1)')
    pg.reload()
    ctx.set_offline(True)
    pg.reload()
    tab(pg, 'Input')
    isi(pg)
    pg.click('.save')
    expect(pg.locator('#toast')).to_contain_text('tersimpan')
    tab(pg, 'Data')
    expect(pg.locator('tr[data-s]')).to_have_count(3)
    if ONLINE:
        expect(pg.locator('.sync')).to_contain_text('menunggu')
    ctx.set_offline(False)
    if ONLINE:
        pg.evaluate('dispatchEvent(new Event("online"))')
        expect(pg.locator('.sync')).to_have_count(0, timeout=40000)

    # Scan fitting: BoxID|Article, nama item dari master (article + jenis sama)
    tab(pg, 'Input')
    jawab(pg, 'jenis', __import__('re').compile('^Fitting$'))
    for kode, box, art, item in (('BOX1|CONTOH-CBT', 'BOX1', 'CONTOH-CBT', 'CONTOH Fitting CBT'), ('BOX2 | CONTOH-LA', 'BOX2', 'CONTOH-LA', 'CONTOH Fitting LA')):
        pg.fill('#scan', kode)
        pg.press('#scan', 'Enter')
        ke(pg, 'item')
        expect(pg.locator('#boxid')).to_have_value(box)
        expect(pg.locator('#artikel')).to_have_value(art)
        expect(pg.locator('#v-item .fld')).to_contain_text(item)
        expect(pg.locator('#harga')).to_have_count(0)
    # relasi item → article: pilih item lain secara manual, barcode lama dilepas
    jawab(pg, 'item', 'CONTOH Fitting CBT')
    ke(pg, 'item')
    expect(pg.locator('#artikel')).to_have_value('CONTOH-CBT')
    expect(pg.locator('#scan')).to_have_value('')
    expect(pg.locator('#boxid')).to_have_value('')
    # hierarki: Jenis item = kelompok, Sub kategori = HDPE, Kelox, dst.
    def pilih(field, teks=None):
        ke(pg, field)
        if pg.locator(f'#v-{field} .fld').count():
            pg.locator(f'#v-{field} .fld').click()
            isi_opsi = pg.locator('.pilih .isi button').all_text_contents()
            pg.locator('.pilih .tutup').click()
        else:
            isi_opsi = pg.locator(f'#v-{field} .seg button').all_text_contents()
        isi_opsi = [x.strip() for x in isi_opsi]
        if teks:
            jawab(pg, field, teks)
        return isi_opsi

    def cari_item(kata):
        pg.locator('#v-item .fld').click()
        cari = pg.locator('.pilih input[aria-label="Cari"]')
        if cari.count():
            cari.fill(kata)
        expect(pg.locator('.pilih .isi button').filter(has_text=kata)).to_have_count(0)
        pg.locator('.pilih .tutup').click()

    jenis = pilih('jenis')
    assert 'Pipa Standart' in jenis and 'Pipa Retail' not in jenis, jenis
    pilih('jenis', 'Pipa Project')
    assert {'HDPE', 'Kelox', 'Pipa PPR', 'SAFE', 'JACKING'} <= set(pilih('sub'))
    pilih('sub', 'Kelox')
    cari_item('UJI PROTEC')  # fitting Kelox tidak ada di Pipa Project
    pilih('jenis', __import__('re').compile('^Fitting$'))
    assert {'Fitting Lokal', 'Fitting Import', 'Fitting PPR', 'PPSU', 'Kelox'} <= set(pilih('sub'))
    pilih('sub', 'Kelox')
    cari_item('MULTILAYER')  # pipa Kelox tidak ada di Fitting
    pilih('sub', 'Fitting Lokal')
    pg.fill('#scan', 'BOX3|TIDAK-ADA')
    pg.press('#scan', 'Enter')
    expect(pg.locator('#msg')).to_contain_text('belum ada di Master item')

    # SPV: di mode online pakai HP lain
    if ONLINE:
        ctx, pg = buka()
    masuk(pg, 'SPV Cibitung')
    expect(pg.locator('tr[data-s]')).to_have_count(3)
    # tanpa validasi: data lama pun langsung sah; SPV bisa mengedit dan menghapus
    expect(pg.locator('tr[data-s="Tervalidasi"]')).to_have_count(3)
    pg.locator('tr[data-s]', has_text='ITEM LAMA').click()
    expect(pg.locator('.detail .act')).to_have_count(0)
    pg.locator('.detail .aksi').get_by_role('button', name='Edit').click()
    pg.locator('dialog.edit').get_by_role('button', name='Simpan perubahan').click()
    expect(pg.locator('dialog.edit:not(.detail)')).to_have_count(0)
    expect(pg.locator('tr[data-s="Tervalidasi"]')).to_have_count(3)
    pg.locator('.detail .aksi').get_by_role('button', name='Hapus').click()
    pg.locator('.detail .aksi').get_by_role('button', name='Batal').click()
    pg.locator('.detail .hd button').click()
    expect(pg.locator('tr[data-s]')).to_have_count(3)
    pg.fill('#q', 'item lama')
    expect(pg.locator('tr[data-s]')).to_have_count(1)
    pg.fill('#q', '')
    pg.locator('summary', has_text='Ekspor CSV').click()
    expect(pg.locator('#csv')).to_have_value(__import__('re').compile('ITEM LAMA'))

    # Admin: tidak ada tombol validasi, master, baris kosong tidak tersimpan, dashboard
    masuk(pg, 'Admin', 'rahasia-admin')
    expect(pg.locator('tr[data-s]')).to_have_count(3)
    pg.locator('tr[data-s]').first.click()
    expect(pg.locator('.detail .aksi')).to_be_visible()
    expect(pg.locator('.detail')).not_to_contain_text('Validasi')
    pg.locator('.detail .hd button').click()
    tab(pg, 'Setting')
    for nama in ('Update massal', 'Google Sheet', 'Coretan', 'Item', 'Defect & handling', 'User & PIN', 'Rak', 'Jenis item'):
        setel(pg, nama)
    setel(pg, 'Coretan')
    n = pg.locator('.kata').count()
    expect(pg.locator('.ketik .go')).to_be_disabled()
    pg.fill('.ketik textarea', 'ungu, Jingga,, Ungu')
    pg.locator('.ketik .go').click()
    expect(pg.locator('.kata')).to_have_count(n + 2)
    pg.click('#save')
    expect(pg.locator('#sm')).to_contain_text('tersimpan')
    setel(pg, 'Rak')
    setel(pg, 'Coretan')
    expect(pg.locator('.kata')).to_have_count(n + 2)
    pg.get_by_role('button', name='Hapus Ungu').click()
    pg.get_by_role('button', name='Batalkan').click()
    expect(pg.locator('.kata')).to_have_count(n + 2)
    expect(pg.locator('#save')).to_have_count(0)
    tab(pg, 'Dashboard')
    dash = pg.frame_locator('#dash')
    expect(dash.locator('#rowinfo')).to_have_text('3 dari 3 baris')
    expect(dash.locator('#tigaQty')).to_have_text('6')  # batang: 3 (data lama) + 2 + 1
    expect(dash.locator('#content')).to_contain_text('Reject per Lokasi')
    expect(dash.locator('#content')).to_contain_text('Reject per Lokasi')
    assert pg.evaluate('document.documentElement.scrollWidth') <= 390
    assert dash.locator('body').evaluate('b => b.scrollWidth <= innerWidth + 1'), 'dashboard melebar di HP'

    # Pindah tab tidak memuat ulang: filter di Data dan dashboard tetap ada
    tab(pg, 'Data')
    pg.fill('#q', 'item lama')
    tab(pg, 'Dashboard')
    tab(pg, 'Data')
    expect(pg.locator('#q')).to_have_value('item lama')
    pg.fill('#q', '')
    expect(pg.locator('#dash')).to_have_count(1)
    tab(pg, 'Dashboard')

    # File cadangan dari form lama bisa dipulihkan, dua kali tidak menggandakan
    cadangan = pathlib.Path(tempfile.mkdtemp()) / 'c.json'
    cadangan.write_text(json.dumps({'rj_data': [dict(LAMA, id=99, item='DARI CADANGAN')]}))
    tab(pg, 'Data')
    pg.locator('summary', has_text='pulihkan').click()
    with pg.expect_download() as unduhan:
        pg.locator('button', has_text='Unduh cadangan').click()
    cad = json.loads(pathlib.Path(unduhan.value.path()).read_text())
    assert cad["rj_master2"] and cad["rj_data"] and not [r for r in cad["rj_data"] if r["uid"].startswith("dummy-")]
    for harap in ('1 temuan', '0 temuan'):
        pg.set_input_files('input[aria-label="File cadangan"]', str(cadangan))
        expect(pg.get_by_text(harap + ' dipulihkan')).to_be_visible()
        if ONLINE:  # langsung terunggah, tanpa langkah kedua
            expect(pg.get_by_text(harap[0] + ' diunggah ke server')).to_be_visible()
            expect(pg.get_by_role('button', name='Unggah data lama di HP ini')).to_have_count(0)
        pg.set_input_files('input[aria-label="File cadangan"]', [])

    # Data contoh: bisa diisi, tampil di dashboard, dan dihapus tanpa menyentuh data lain
    if not ONLINE:
        asli = pg.locator('[aria-label="Area"] option').first.text_content()
        pg.locator('summary', has_text='Data contoh').click()
        pg.get_by_role('button', name='Isi data contoh').click()
        expect(pg.locator('[aria-label="Area"] option').first).not_to_have_text(asli)
        tab(pg, 'Dashboard')
        expect(pg.frame_locator('#dash').locator('#rowinfo')).not_to_have_text('4 dari 4 baris')
        tab(pg, 'Data')  # panel tetap terbuka karena tab tidak dipasang ulang
        pg.get_by_role('button', name='Hapus data contoh').click()
        expect(pg.locator('[aria-label="Area"] option').first).to_have_text(asli)

    if ONLINE:
        # ganti sandi sendiri, lalu masuk dengan sandi baru di HP yang belum pernah dipakai
        c2, p2 = buka()
        masuk(p2, 'SPV Cibitung')
        tab(p2, 'Akun')
        p2.click('#sandi')
        p2.fill('input[name=lama]', '482')
        p2.fill('input[name=baru]', '907')
        p2.get_by_role('button', name='Simpan PIN baru').click()
        expect(p2.locator('#toast')).to_contain_text('PIN diganti')
        c3, p3 = buka()
        p3.locator('.pilihan1 button', has_text='Cibitung').click()
        p3.locator('.orang button', has_text='SPV Cibitung').click()
        p3.keyboard.type('482')  # PIN lama ditolak, isian dikosongkan, papan ketik juga bisa
        expect(p3.locator('.pin .err')).to_contain_text('PIN salah')
        expect(p3.locator('.titik .isi')).to_have_count(0)
        p3.keyboard.type('90')
        for _ in range(2):
            p3.keyboard.press('Backspace')
        p3.keyboard.type('907')  # ketikan cepat tidak boleh terlewat
        expect(p3.locator('nav button', has_text='Akun')).to_be_visible()

        # server gangguan (500) lalu normal: tersimpan di HP, terkirim otomatis tanpa ditekan
        c9, p9 = buka()
        masuk(p9, 'Nama PIC Cbt')
        gangguan = lambda rute: rute.fulfill(status=500, json={'error': 'Kesalahan server'})
        p9.route('**/api/**', gangguan)
        for _ in range(2):
            isi(p9)
            p9.click('.save')
            expect(p9.locator('#toast')).to_contain_text('tersimpan')
        expect(p9.locator('.sync')).to_contain_text('2 perubahan tersimpan di HP')
        p9.reload()  # aplikasi ditutup dan dibuka lagi saat server masih gangguan
        expect(p9.locator('.sync')).to_contain_text('2 perubahan tersimpan di HP')
        tab(p9, 'Data')
        p9.locator('.bentuk button').click()
        expect(p9.locator('.badge.antre')).to_have_count(2)
        p9.unroute('**/api/**', gangguan)
        expect(p9.locator('.sync')).to_have_count(0, timeout=45000)
        expect(p9.locator('.badge.antre')).to_have_count(0)
        token = p9.evaluate("new Promise(ok=>{const b=indexedDB.open('reject');b.onsuccess=()=>{const q=b.result.transaction('kv').objectStore('kv').get('session');q.onsuccess=()=>ok(q.result.token)}})")
        rows = p9.request.get(BASE + 'api/records?since=0', headers={'Authorization': 'Bearer ' + token}).json()['rows']
        assert len(rows) == len({x['uid'] for x in rows}) and len(rows) >= 4, len(rows)

        # HP dipakai bergantian: foto PIC yang belum terkirim tidak boleh hilang saat orang lain masuk
        p9.route('**/photo', gangguan)
        tab(p9, 'Input')
        isi(p9)
        p9.set_input_files('#foto', files=[{'name': 'a.png', 'mimeType': 'image/png', 'buffer': PNG}])
        p9.click('.save')
        expect(p9.locator('.sync')).to_contain_text('1 perubahan tersimpan di HP')
        tanya = []
        p9.on('dialog', lambda d: (tanya.append(d.message), d.accept()))
        tab(p9, 'Akun')
        p9.click('button#akun')
        expect(p9.locator('.sisa')).to_contain_text('Nama PIC Cbt (1)')
        assert 'belum terkirim' in tanya[0], tanya
        masuk(p9, 'Admin', 'rahasia-admin')
        expect(p9.locator('nav')).to_be_visible()
        expect(p9.locator('.sync')).to_have_count(0)
        tab(p9, 'Akun')
        p9.click('button#akun')
        expect(p9.locator('.masuk h2')).to_be_visible()
        p9.unroute('**/photo', gangguan)
        with p9.expect_response(lambda r: r.url.endswith('/photo') and r.request.method == 'PUT', timeout=20000) as kirim:
            masuk(p9, 'Nama PIC Cbt')
        assert kirim.value.status == 200, kirim.value.status
        tab(p9, 'Akun')
        p9.click('button#akun')
        expect(p9.locator('.masuk h2')).to_be_visible()
        expect(p9.locator('.sisa')).to_have_count(0)
        c9.close()

    # SPV mengurus rak, coretan, dan item plant-nya sendiri; PIC-nya langsung memakai
    cs, ps = buka()
    masuk(ps, 'SPV Cibitung', '907')
    tab(ps, 'Setting')
    expect(ps.locator('.menuset button[aria-label]')).to_have_count(4)
    setel(ps, 'Coretan')
    expect(ps.locator('select[aria-label=Plant]')).to_have_count(0)
    ps.fill('textarea[aria-label="Tambah warna"]', 'Ungu SPV')
    ps.locator('.ketik .go').click()
    setel(ps, 'Rak')
    ps.fill('textarea[aria-label="Tambah kode rak"]', 'S1, S2')
    ps.locator('.ketik .go').click()
    setel(ps, 'Item')
    ps.get_by_role('button', name='+ Tambah item').click()
    ps.locator('#mf .itemtabel .tr:not(.brs) input').first.fill('ITEM SPV BARU')
    ps.locator('#mf .itemtabel .tr:not(.brs) .selesai').click()
    ps.click('#save')
    expect(ps.locator('#sm')).to_contain_text('tersimpan')
    ps.locator('#mf .brs').first.click()
    expect(ps.locator('#mf .itemtabel .del')).to_have_count(0)  # item bersama: tidak bisa dihapus SPV
    setel(ps, 'Template Excel')
    with ps.expect_download() as d:
        ps.get_by_role('button', name='Unduh Excel').click()
    bukuspv = __import__('openpyxl').load_workbook(__import__('io').BytesIO(pathlib.Path(d.value.path()).read_bytes()))
    assert bukuspv.sheetnames == ['Petunjuk', 'Master', 'Rak', 'Coretan'], bukuspv.sheetnames
    assert {r[0] for r in bukuspv['Rak'].iter_rows(min_row=2, values_only=True)} == {'Plant Cibitung'}
    bukuspv['Coretan'].append(['Plant Cibitung', 'Jingga SPV'])
    bukuspv['Coretan'].append(['Plant Lemah Abang', 'Tidak boleh'])
    with tempfile.TemporaryDirectory() as tmp:
        f = os.path.join(tmp, 'spv.xlsx')
        bukuspv.save(f)
        ps.set_input_files('input[aria-label="Import semua master"]', f)
        expect(ps.locator('.periksa tbody tr')).to_have_count(1)  # plant lain tidak ikut
        expect(ps.locator('.periksa tbody')).to_contain_text('Warna coretan')
        ps.get_by_role('button', name='Terapkan dan simpan').click()
        expect(ps.locator('.laporan')).to_contain_text('sudah disimpan')
    if ONLINE:
        expect(ps.locator('.sync')).to_have_count(0)
        ps.wait_for_function("async () => { const d = await new Promise(r => { const q = indexedDB.open('reject'); q.onsuccess = () => r(q.result) }); const n = await new Promise(r => { const q = d.transaction('outbox').objectStore('outbox').count(); q.onsuccess = () => r(q.result) }); d.close(); return n === 0 }")
        cs.close()
        cs, ps = buka()  # HP lain: datanya dari server
    masuk(ps, 'Nama PIC Cbt')
    jawab(ps, 'asal', 'Warehouse')
    ps.locator('#v-jenis .seg button').first.click()
    if ps.locator('#p0 [data-s="sub"]').count():
        jawab(ps, 'sub')
    jawab(ps, 'item', 'ITEM SPV BARU')
    expect(ps.locator('#v-warna')).to_contain_text('Ungu SPV')
    expect(ps.locator('#v-warna')).to_contain_text('Jingga SPV')
    jawab(ps, 'rak', 'S2')
    cs.close()

    if not ONLINE:
        # bagian per user: diatur di Setting, form PIC dan data SPV mengikuti
        c4, p4 = buka()
        masuk(p4, 'Admin')
        tab(p4, 'Setting')
        setel(p4, 'User & PIN')
        baris = ubah(p4, 'Nama PIC Cbt')
        baris.get_by_role('button', name='Fitting', exact=True).click()
        p4.click('#save')
        expect(p4.locator('#sm')).to_contain_text('tersimpan')
        masuk(p4, 'Nama PIC Cbt')
        expect(p4.locator('#ctx')).to_contain_text('Fitting')
        jawab(p4, 'asal', 'Produksi')
        expect(p4.locator('#v-jenis .seg button')).to_have_count(1)  # hanya bagiannya
        expect(p4.locator('#v-jenis .seg button.on')).to_contain_text('Fitting')
        # SPV mengikuti: data dan dashboard hanya bagiannya, plant tanpa jenis itu tidak menawarkannya
        masuk(p4, 'Admin')
        tab(p4, 'Data')
        p4.locator('summary', has_text='Data contoh').click()
        p4.get_by_role('button', name='Isi data contoh').click()
        tab(p4, 'Setting')
        setel(p4, 'User & PIN')
        spv = ubah(p4, 'SPV Cibitung')
        for x in ('Pipa Standart', 'Pipa Project'):
            spv.get_by_role('button', name=x, exact=True).click()
        p4.click('#save')
        expect(p4.locator('#sm')).to_contain_text('tersimpan')
        expect(p4.locator('.urusan')).to_contain_text('belum ada SPV untuk Fitting')
        masuk(p4, 'SPV Cibitung')
        expect(p4.locator('#ctx')).to_contain_text('Pipa Standart dan Pipa Project')
        tab(p4, 'Dashboard')
        d4 = p4.frame_locator('#dash')
        expect(d4.locator('.kpis')).to_contain_text('Total')
        assert 'BX' not in d4.locator('.utama').inner_text(), 'SPV pipa masih melihat fitting'

    if not ONLINE:
        # template Excel diunduh, lalu diimport: data yang sama tidak digandakan
        import zipfile
        c5, p5 = buka()
        masuk(p5, 'Admin')
        tab(p5, 'Setting')
        setel(p5, 'Rak')

        def unduh():
            with p5.expect_download() as d:
                p5.get_by_role('button', name='Unduh Excel').click()
            return d.value.path()

        def xlsx(baris):
            from xml.sax.saxutils import escape
            tujuan = pathlib.Path(tempfile.mkdtemp()) / 'i.xlsx'
            asal = zipfile.ZipFile(unduh())
            data = ''.join('<row r="%d">%s</row>' % (n + 1, ''.join('<c r="%s%d" t="inlineStr"><is><t>%s</t></is></c>' % ('ABCDE'[i], n + 1, escape(str(v))) for i, v in enumerate(r))) for n, r in enumerate(baris))
            with zipfile.ZipFile(tujuan, 'w') as z:
                for f in asal.namelist():
                    isi_file = asal.read(f)
                    if f.startswith('xl/worksheets/sheet'):
                        isi_file = __import__('re').sub(rb'<sheetData>.*</sheetData>', lambda _: ('<sheetData>%s</sheetData>' % data).encode(), isi_file, flags=__import__('re').S)
                    z.writestr(f, isi_file)
            return str(tujuan)

        def impor(judul, file, harap):
            p5.set_input_files(f'input[aria-label="Import Excel {judul}"]', file)
            expect(p5.locator('.laporan p')).to_contain_text(harap)

        awal = p5.locator('#mf .kata').count()
        impor('Daftar rak', unduh(), f'0 baru, 0 diperbarui, {awal} sudah ada')  # template apa adanya
        file = xlsx([['Kode rak'], ['BARU-01'], ['baru-01 '], ['CONTOH Rak CBT A-01'], ['BARU-02']])
        impor('Daftar rak', file, '2 baru, 0 diperbarui, 1 sudah ada')
        impor('Daftar rak', file, '0 baru, 0 diperbarui, 3 sudah ada')
        expect(p5.locator('#mf .kata')).to_have_count(awal + 2)
        impor('Daftar rak', xlsx([['Salah'], ['x']]), 'Kolom Kode rak tidak ada')

        setel(p5, 'Item')
        n = p5.locator('#mf .tr').count()
        # seluruh master diunduh lalu diimport apa adanya: tidak ada yang bertambah
        with p5.expect_download() as d:
            p5.get_by_role('button', name='Unduh semua master').click()
        semua = d.value.path()
        impor('Master item', semua, '0 baru, 0 diperbarui')
        expect(p5.locator('#mf .tr')).to_have_count(n)

        def xlsx6(baris):
            from xml.sax.saxutils import escape
            tujuan = pathlib.Path(tempfile.mkdtemp()) / 'j.xlsx'
            asal = zipfile.ZipFile(semua)
            data = ''.join('<row r="%d">%s</row>' % (m + 1, ''.join('<c r="%s%d" t="inlineStr"><is><t>%s</t></is></c>' % ('ABCDEF'[i], m + 1, escape(str(v))) for i, v in enumerate(r))) for m, r in enumerate(baris))
            with zipfile.ZipFile(tujuan, 'w') as z:
                for f in asal.namelist():
                    x = asal.read(f)
                    if f.startswith('xl/worksheets/sheet'):
                        x = __import__('re').sub(rb'<sheetData>.*</sheetData>', lambda _: ('<sheetData>%s</sheetData>' % data).encode(), x, flags=__import__('re').S)
                    z.writestr(f, x)
            return str(tujuan)

        judul = ['Jenis item', 'Sub kategori', 'Nama item', 'Article number', 'Harga (Rp)', 'Berat (kg)']
        impor('Master item', xlsx6([judul, ['', '', 'UJI SOCKET 1/2', '', '2500', ''], ['', '', 'uji socket 1/2', '', '3000', '']]), '0 baru, 1 diperbarui')
        impor('Master item', xlsx6([judul, ['', '', 'UJI SOCKET 1/2', '', '4000', ''], ['Fitting', 'Fitting Import', 'ITEM BARU X', 'A1', '100', '1'],
              ['Pipa Project', 'PPSU', 'salah pasangan', '', '', ''], ['', '', 'tanpa jenis', '', '', '']]), '1 baru, 1 diperbarui, 0 sudah ada (tidak digandakan), 2 dilewati')
        expect(p5.locator('#mf .tr')).to_have_count(n + 2)
        baris = ubah(p5, 'ITEM BARU X')
        expect(baris.locator('select').nth(1)).to_have_value('Fitting Import')
        baris.locator('select').nth(0).select_option('Pipa Project')
        expect(baris.locator('select').nth(1)).to_have_value('HDPE')  # sub mengikuti jenis
        baris.locator('select').nth(0).select_option('Fitting')
        baris.locator('select').nth(1).select_option('Fitting Import')
        p5.click('#save')
        expect(p5.locator('#sm')).to_contain_text('tersimpan')
        # harga hasil import terpakai; article dan berat dari sheet tidak hilang
        masuk(p5, 'Nama PIC Cbt')
        jawab(p5, 'asal', 'Produksi')
        jawab(p5, 'jenis', __import__('re').compile('^Fitting$'))
        jawab(p5, 'sub', 'Fitting Lokal')
        jawab(p5, 'item', 'UJI SOCKET 1/2')
        expect(p5.locator('#artikel')).to_have_value('99000000000007')
        jawab(p5, 'sub', 'Fitting Import')  # item tambahan Admin masuk sub yang dipilih
        jawab(p5, 'item', 'ITEM BARU X')
        expect(p5.locator('#artikel')).to_have_value('A1')

    if not ONLINE:
        # tabel Data ala Excel: filter pilih nilai, urut, atur kolom, pilih baris
        for lebar in (390, 1280):
            ctx6, p6 = buka()
            p6.set_viewport_size({'width': lebar, 'height': 900})
            masuk(p6, 'Admin')
            p6.locator('summary', has_text='Data contoh').click()
            p6.get_by_role('button', name='Isi data contoh').click()
            alat = p6.locator('#p1 .lembar .alat span')
            expect(alat).to_have_text('150 baris')
            expect(p6.locator('#p1 tbody tr').first.locator('td').nth(3)).to_have_text(__import__('re').compile(r'^\d\d/\d\d/\d{4}$'))
            menu = p6.locator('dialog.menukolom')
            p6.get_by_role('button', name='Urutkan dan filter Plant').click()
            menu.locator('.opsi.semua input').uncheck()
            expect(menu.get_by_role('button', name='Terapkan')).to_be_disabled()
            menu.locator('.daftar label', has_text='Plant Cibitung').locator('input').check()
            menu.get_by_role('button', name='Terapkan').click()
            expect(menu).to_have_count(0)
            expect(alat).not_to_have_text('150 baris')
            expect(p6.locator('#p1 tbody')).not_to_contain_text('Plant Lemah Abang')
            p6.get_by_role('button', name='Urutkan dan filter Qty').click()
            menu.get_by_role('button', name='Terbesar dulu').click()
            qty = [int(x) for x in p6.locator('#p1 tbody tr td:nth-child(3)').all_inner_texts()]
            assert qty == sorted(qty, reverse=True), qty
            p6.get_by_role('button', name='Hapus filter Plant').click()
            expect(alat).to_have_text('150 baris')
            # cari di menu = hanya yang cocok yang dipakai
            p6.get_by_role('button', name='Urutkan dan filter Defect').click()
            menu.get_by_label('Cari nilai').fill('retak')
            menu.get_by_label('Cari nilai').press('Enter')
            expect(p6.locator('#p1 tbody')).not_to_contain_text('Penyok')
            p6.get_by_label('Pilih baris 1', exact=True).check()
            p6.get_by_label('Pilih baris 2', exact=True).check()
            bar = p6.locator('.terpilih')
            expect(bar).to_contain_text('2 dipilih')
            expect(p6.locator('dialog.detail')).to_have_count(0)  # centang tidak membuka rincian
            expect(bar.get_by_role('button', name='Validasi')).to_have_count(0)
            bar.get_by_role('button', name='Batal').click()
            expect(bar).to_have_count(0)
            p6.get_by_role('button', name='Atur kolom').click()
            menu.get_by_label('Uom', exact=True).uncheck()
            menu.get_by_label('Article', exact=True).check()
            menu.get_by_role('button', name='Selesai').click()
            expect(p6.get_by_role('button', name='Urutkan dan filter Uom')).to_have_count(0)
            expect(p6.get_by_role('button', name='Urutkan dan filter Article')).to_have_count(1)
            p6.get_by_role('button', name='Rincian baris 1', exact=True).click()
            expect(p6.locator('dialog.detail')).to_be_visible()
            assert p6.evaluate('document.documentElement.scrollWidth <= innerWidth')
            ctx6.close()

    if not ONLINE:
        # jenis item: tambah, pakai di form, hapus; semua master lewat satu file Excel
        import openpyxl
        ctxj, pj = buka()
        masuk(pj, 'Admin')
        tab(pj, 'Setting')
        kartu = pj.locator('.jenisitem')
        setel(pj, 'Jenis item')
        kartu.get_by_label('Jenis item baru').fill('fitting')
        expect(kartu.get_by_role('button', name='Sudah ada')).to_be_disabled()
        kartu.get_by_label('Jenis item baru').fill('Valve Box')
        kartu.get_by_label('Kelompok di form').select_option('')
        kartu.get_by_label('Satuan').select_option('BX')
        kartu.get_by_role('button', name='+ Tambah jenis item').click()
        expect(kartu.locator('.jn', has_text='Valve Box')).to_contain_text('Berdiri sendiri · Box')
        # ubah nama, kelompok, dan satuan; jenis bawaan hanya satuannya
        kartu.get_by_role('button', name='Ubah Valve Box').click()
        ubah = kartu.locator('.jenisubah')
        ubah.get_by_label('Nama').fill('fitting')
        expect(ubah.get_by_role('button', name='Nama sudah ada')).to_be_disabled()
        ubah.get_by_label('Nama').fill('Katup')
        ubah.get_by_label('Satuan').select_option('BTG')
        ubah.get_by_role('button', name='Pakai').click()
        expect(kartu.locator('.jn', has_text='Katup')).to_contain_text('Berdiri sendiri · Batang')
        kartu.get_by_role('button', name='Ubah Katup').click()
        ubah.get_by_label('Nama').fill('Valve Box')
        ubah.get_by_label('Satuan').select_option('BX')
        ubah.get_by_role('button', name='Pakai').click()
        # sub kategori: tambah, ubah nama, hapus, tidak boleh kembar
        kartu.get_by_role('button', name='Ubah Valve Box').click()
        for i, x in enumerate(('Kecil', 'Sedang', 'kecil')):
            ubah.get_by_role('button', name='+ Tambah sub kategori').click()
            ubah.get_by_label(f'Sub kategori {i + 1}', exact=True).fill(x)
        expect(ubah.get_by_role('button', name='kembar')).to_be_disabled()
        ubah.get_by_role('button', name='Hapus sub kategori kecil', exact=True).last.click()
        ubah.get_by_role('button', name='Pakai').click()
        kartu.get_by_role('button', name='Ubah Valve Box').click()
        ubah.get_by_label('Sub kategori 2', exact=True).fill('Besar')
        ubah.get_by_role('button', name='Pakai').click()
        expect(kartu.locator('.jn', has_text='Valve Box')).to_contain_text('Sub: Kecil, Besar')
        kartu.get_by_role('button', name='Ubah Kelox', exact=True).click()
        expect(ubah.get_by_label('Nama')).to_be_disabled()
        ubah.get_by_role('button', name='Batal').click()
        # kelompok: ganti nama, tidak boleh kembar, lalu dikembalikan
        kel = kartu.locator('.kelompokform')
        kel.get_by_role('button', name='Ubah kelompok Pipa Standart').click()
        kel.get_by_label('Nama kelompok').fill('fitting')
        expect(kel.get_by_role('button', name='Sudah ada')).to_be_disabled()
        kel.get_by_label('Nama kelompok').fill('Pipa Retail')
        kel.get_by_role('button', name='Pakai').click()
        expect(kartu.locator('.jn', has_text='Pipa Standart')).to_contain_text('Pipa Retail · Batang')
        kel.get_by_role('button', name='Ubah kelompok Pipa Project').click()
        kel.get_by_label('Nama kelompok').fill('PIPA PROJECT')
        kel.get_by_role('button', name='Pakai').click()
        expect(kartu.locator('.jn', has_text='HDPE')).to_contain_text('PIPA PROJECT · Batang')
        kel.get_by_role('button', name='Ubah kelompok Pipa Retail').click()
        kel.get_by_label('Nama kelompok').fill('Pipa Standart')
        kel.get_by_role('button', name='Pakai').click()
        kartu.get_by_role('button', name='Hapus Lok', exact=True).click()
        kartu.get_by_role('button', name='Ya, hapus Lok', exact=True).click()
        expect(kartu.locator('.jn')).to_have_count(13)
        pj.click('#save')
        expect(pj.locator('#sm')).to_contain_text('tersimpan')
        setel(pj, 'Update massal')
        with pj.expect_download() as d:
            pj.get_by_role('button', name='Unduh Excel').click()
        buku = openpyxl.load_workbook(open(d.value.path(), "rb"))
        assert buku.sheetnames == ['Petunjuk', 'Jenis_item', 'Master', 'Jenis_defect', 'Kategori_defect', 'Rak', 'Coretan'], buku.sheetnames
        assert ['Valve Box', None, 'BX', 'Kecil, Besar'] in [[c.value for c in b] for b in buku['Jenis_item'].iter_rows()]
        buku['Master'].append(['Valve Box', 'besar', 'V-77', 'VALVE UJI', 0.5, 12500, 'Cibitung'])
        buku['Master'].append(['Tidak Ada', None, None, 'X', None, None, None])
        for rak in ('A1-B1', 'C2-D1'):
            buku['Rak'].append(['Plant Cibitung', rak])
        berkas = str(pathlib.Path(tempfile.mkdtemp()) / 'master.xlsx')
        buku.save(berkas)
        pj.set_input_files('input[aria-label="Import semua master"]', berkas)
        periksa = pj.locator('.periksa')
        expect(periksa).to_contain_text('Baru: VALVE UJI')
        expect(periksa.locator('tr', has_text='Item').first.locator('td').nth(1)).to_have_text('2')
        expect(periksa).to_contain_text('Jenis item baru: Tidak Ada')
        periksa.get_by_role('button', name='Terapkan dan simpan').click()
        expect(pj.locator('.semuamaster .laporan')).to_contain_text('sudah disimpan')
        setel(pj, 'Rak')
        assert pj.locator('.kata').all_inner_texts()[0].startswith('A1-B1') and 'Area C' in pj.locator('.grupkata').last.inner_text()
        # harga diubah lewat Excel: pratinjau menyebut nilai lama dan baru, tidak dobel
        for brs in buku['Master'].iter_rows():
            if brs[3].value == 'VALVE UJI':
                brs[5].value = 15000
        buku.save(berkas)
        setel(pj, 'Update massal')
        pj.set_input_files('input[aria-label="Import semua master"]', berkas)
        expect(periksa).to_contain_text('harga 12500 → 15000')
        periksa.get_by_role('button', name='Batal', exact=True).click()
        expect(periksa).to_have_count(0)
        # file buatan sendiri: judul di baris 3, nama kolom lain, angka berformat, sub dan plant singkat
        def upload(baris, nama='x.xlsx', sheet='Lembar1'):
            b = openpyxl.Workbook(); b.active.title = sheet
            for r in baris: b.active.append(r)
            f = str(pathlib.Path(tempfile.mkdtemp()) / nama); b.save(f)
            pj.set_input_files('input[aria-label="Import semua master"]', f)
        upload([['DAFTAR BARANG'], [], ['No', 'Nama Barang', 'Jenis', 'Kategori', 'Kode Item', 'Berat (kg)', 'Harga (Rp)', 'Lokasi'],
                [1, 'PIPA AW 1/2 X 4M', 'Pipa Standard', 'AW', 8990001, '1,25', 'Rp 12.500', 'CBT'], [2, 'PIPA D 4 X 4M', 'pipa retail', 'D', None, 5.8, 45000, 'LA, Cibitung']])
        expect(periksa).to_contain_text('2 item')
        expect(periksa).to_contain_text('Sub kategori baru di Pipa Standart: AW, D')
        expect(periksa.locator('tr', has_text='Item').first.locator('td').nth(1)).to_have_text('2')
        periksa.get_by_role('button', name='Terapkan dan simpan').click()
        expect(pj.locator('.semuamaster .laporan')).to_contain_text('sudah disimpan')
        isi = pj.evaluate('''() => new Promise(ok => { const r = indexedDB.open('reject'); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get('master'); q.onsuccess = () => ok(q.result.v ?? q.result); }; })''')
        assert 'Pipa Standart|PIPA AW 1/2 X 4M|8990001|12500|1.25|AW' in isi['plant']['Plant Cibitung']['item'], isi['plant']['Plant Cibitung']['item'][-300:]
        assert isi['plant']['Plant Lemah Abang']['item'] == isi['plant']['Plant Cibitung']['item'] == isi['plant']['Plant Ngoro']['item'] and 'PIPA D 4 X 4M||45000|5.8|D' in isi['plant']['Plant Lemah Abang']['item']
        # tanpa jenis: ditanya; tanpa kolom nama: pesannya menyebut judul yang terbaca; tempel dari Excel
        upload([['Nama Item', 'Berat'], ['BARANG TANPA JENIS', 3]])
        periksa.locator('.tanpajenis select').select_option('Lite')
        expect(periksa).to_contain_text('Baru: BARANG TANPA JENIS')
        upload([['Kolom A', 'Kolom B'], ['x', 'y']])
        expect(pj.locator('.semuamaster .laporan')).to_contain_text('Judul yang terbaca: Lembar1: Kolom A, Kolom B')
        pj.locator('.tempel summary').click()
        pj.get_by_label('Tempel isi tabel').fill('Jenis Item\tNama Item\tHarga\nFitting\tELBOW 1/2"\t2,500\n')
        pj.get_by_role('button', name='Periksa tempelan').click()
        expect(periksa).to_contain_text('Baru: ELBOW 1/2"')
        periksa.get_by_role('button', name='Batal', exact=True).click()
        # menu Item menerima file master yang tab pertamanya Petunjuk
        setel(pj, 'Item')
        pj.set_input_files('input[aria-label="Import Excel Master item"]', berkas)
        expect(pj.locator('#mf .laporan').first).to_contain_text('sudah ada')
        # judul kolom lain: ditawari dibaca otomatis
        b2 = openpyxl.Workbook(); b2.active.append(['Nama Barang', 'Jenis Barang']); b2.active.append(['BARANG Z', 'Lite']); f2 = str(pathlib.Path(tempfile.mkdtemp()) / 'z.xlsx'); b2.save(f2)
        pj.set_input_files('input[aria-label="Import Excel Master item"]', f2)
        pj.get_by_role('button', name='Baca otomatis di Update massal').click()
        expect(periksa).to_contain_text('Baru: BARANG Z')
        periksa.get_by_role('button', name='Batal', exact=True).click()
        masuk(pj, 'Nama PIC Cbt')
        jawab(pj, 'asal', 'Warehouse')
        expect(pj.locator('#v-jenis')).not_to_contain_text('Lok')
        jawab(pj, 'jenis', 'Valve Box')
        pj.fill('#scan', 'B1|V-77')  # jenis buatan sendiri dengan satuan box: scan berfungsi
        pj.press('#scan', 'Enter')
        expect(pj.locator('#v-item .fld')).to_contain_text('VALVE UJI')
        jawab(pj, 'defect')
        jawab(pj, 'kategori')
        expect(pj.locator('label[for=qty]')).to_contain_text('BX')
        expect(pj.locator('#v-rak')).to_have_count(0)
        pj.click('.save')
        expect(pj.locator('#toast')).to_contain_text('tersimpan')
        # jenis dihapus: temuan lama tetap tampil dengan satuannya
        masuk(pj, 'Admin')
        tab(pj, 'Setting')
        setel(pj, 'Jenis item')
        kartu.get_by_role('button', name='Hapus Valve Box', exact=True).click()
        expect(kartu.get_by_role('button', name='Ya, hapus Valve Box')).to_contain_text('1 item')
        kartu.get_by_role('button', name='Ya, hapus Valve Box').click()
        pj.click('#save')
        tab(pj, 'Data')
        expect(pj.locator('tr[data-s]').first).to_contain_text('BX')
        tab(pj, 'Dashboard')
        expect(pj.frame_locator('#dash').locator('#tigaQty')).to_have_text('1')
        ctxj.close()

    if not ONLINE:
        # daftar kesiapan: hapus data contoh; item satu daftar untuk semua plant
        ctx7, p7 = buka()
        masuk(p7, 'Admin')
        p7.locator('nav button', has_text='Setting').click()
        siap = p7.locator('.card.siap')
        expect(siap).to_contain_text('nama masih contoh')
        siap.get_by_role('button', name='Hapus data contoh').click()
        siap.get_by_role('button', name='Ya, hapus').click()
        expect(siap).to_contain_text('Belum diisi: Cibitung, Lemah Abang')
        expect(siap.get_by_role('button', name='Hapus data contoh')).to_have_count(0)
        siap.get_by_role('button', name='Isi Coretan').click()
        expect(p7.locator('.kepalaset h2')).to_have_text('Coretan')
        expect(p7.locator('.urusan')).to_contain_text('Plant Lemah Abang: warna coretan belum diisi')
        p7.locator('.urusan li', has_text='Lemah Abang').get_by_role('button', name='Buka').click()
        expect(p7.locator('select[aria-label=Plant]')).to_have_value('Plant Lemah Abang')
        setel(p7, 'Item')
        p7.get_by_role('button', name='+ Tambah item').click()
        p7.locator('#mf .itemtabel .tr:not(.brs) input').first.fill('ITEM SALIN')
        expect(p7.locator('select[aria-label=Plant]')).to_have_count(0)  # satu daftar untuk semua plant
        p7.click('#save')
        expect(p7.locator('#sm')).to_contain_text('tersimpan')
        # plant lain dengan jenis yang sama langsung melihatnya; jenis yang dimatikan tidak
        masuk(p7, 'Nama PIC LA')
        jawab(p7, 'asal', 'Warehouse')
        p7.locator('#v-jenis .seg button', has_text='Pipa Standart').click()
        p7.locator('#v-item .fld').click()
        expect(p7.locator('dialog.pilih[open]')).to_contain_text('ITEM SALIN')
        p7.keyboard.press('Escape')
        ctx7.close()

    if not ONLINE:
        # HP: dock, tampilan kartu, chip area, panel saringan, peta area di dashboard
        for lebar in (320, 390):
            ctx8, p8 = buka()
            p8.set_viewport_size({'width': lebar, 'height': 700})
            masuk(p8, 'Nama PIC Cbt')
            tab(p8, 'Data')
            p8.locator('summary', has_text='Data contoh').click()
            p8.get_by_role('button', name='Isi data contoh').click()
            p8.locator('.bentuk button', has_text='Kartu').click()
            expect(p8.locator('.kartu li')).to_have_count(50)
            expect(p8.locator('.lembar')).to_have_count(0)
            for k in p8.locator('nav button').all():
                kotak = k.bounding_box()
                assert kotak['width'] >= 48 and kotak['height'] >= 48, kotak
            ikon, teks = (p8.locator('nav button.utama').locator(x).bounding_box() for x in ('svg', 'span'))
            assert ikon['y'] + ikon['height'] <= teks['y'] + 2, 'tombol tengah menutupi labelnya'
            p8.locator('nav button.utama').click()
            expect(p8.locator('#p0')).to_be_visible()
            bar, dock = p8.locator('#p0 .bar').bounding_box(), p8.locator('nav').bounding_box()
            assert bar['y'] + bar['height'] <= dock['y'], 'bilah simpan menimpa dock'
            masuk(p8, 'Admin')
            p8.locator('.statuschip button', has_text='Area A').click()
            n = p8.locator('.kartu li').count()
            assert n and p8.locator('.kartu .badge.area').all_text_contents() == ['Area A'] * n
            p8.locator('.tombolsaring').click()
            p8.select_option('select[aria-label="Saring plant"]', 'Plant Cibitung')
            expect(p8.locator('.tombolsaring i')).to_have_text('1')
            assert 0 < p8.locator('.kartu li').count() < n
            p8.get_by_role('button', name='Hapus filter').click()
            expect(p8.locator('.kartu li')).to_have_count(n)
            p8.locator('.tombolsaring').click()
            # dashboard: jumlah di peta area + tanpa lokasi = total; ketuk area menyaring
            tab(p8, 'Dashboard')
            d8 = p8.frame_locator('#dash')
            angka = lambda t: int(__import__('re').sub(r'\D', '', t))
            semua = angka(d8.locator('#tigaQty').inner_text())
            peta = [angka(t) for t in d8.locator('.area strong').all_inner_texts()]
            assert sum(peta) + angka(d8.locator('.area__info').inner_text().split('tanpa')[0]) == semua, (peta, semua)
            d8.locator('.area', has_text='Area A').first.click()
            expect(d8.locator('.area[aria-pressed=true]')).to_have_count(1)
            d8.locator('.lok__saring').click()
            expect(d8.locator('.lok__saring')).to_have_text('Hapus saringan Area A')
            assert angka(d8.locator('#tigaQty').inner_text()) < semua
            d8.locator('.lok__saring').click()
            expect(d8.locator('#tigaQty')).to_have_text(f'{semua:,}'.replace(',', '.'))
            assert d8.locator('body').evaluate('b => b.scrollWidth <= innerWidth + 1'), 'dashboard melebar'
            d8.get_by_role('button', name='Lihat tabel rinci').click()
            expect(d8.locator('#content')).to_contain_text('Detail Data')
            expect(d8.locator('#content')).to_contain_text('Tren per Area')
            kpi = d8.locator('.kpis').inner_text()
            assert 'Pipa (BTG)' in kpi and 'Fitting (BX)' in kpi and 'Tonase' in kpi and 'Total Qty' in kpi, kpi
            f8 = next(x for x in p8.frames if x != p8.main_frame)
            assert f8.evaluate("susunData([{tgl:'2026-12-29',asal:'Produksi',jenis:'FITTING',uom:'BX',qty:'1',plant:'P'}]).rows[0].kel") == 'Fitting'
            assert f8.evaluate("(()=>{const lama=RAW;onData(susunData([{tgl:'2026-12-29',asal:'Produksi',jenis:'FITTING',uom:'BX',qty:'1',plant:'P'}]));const n=RAW.rows.length;onData(lama);return n})()") == 1, 'Fitting asal Produksi hilang dari dashboard'
            for peran in ('Manager', 'SPV QA', 'SPV Cibitung'):
                masuk(p8, peran)
                tab(p8, 'Dashboard')
                expect(p8.frame_locator('#dash').locator('#content')).to_contain_text('Reject per Lokasi')
                if peran == 'SPV QA':
                    for judul in ('Tren Kerusakan per Defect', 'Pareto Defect Produksi', 'Tren per Area'):
                        expect(p8.frame_locator('#dash').locator('#content')).to_contain_text(judul)
                if peran.startswith('SPV'):  # data dan dashboard hanya plant sendiri
                    f = next(x for x in p8.frames if x != p8.main_frame)
                    assert f.evaluate('daftarPlant()') == ['Plant Cibitung'], (peran, f.evaluate('daftarPlant()'))
                    expect(p8.locator('header')).to_contain_text('Plant Cibitung')
                else:
                    assert next(x for x in p8.frames if x != p8.main_frame).evaluate('daftarPlant().length') > 1
                if peran == 'Manager':
                    expect(p8.frame_locator('#dash').locator('.antar')).to_contain_text('Pareto Plant Pengirim')
            masuk(p8, 'Admin')
            tab(p8, 'Data')
            p8.locator('.kartu li>button').first.click()
            p8.locator('dialog.detail').evaluate('d => Promise.all(d.getAnimations().map(a => a.finished))')
            kotak = p8.locator('dialog.detail').bounding_box()
            assert abs(kotak['y'] + kotak['height'] - 700) <= 1, 'rincian tidak menempel di bawah'
            p8.locator('.detail .hd button').click()
            assert p8.evaluate('document.documentElement.scrollWidth <= innerWidth')
            p8.reload()
            expect(p8.locator('.kartu li').first).to_be_visible()  # pilihan tampilan diingat
            ctx8.close()

    assert not errs, errs
    b.close()
    print('LULUS', 'online' if ONLINE else 'lokal')
