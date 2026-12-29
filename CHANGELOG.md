# Changelog

- 2026-12-29: **Login** jadi satu form biasa (plant, nama, PIN), plant dan nama terakhir diingat. **Desktop**: panel login bergambar tumpukan pipa, akun di sidebar, ringkasan temuan di samping form Input, tabel Data lebih bersih.
- 2026-12-29: **Setting untuk SPV**: item, rak, coretan, dan template Excel plant-nya sendiri. Yang dikirim hanya perubahannya (`PUT /master/plant`), jadi tidak menimpa perubahan Admin atau SPV lain. SPV QA hanya melihat plant-nya. Fitting asal Produksi ikut dihitung di dashboard.
- 2026-12-29: Dashboard: kartu Reject per Lokasi menampilkan qty, tonase, dan rupiah sekaligus (area, rak, grafik 12 bulan, rincian) tanpa tombol pilih. Istilah Nilai diganti Rupiah.
- 2026-12-29: **Pilih jenis defect** dikelompokkan otomatis (Socket, Potongan, Ukuran, dst.), dua kolom, yang sering dipakai langsung tampil di form. Semua defect terjangkau (dulu hanya 60 pertama). PIN 3 angka dan cukup sekali per HP.
- 2026-12-28: **Setting dirombak**: daftar menu berpenjelasan, satu halaman satu urusan, dan ringkasan hal yang belum siap. **Update massal** tiga langkah dengan pratinjau (baru, diubah, dihapus, baris salah) sebelum disimpan. Rak dan coretan diketik beberapa sekaligus. Menu Daftar PIC dihapus karena sudah digantikan User & PIN.
- 2026-12-28: Master ribuan item: batas simpan naik dari 2 MB ke 10 MB, dan server tidak lagi membaca seluruh master di setiap permintaan.
- 2026-12-28: Vercel cukup impor dan Deploy, tanpa variabel: `/api` diteruskan ke Supabase.
- 2026-12-28: **Online di Supabase tanpa Vercel**: server berjalan sebagai Edge Function, sandi Admin dibuat lewat tautan sekali pakai, sinkron lebih hemat.
- 2026-12-28: **Bagian PIC dan SPV** mengikuti jenis item yang aktif di plant, termasuk jenis buatan Admin dan yang berdiri sendiri. Bagian tampil di layar login, dan Setting memberi tahu bila sebuah bagian belum ada PIC atau SPV-nya. Perbaikan: dashboard SPV kini hanya menghitung bagiannya.
- 2026-12-28: Dashboard: **Reject per Lokasi interaktif**. Ketuk area, rak, atau bulan; tampil qty, tonase, nilai, banding bulan lalu, penyebab, item, dan temuan terbaru. Garis kumulatif semua pareto kini dihitung dari seluruh data.
- 2026-12-28: **Login PIC**: pilih plant, pilih nama, PIN 6 angka. PIN dibuat sekaligus oleh Admin. Batas 10 percobaan kini juga berlaku untuk kiriman serentak.
- 2026-12-28: **Konfigurasi**: jenis item bisa ditambah dan dihapus; semua master dalam satu Excel; Google Sheet lewat tiga langkah dengan tab yang dibuat otomatis.
- 2026-12-28: **Dashboard**: BTG, BX, tonase, dan qty tampil bersama tanpa filter; tren tiap area dibanding area lain dan bulan lalu; dashboard khusus SPV QA; Cetak / PDF dan Bagikan ringkasan ke WhatsApp.
- 2026-12-28: PIC bisa memperbaiki atau menghapus temuannya sendiri selama 24 jam.
- 2026-12-28: Perbaikan: di HP yang dipakai bergantian, foto dan perubahan yang belum terkirim tidak lagi hilang saat orang lain masuk. Ada peringatan saat keluar dan catatan di layar login.
- 2026-12-28: Di Vercel aplikasi selalu online; setelan yang kurang disebutkan di layar login.

- 2026-12-28: Dashboard: bagian **Antar Site** berisi pareto plant pengirim, pareto defect, dan rute kirim; pengirim tertinggi masuk catatan otomatis.

