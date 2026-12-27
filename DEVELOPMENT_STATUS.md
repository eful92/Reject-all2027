# Status pengembangan

## Mode online (2026-12-28)

Server berjalan di Supabase (Edge Function `api`, project `reject-all`) dan aplikasi di GitHub Pages. Diuji lewat tes otomatis dengan Deno dan PostgreSQL lokal. Belum diuji: Google Sheet sungguhan dan HP para PIC.

Langkah pemilik:

1. Buat sandi Admin lewat tautan sekali pakai.
2. Setting: isi plant, item, rak, coretan, dan user, lalu simpan dan buat PIN.
3. Atur sandi akun Teknisi, lalu sambungkan Google Sheet di Setting → Excel & Sheet.

Batas paket gratis Supabase: 500.000 panggilan fungsi per bulan dan database 500 MB. Aplikasi yang terbuka memeriksa data tiap 60 detik (30 detik bila ada yang belum terkirim).

## Keterbatasan versi lama (`form-reject_versi_4.html`)

- Peran hanya dipilih dari dropdown. Ini bukan kontrol akses: siapa pun bisa memilih Admin.
- Data hanya ada di satu perangkat; validasi SPV/Admin tidak bisa dilakukan dari HP lain.
- Kuota localStorage terbatas (umumnya sekitar 5 MB), sehingga foto akan memenuhinya.
- Scan barcode dari foto bergantung pada `BarcodeDetector` (tidak tersedia di semua browser).
- Master bawaan masih data contoh.

## Langkah berikutnya yang disarankan

Deploy versi `web/` beserta `server/` (lihat [DEPLOY.md](DEPLOY.md)).

## Status aplikasi web

Belum di-deploy. Dockerfile dan docker-compose belum dicoba dijalankan. Harga dan tonase dihitung di HP, belum dihitung ulang di server. Login pertama perlu koneksi.
