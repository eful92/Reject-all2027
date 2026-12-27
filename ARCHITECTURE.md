# Arsitektur

Satu file: CSS, markup, dan JavaScript murni di `form-reject_versi_4.html`. Satu-satunya dependensi luar: Google Fonts.

## Penyimpanan (localStorage)

| Kunci | Isi |
|---|---|
| `rj_master2` | Master: PIC, item, warna, rak per plant; defect, kategori, user |
| `rj_data` | Daftar temuan, termasuk foto (JPEG base64, maks. 640 px) |
| `rj_user` | User yang terakhir dipilih |

Master berupa teks: satu baris per entri, kolom dipisah `|`.

## Status temuan

Temuan langsung sah (`Tervalidasi`) begitu disimpan. SPV dan Admin dapat mengedit atau menghapus; PIC hanya temuannya sendiri dalam 24 jam; hapus hanya menandai (`Dihapus`). Status `Ditolak` hanya ada pada data lama dan tidak dihitung di dashboard.

Area = huruf depan kode rak (`areaRak` di `web/src/domain.ts` dan dashboard): `A1-B1` → A.

## API dan database

Belum ada.

## Deployment

File statis; bisa ditaruh di hosting statis apa pun.

## Aplikasi web (`web/`, `server/`)

- Data lokal di IndexedDB (`records`, `photos`, `outbox`, `kv`); TanStack Query sebagai cache di memori.
- Tab Dashboard memakai `Dashboard (1).html` (disalin saat build, ditampilkan dalam iframe, membaca IndexedDB). File yang sama tetap bisa dipakai di Apps Script.
- Halaman Data, Setting, Dashboard dimuat terpisah; daftar tampil 30 per muat; foto dibaca saat mendekati layar; pencarian di-debounce 200 ms.
- Foto maks. 640 px, WebP (JPEG bila browser tidak bisa membuat WebP). Server juga menerima AVIF, tetapi aplikasi tidak membuatnya.
- Mode online: perubahan masuk antrian (`outbox`), dikirim saat ada sinyal; yang diambil hanya perubahan sejak `rev` terakhir, tiap 30 detik.
- Server: Node, PostgreSQL, Redis (sesi, batas percobaan sandi, cache). Peran dan plant diperiksa di server.
- Antrian disimpan per nama. Di HP yang dipakai bergantian, data yang belum terkirim tetap ada dan terkirim saat nama itu masuk lagi; layar login dan tombol Keluar memberi tahu.
- Antrian dikirim selama aplikasi terbuka (saat tersambung lagi, saat dibuka, dan tiap 30 detik), tidak saat aplikasi tertutup.
- Bentrok (status sudah diubah orang lain, master diubah perangkat lain): server menang, pengguna diberi tahu.

## Sambungan Google Sheet

| Data | Tempat utama | Keterangan |
|---|---|---|
| Login, sandi, PIN, sesi, user, plant, PIC | Supabase | diatur di Setting |
| Jenis item, master item, defect, kategori, rak, coretan | Google Sheet (tab di `TAB`, `server/src/master.js`) | diambil otomatis tiap 5 menit saat aplikasi dipakai; Supabase menyimpan salinannya |
| Inputan temuan | Google Sheet (`Data`) | ditulis otomatis; Supabase menyimpan salinan kerja untuk offline, edit, dan hak akses |

Perubahan baris di sheet `Data` tidak kembali ke aplikasi: edit dan hapus dilakukan di aplikasi.

| Bagian | Isi |
|---|---|
| Tabel `config` | `url` Web app dan `kunci` bersama. RLS aktif tanpa policy; hanya server yang membaca. |
| `records.sheet_rev` | rev terakhir yang tertulis di sheet. `rev > sheet_rev` berarti masih menunggu. |
| `server/src/sheet.js` | Mengirim per 50 baris dari view `rekap_temuan`. Dipanggil setelah tiap penulisan; gagal tidak membatalkan simpan. |
| `server/src/master.js` | Menggabungkan sheet ke master: sheet menang, sel atau sheet kosong tidak menghapus, item yang hilang dari sheet ikut dihapus. |
| `apps-script/Code.gs` | Aksi `cek`, `simpan`, `ambil` (foto), `tulis` (upsert per `ID_Temuan`, hapus yang `Dihapus`), `master`. |

API khusus peran Teknisi: `GET /teknis`, `PUT /teknis {url}` (hanya `https://script.google.com/…/exec`), `POST /teknis/kirim`, `POST /teknis/master`. Akun Teknisi bernama tetap, berhak setingkat Admin, sandinya diatur lewat `POST /password`. Link dari aplikasi mengalahkan env `DRIVE_SCRIPT_URL`.