- 2026-12-28: Dashboard dan mode TV: **Pareto Jenis Handling** (category defect) berdampingan dengan pareto defect, dan masuk catatan otomatis.

- 2026-12-27: **Tanpa validasi**: temuan langsung sah begitu disimpan; Tolak/Validasi dan kolom Status dihapus. Temuan lama yang masih menunggu otomatis menjadi sah. Edit dan hapus oleh SPV/Admin tetap ada dan tercatat di riwayat.
- 2026-12-27: **Dashboard memakai isi mode TV** untuk semua peran: KPI, catatan otomatis, tren, pareto defect, perbandingan. Tabel rinci dibuka lewat tombol.
- 2026-12-27: **Reject per lokasi**: area = huruf depan rak (`A1-B1` → Area A). Ada peta area di dashboard dan mode TV, chip area di Data, dan kolom Area di tabel dan Excel.

- 2026-12-27: **Tampilan compact** di semua layar: form berlabel samping (desktop dua kolom), daftar temuan dua baris rapat, rincian dua kolom, Setting dan Dashboard lebih padat. Tombol utama di HP tetap minimal 44 px.

- 2026-12-27: Master item dan jenis defect kini diambil **otomatis** dari Google Sheet (tiap 5 menit saat aplikasi dipakai). Login, user, dan setelan lain tetap di Supabase. Inputan yang gagal terkirim ke Sheet ikut disusulkan.

- 2026-12-27: **Desain ulang tampilan HP**: navigasi melayang dengan tombol Input di tengah, menu Akun, temuan tampil sebagai kartu (tabel tetap bisa dipilih), status sebagai chip, saringan dilipat, rincian menampilkan ringkasan dan foto lebih dulu. Tampilan desktop tetap.

- 2026-12-27: Perbaikan: data lama yang diunggah tidak lagi saling menimpa di Google Sheet (ID_Temuan sekarang unik); baris itu dikirim ulang otomatis. Server menolak qty yang bukan bilangan bulat positif saat edit. Perubahan `schema.sql` kini terpasang otomatis di Vercel.

- 2026-12-27: Server menyerah setelah 8 detik bila database tidak menjawab, jadi login menampilkan penyebabnya (tidak menggantung).

- 2026-12-27: Login: pesan gangguan jaringan dalam bahasa Indonesia, tombol coba sambungkan lagi, pilihan tampilkan sandi. Versi baru dicek tiap 15 menit.

- 2026-12-27: **Lupa password?** di layar login; kode pemulihannya `ADMIN_PASSWORD` di server.

- 2026-12-27: Migrasi lebih singkat: database bisa disambungkan dari Vercel tanpa menyalin URL; beberapa file cadangan dipulihkan dan diunggah sekaligus.

- 2026-12-27: Setting: daftar setelan yang belum beres, hapus data contoh sekali klik, salin item ke semua plant.

- 2026-12-27: Daftar item bawaan dikeluarkan dari repo; isi lewat import Excel di Setting → Item (per plant).

- 2026-12-26: Tabel Data: filter ala Excel per kolom, atur kolom, pilih banyak baris (total, salin, Excel, validasi), format tanggal dan angka Indonesia.

- 2026-12-26: Rapikan tampilan: halaman Data dan Dashboard saat kosong, toolbar Data, bilah progres form, tombol panduan.

- 2026-12-26: Akun **Teknisi** (perbaikan dan pengaturan teknis). Link Apps Script disimpan di Supabase dan cukup ditempel di Setting; inputan otomatis tertulis ke sheet `Data`; master bisa diambil dari sheet `Master` dan `Jenis_defect`.

- 2026-12-26: Dashboard Manager didesain ulang: tiga angka dan grafik, tiga sorotan, empat peringkat; analisa lengkap dibuka lewat tombol.

- 2026-12-26: Dashboard di dalam aplikasi tidak lagi menumpuk header; periode dan tombol pindah ke bawah di HP.

- 2026-12-26: Dashboard SPV QA: hanya reject asal Produksi (warna coretan, top 10 item, tren per week, bulan, tahun).

- 2026-12-26: Dashboard Fitting tidak menampilkan reject Produksi dan warna coretan.

- 2026-12-26: Desktop: rincian data jadi panel samping; cari dan saringan sebaris.

