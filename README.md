# Reject-all2027

Dua versi form tersedia. `web/` (React + TypeScript + Vite, offline, opsional server di `server/`) adalah versi baru; lihat [DEPLOY.md](DEPLOY.md). `form-reject_versi_4.html` adalah versi lama yang tetap berfungsi.

Tes versi baru: `npm ci` di `web/` dan `server/`, `npm test` di `server/` (PostgreSQL dan Redis untuk tes; isinya dihapus), dan `tests/web.py` (petunjuk di dalam file).

Form temuan reject pipa dan fitting per plant. Satu file HTML, tanpa build: buka `form-reject_versi_4.html` di browser.

Peran: PIC (input; bisa memperbaiki miliknya sendiri selama 24 jam), SPV (edit dan hapus temuan di plant-nya; mengatur rak, coretan, dan item bagiannya lewat Setting, item tidak bisa dihapus), Admin (semua data dan master), SPV QA (reject Produksi di plant-nya), Manager (dashboard), Teknisi (sambungan). Tidak ada tahap validasi: temuan langsung sah.

Pada versi lama, data disimpan di `localStorage` perangkat, tanpa server, login, atau sinkronisasi antar HP. Versi `web/` bisa memakai server di `server/` untuk login dan sinkronisasi.

`Dashboard (1).html` adalah halaman dashboard untuk Google Apps Script; `Code.gs`-nya tidak ada di repo ini. Dibuka langsung di browser, ia menampilkan data contoh.

Tes: `python3 tests/smoke.py` dan `python3 tests/dashboard.py` (butuh Playwright dan Chromium).

Dokumen lain: [ARCHITECTURE.md](ARCHITECTURE.md), [CHANGELOG.md](CHANGELOG.md), [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md).

## Sambungan Google Sheet (mode online)

Masuk sebagai **Teknisi** → Setting → **Google Sheet** → ikuti tiga langkahnya: salin script, pasang di Google Sheet, tempel link. Tombol siapkan membuat tab yang belum ada. Inputan masuk ke tab `Data`; master diambil otomatis dari tab `Jenis_item`, `Master`, `Jenis_defect`, `Kategori_defect`, `Rak`, dan `Coretan`. Login, user, PIN, plant, dan PIC tetap di Supabase.

## Susunan yang dipakai sekarang

| Bagian | Tempat |
|---|---|
| Aplikasi (web) | GitHub Pages, branch `gh-pages`, dibangun dengan `VITE_API_URL=https://zuxexuxbmqdpfggmpgum.supabase.co/functions/v1/api` |
| Server dan database | Supabase project `reject-all`: Edge Function `api` dan Postgres |

Kode servernya sama dengan `server/`. Setelah mengubah `server/`, jalankan `npm run edge`, lalu deploy isi `supabase/functions/api` sebagai fungsi `api` (Verify JWT mati, karena aplikasi memeriksa login sendiri). Tidak ada kata sandi yang perlu diisi. Sandi Admin dibuat lewat tautan sekali pakai `#mulai=<kode>`; hash SHA-256 kodenya disimpan di tabel `config`, kunci `kodeAwal`: `{"sidik": "...", "sampai": <waktu habis, milidetik>}`.

Aplikasi yang sama juga bisa ditampilkan dari Vercel, dengan server dan data yang sama: [MIGRASI.md](MIGRASI.md).

## Login

PIC, SPV, dan SPV QA memilih plant dan nama, mengisi PIN 3 angka, lalu menekan Masuk (satu form) (PIN lama 6 angka berlaku sampai diganti). PIN hanya diminta sekali per HP, sampai Keluar atau PIN diganti Admin; Admin, Manager, dan Teknisi masuk ulang tiap 30 hari. PIN dibuat Admin di Setting → User & PIN (bisa sekaligus untuk semua, hasilnya diunduh sebagai Excel). Admin, Manager, dan Teknisi memakai kata sandi. Salah 10 kali: terkunci 15 menit. Daftar nama terlihat oleh siapa pun yang membuka alamat aplikasi.
