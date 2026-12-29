"""Tes dashboard (mode pratinjau). Jalankan dari root repo: python3 tests/dashboard.py"""
import re, pathlib
from playwright.sync_api import sync_playwright, expect

URL = (pathlib.Path(__file__).resolve().parent.parent / 'Dashboard (1).html').as_uri()

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(timezone_id='Asia/Jakarta', accept_downloads=True)
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.clock.set_fixed_time('2026-12-23T06:00:00+07:00')
    pg.goto(URL)
    ev = pg.evaluate

    def csv():
        with pg.expect_download() as d:
            ev('exportCSV()')
        return d.value.suggested_filename, pathlib.Path(d.value.path()).read_text(encoding='utf-8-sig')

    # Mengetik "t" di kotak cari tidak mengaktifkan Mode TV
    ev('bukaDetail()')
    pg.fill('#q', '')
    pg.press('#q', 't')
    pg.keyboard.press('Control+t')
    assert not ev('SATU_LAYAR'), 'Mode TV aktif saat mengetik'
    pg.fill('#q', '')

    # Isi spreadsheet tidak boleh jadi HTML atau rumus Excel
    ev("()=>{const r=RAW.rows[0];r.tgl='<img src=x onerror=window.pwn=1>';r.item='=1+1';r.kel=PRODUK;urutkan('tgl')}")
    pg.wait_for_timeout(300)
    assert not ev('window.pwn'), 'tanggal tidak di-escape'
    nama, isi = csv()
    assert nama == 'reject_pipa_LA_2026-12-23.csv', nama
    assert '"\'=1+1"' in isi, 'rumus tidak dinetralkan'

    # Satuan mengikuti produk
    for produk in ev('daftarProduk()'):
        ev('n=>setProduk(n)', produk)
        satuan = ev('sat()')
        assert f'"Jumlah ({satuan})"' in csv()[1] or f'Jumlah ({satuan})' in csv()[1]
        assert satuan.lower() in pg.inner_text('#tbl thead').lower()

    # Semua kontrol utama tidak memunculkan error
    for m in ('qty', 'kg', 'rp'):
        ev('m=>setMetric(m)', m)
    for plant in ['semua'] + ev('daftarPlant()'):
        ev('n=>setPlant(n)', plant)
    pg.locator('body').click(position={'x': 1, 'y': 1})
    pg.keyboard.press('t')
    assert ev('SATU_LAYAR'), 'tombol T tidak bekerja'
    pg.keyboard.press('Escape')
    assert not ev('SATU_LAYAR')

    # Batang, tonase, harga dalam satu area dan sama dengan jumlah barisnya
    def angka():
        return ev("(()=>{const r=terpilih();return [num(total(r,x=>x.qty)),num(total(r,x=>x.kg)/1000,3),rupiah(total(r,x=>x.rp))]})()")
    for plant in ['semua'] + ev('daftarPlant()'):
        ev('n=>setPlant(n)', plant)
        q, ton, rp = angka()
        expect(pg.locator('#tigaQty')).to_have_text(q)
        expect(pg.locator('#tigaTon')).to_have_text(ton + ' ton')
        assert ev("perArea(terpilih()).reduce((n,a)=>n+a.q,0)") == ev("total(terpilih().filter(r=>r.area),r=>r.qty)")
        expect(pg.locator('#tigaRp')).to_have_text(rp)
    ev("setPlant('semua')")
    ev("setProduk('')")
    # area = huruf depan rak
    for rak, area in (('A1-B1', 'A'), ('b2', 'B'), ('CONTOH Rak CBT A-01', 'A'), ('Rak C-03', 'C'), ('LA D1', 'D'), ('LA-01', 'L'), ('12-3', ''), ('', '')):
        assert ev('r=>areaRak(r)', rak) == area, rak
    for judul in ('Reject per Lokasi', 'Item Kerugian', 'Per Defect', 'Pareto Jenis Defect', 'Pareto Jenis Handling',
                  'Pareto Plant Pengirim', 'Antar Site: Pareto Jenis Defect', 'Rute Kirim'):
        expect(pg.locator('#content')).to_contain_text(judul)
    assert ev("pengirimAntar(barisAntar(terpilih()),r=>r.qty).reduce((n,x)=>n+x.v,0)") == ev("total(terpilih().filter(r=>r.asal==='Antar Site'),r=>r.qty)") > 0
    # garis kumulatif memakai seluruh data, bukan hanya batang yang tampil
    assert ev("grafikPareto([5,1,1,1,1,1].map((v,i)=>({k:'x'+i,v})),400,1)").count('Kumulatif 50,0%') == 1
    # peta lokasi: rak menjumlah ke area, area ke total; bulan dan ukuran mengubah isi
    n = lambda q: [int(re.sub(r'\D', '', x) or 0) for x in pg.locator(q).all_inner_texts()]
    pg.locator('.area').first.click()
    assert n('.lok__angka div:first-child b') == n('.area[aria-pressed=true] strong') != [0]
    assert not re.search(r'\b[A-D]\d', pg.locator('#lokasi').inner_text()), 'lokasi harus per huruf'
    assert sum(n('.area strong')) == ev("total(terpilih().filter(r=>r.area),r=>r.qty)")
    pg.locator('.lok__bln button').last.click()
    assert sum(n('.area strong')) == ev("(()=>{const b=deretBulan(terpilih(),1)[0].i;return total(terpilih().filter(r=>r.area&&blnRow(r)===b),r=>r.qty)})()")
    pg.locator('.lok__bulan').click()
    # qty, tonase, dan rupiah tampil bersama tanpa tombol pilih
    expect(pg.locator('.lok .seg')).to_have_count(0)
    for bagian in ('#lokasi', '.lok__angka'):
        isi = pg.locator(bagian).first.inner_text()
        assert 'ton' in isi.lower() and 'Rp' in isi, (bagian, isi)
    assert pg.locator('.lok__bln button').last.locator('.pita').count() == 3
    # dashboard tanpa kalimat: catatan hanya ikut di pesan Bagikan
    expect(pg.locator('#content .insight, #content .utama .card__cap')).to_have_count(0)
    expect(pg.locator('.lok__tiga table')).to_have_count(3)
    assert '*Catatan*' in ev('teksRingkasan()') and 'Bulan tertinggi' in ev('teksRingkasan()')
    assert 'Nilai' not in pg.locator('body').inner_text()
    # cetak: angka kartu pertama harus terbaca, bukan putih di atas putih
    pg.emulate_media(media='print')
    assert pg.locator('#tigaQty').evaluate('e => getComputedStyle(e).color') != 'rgb(255, 255, 255)'
    pg.emulate_media(media='screen')
    # Tampilan HP: tidak melebar, angka utama di layar pertama, tabel bisa dibuka
    hp = b.new_page(viewport={'width': 360, 'height': 640}, has_touch=True, is_mobile=True)
    hp.on('pageerror', lambda e: errs.append(str(e)))
    hp.goto(URL)
    assert hp.evaluate('document.documentElement.scrollWidth') <= 360, 'melebar di HP'
    assert hp.locator('#tigaRp').bounding_box()['y'] < 560, 'angka utama tidak terlihat'
    expect(hp.locator('#metricSeg')).to_have_count(0)  # tanpa pilihan satuan
    hp.click('.hp-filter')
    hp.locator('#fg_thn .dd__tombol').click()
    hp.locator('#fg_thn .dd__item').first.click()
    expect(hp.locator('.hp-filter')).to_contain_text('1 filter')
    kartu = hp.locator('.card.hp-lipat').first
    expect(kartu.locator('.tablewrap')).to_be_hidden()
    kartu.locator('.card__head').click()
    expect(kartu.locator('.tablewrap')).to_be_visible()
    hp.locator('.lompat a', has_text='Detail').click()
    hp.get_by_role('button', name='Tampilkan').click()
    expect(hp.locator('#tbl td[data-label="Plant"]').first).to_be_visible()
    assert hp.evaluate('location.hash') == ''

    assert not errs, errs
    b.close()
    print('LULUS')