- 2026-12-26: Master item: kolom Jenis item dan Sub kategori terpisah, unduh seluruh master ke Excel; import ulang tidak menggandakan.

- 2026-12-26: Setting: Template Excel dan Import Excel untuk semua daftar (item, rak, dll). Data yang sama tidak digandakan, hanya diperbarui.

- 2026-12-25: Bagian per user (Pipa Standart, Pipa Project, Fitting): PIC input dan SPV melihat/mengelola sesuai bagiannya, diatur di Setting.

- Data: saring Pipa/Fitting dan plant, unduh hasil saringan ke Excel.
- Tipografi: font Inter dan ukuran standar SaaS (isi 14px, kontrol 42px).
- Input: kategori defect otomatis untuk asal reject Produksi dan Antar Site.
- Input: foto bukti bisa dari kamera atau galeri.
- Input: isian muncul sesuai pilihan (seperti Show_If AppSheet).
- Input: kembali ke satu form gaya AppSheet; semua isian terlihat, daftar panjang dibuka sebagai layar pilih.
- Input: harga, total, dan tonase tidak ditampilkan di form (tetap dihitung dan disimpan).
- 2026-12-25: Tampilan HP bergaya aplikasi: bar atas berwarna, pilihan berupa baris penuh, tombol Kembali, tombol + di Data.

- 2026-12-25: Form input satu layar: satu pertanyaan per langkah, otomatis maju, tanpa bagian lipat dan jendela pilihan.

- 2026-12-25: Dashboard: pilihan Satuan dihapus; satu panel eksekutif menampilkan jumlah, tonase, dan nilai sekaligus, plus 10 item kerugian terbesar.

- 2026-12-25: Pipa Retail digabung ke Pipa Standart (master, katalog, dan temuan lama).

- 2026-12-25: Jenis item jadi kelompok (Pipa Retail, Pipa Standart, Pipa Project, Fitting) dengan Sub kategori (HDPE, Kelox, PPSU, dst.). Nilai tersimpan tetap sama. Pipa Kelox memakai defect pipa.

- 2026-12-25: Halaman Setting dirapikan: tab ringkas berjumlah, baris sejajar, tombol hapus ikon, cari di daftar panjang, tombol Simpan menempel hanya saat ada perubahan.

- 2026-12-25: Halaman `siapkan.html` untuk migrasi, dan pesan kesalahan server yang menunjuk setelan yang salah.

- 2026-12-25: Mode online: foto bisa disimpan di Google Drive (`apps-script/Code.gs`), data tetap di Supabase.

- 2026-12-25: Login dan konfigurasi mode online: ganti sandi sendiri, daftar user tanpa sandi, status server di layar Masuk, konfigurasi terbaru langsung termuat dan tidak diam-diam tertimpa.

- 2026-12-25: Siap deploy ke Vercel + Supabase ([MIGRASI.md](MIGRASI.md)): API sebagai fungsi Vercel, Redis opsional, RLS aktif, unduh cadangan data HP.

- 2026-12-25: Relasi master tersambung: memilih item mengisi Article dan Sub kategori; Sub kategori menjadi filter di Dashboard aplikasi.

- 2026-12-25: Data tampil sebagai satu tabel padat di HP dan desktop (tanpa kartu); ketuk baris untuk rincian dan tindakan.

- 2026-12-25: SPV tidak lagi memvalidasi; SPV dan Admin bisa Edit dan Hapus (hapus hanya menandai). Temuan baru langsung Menunggu Admin.

- 2026-12-25: Peran SPV QA: memantau reject asal Produksi (lokasi, defect, no. tumpak, coretan), hanya baca.

- 2026-12-24: Data dan Dashboard lebih mudah dibaca: huruf lebih besar, kontras lebih tegas, tombol lebih besar.

- 2026-12-24: Semua plant didukung: Plant Ngoro ditambahkan, Admin bisa menambah plant, daftar akun dikelompokkan per plant.

- 2026-12-24: Item, sub kategori, berat, jenis defect, dan kategori diambil dari sheet Master (tanpa harga).

- 2026-12-24: Data contoh mengisi semua kolom sheet; bisa 150, 1.000, atau 5.000 baris.

- 2026-12-24: Tabel desktop seperti lembar kerja: nomor baris, filter per kolom, baris total, kolom item tetap terlihat, layar penuh.

- 2026-12-24: Satuan Fitting memakai BX, lainnya Btg.

- 2026-12-24: Week dihitung Senin–Sabtu, sama di CSV, database, dan Dashboard.

- 2026-12-24: View database `rekap_temuan` dengan 28 kolom yang sama dengan sheet rekap.

- 2026-12-24: Tabel dan CSV mengikuti 28 kolom sheet rekap; tombol Unduh CSV; jenis Pipa Retail; tonase disimpan sampai gram.

- 2026-12-24: Form input dilipat per bagian: satu terbuka, lainnya menampilkan ringkasan; tombol Lanjut.

- 2026-12-24: Halaman Data siap untuk ribuan temuan: halaman 25/50/100, saring periode dan plant, urutkan kolom, ringkasan total.

- 2026-12-24: Animasi dan micro-interaction yang konsisten di aplikasi dan Dashboard; dimatikan bila perangkat meminta gerak minimal.

- 2026-12-24: Tema baru yang lebih elegan: huruf Plus Jakarta Sans (tersimpan di aplikasi, jalan offline), menu samping gelap, kartu dan tombol lebih halus.

- 2026-12-24: Admin dan SPV bisa melihat temuan dalam bentuk tabel; SPV mendapat Dashboard khusus plant-nya.

- 2026-12-24: Dashboard interaktif: klik angka, grafik, atau baris tabel untuk melihat daftar item dan rinciannya.

- 2026-12-24: Tampilan responsif: menu samping dan kolom ganda di desktop, kartu lebih rapi di HP.

- 2026-12-24: Ganti sandi mencabut sesi lama user; perubahan master saat sinkronisasi berjalan tidak lagi hilang; spasi di daftar user diabaikan.

- 2026-12-24: Tampilan Dashboard dirapikan untuk desktop dan HP; grafik tren dan defect naik ke bagian ringkasan; warna mengikuti aplikasi.

- 2026-12-24: Dashboard menampilkan data contoh berlabel selama belum ada temuan.

## 2026-12-24

- Scan fitting mengikuti rumus AppSheet: Box ID dan Article number dari barcode, nama item dicari dari article + jenis (plant terpilih dulu, lalu plant lain).
- Pindah tab tidak memuat ulang halaman; dashboard tidak berkedip; ada tombol "Perbarui" saat versi baru tersedia.
- Dashboard: panel Batang, Tonase, dan Harga dalam satu area, dengan rincian per plant, defect, atau item.
- Data contoh (dummy) bisa diisi dan dihapus dari tab Data (mode lokal).
- Dashboard di HP: pilihan digabung ke satu tombol, angka utama di layar pertama, tabel bisa dilipat, detail berbentuk kartu. Desktop dan Mode TV tidak berubah.
- Tab Dashboard di aplikasi web memakai dashboard yang sudah ada, dengan data temuan aplikasi.
- Aplikasi web baru (`web/`) dengan penyimpanan IndexedDB, service worker, dan migrasi data lama.
- API opsional (`server/`) dengan login, hak akses per peran, PostgreSQL, dan Redis.
- Form lama: tombol "Unduh cadangan (JSON)" untuk memindahkan data.

## 2026-12-23

Dashboard:

- Mengetik huruf "t" di kotak cari (atau Ctrl+T) tidak lagi mengaktifkan Mode TV.
- Tanggal dari spreadsheet di-escape di tabel detail.
- Export CSV: teks yang diawali `= + - @` tidak dijalankan sebagai rumus; nama file memakai tanggal lokal.
- Satuan di tabel detail dan CSV mengikuti produk (btg atau box).

Form:

- Baris kosong di Setting tidak lagi menjadi item, defect, kategori, atau user kosong.
- Qty reject wajib bilangan bulat (sebelumnya `1.5` terhitung 15 di dashboard).
- Simpan ditahan selama foto masih diproses, agar foto tidak hilang atau menempel ke temuan berikutnya.
- Menambah `tests/smoke.py` dan dokumentasi.
