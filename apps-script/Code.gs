/**
 * PENGHUBUNG APLIKASI TEMUAN REJECT dengan Google Sheet dan Google Drive.
 *
 * Cara pasang (sekali saja):
 *  1. Google Sheet → Ekstensi → Apps Script → hapus isi lama → tempel seluruh file ini → Save.
 *  2. Deploy → New deployment → Web app. Execute as: Me. Who has access: Anyone. → Deploy → izinkan.
 *  3. Salin link /exec → tempel di aplikasi: masuk sebagai Teknisi → Setting → Excel & Sheet.
 *  Tab master (Jenis_item, Master, Jenis_defect, Kategori_defect, Rak, Coretan) dibuat otomatis dari aplikasi.
 *
 * Memperbarui script: tempel yang baru, lalu Deploy → Manage deployments → Edit → New version.
 * (Jangan New deployment: link-nya akan berubah.)
 *
 * Yang boleh diubah hanya bagian KONFIGURASI.
 */
// ===== KONFIGURASI =====
const KUNCI = 'GANTI-DENGAN-KUNCI-ACAK';
const FOLDER = 'Foto Reject';
const SHEET_DATA = 'Data';
// kiri: nama baku (jangan diubah). kanan: nama tab di Sheet Anda.
const TAB_MASTER = {
  Jenis_item: 'Jenis_item',
  Master: 'Master',
  Jenis_defect: 'Jenis_defect',
  Kategori_defect: 'Kategori_defect',
  Rak: 'Rak',
  Coretan: 'Coretan'
};
// ===== AKHIR KONFIGURASI =====
const VERSI = 2;

/** Menu di Google Sheet: Temuan Reject → Cek konfigurasi. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Temuan Reject').addItem('Cek konfigurasi', 'cekKonfigurasi').addToUi();
}
function cekKonfigurasi() {
  const pesan = [KUNCI.length < 16 || KUNCI.indexOf('GANTI') === 0 ? '✗ KUNCI belum terisi. Pakai tombol Salin script di aplikasi.' : '✓ KUNCI terisi'];
  Object.keys(TAB_MASTER).forEach(function (k) {
    const n = baca(TAB_MASTER[k]).length - 1;
    pesan.push((n > 0 ? '✓ ' : '– ') + TAB_MASTER[k] + ': ' + (n > 0 ? n + ' baris' : 'belum ada isi'));
  });
  pesan.push('– ' + SHEET_DATA + ': ' + Math.max(0, baca(SHEET_DATA).length - 1) + ' temuan');
  SpreadsheetApp.getUi().alert('Temuan Reject', pesan.join('\n'), SpreadsheetApp.getUi().ButtonSet.OK);
}

/** Jalankan sekali dari editor (tombol Run) untuk memberi izin. */
function siapkan() {
  Logger.log('Folder foto: ' + folder().getUrl());
  const s = SpreadsheetApp.getActiveSpreadsheet();
  Logger.log('Spreadsheet: ' + (s ? s.getName() : 'tidak ada (pasang lewat Ekstensi → Apps Script di Sheet)'));
}

function doPost(e) {
  try {
    const b = JSON.parse(e.postData.contents);
    if (KUNCI.length < 16 || KUNCI.indexOf('GANTI') === 0) return balas({ error: 'KUNCI di Code.gs belum diganti (minimal 16 karakter)' });
    if (b.kunci !== KUNCI) return balas({ error: 'Kunci salah' });
    if (b.aksi === 'cek') {
      const s = SpreadsheetApp.getActiveSpreadsheet();
      return balas({ ok: true, folder: folder().getName(), sheet: s ? s.getName() : '', url: s ? s.getUrl() : '', versi: VERSI });
    }
    if (b.aksi === 'simpan') return balas({ id: simpan(b.nama, b.mime, b.isi) });
    if (b.aksi === 'ambil') return balas(ambil(b.id));
    if (b.aksi === 'tulis') return balas(tulis(b.kepala, b.baris, b.hapus));
    if (b.aksi === 'master') {
      const tab = {};
      Object.keys(TAB_MASTER).forEach(function (k) { tab[k] = baca(TAB_MASTER[k]); });
      return balas({ tab: tab });
    }
    if (b.aksi === 'siapkan') return balas(siapkanTab(b.tab));
    return balas({ error: 'Aksi tidak dikenal' });
  } catch (x) {
    return balas({ error: String(x && x.message || x) });
  }
}

function balas(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function buku() {
  const s = SpreadsheetApp.getActiveSpreadsheet();
  if (!s) throw new Error('Script tidak dipasang dari Google Sheet (Ekstensi → Apps Script)');
  return s;
}

/** Seluruh isi sheet termasuk judul. Sheet yang tidak ada dianggap kosong. */
function baca(nama) {
  const s = buku().getSheetByName(nama);
  return s && s.getLastRow() ? s.getDataRange().getValues() : [];
}

/** Buat tab yang belum ada atau masih kosong. Tab yang sudah berisi tidak disentuh. */
function siapkanTab(tab) {
  const kunci = LockService.getScriptLock();
  kunci.waitLock(10000);
  try {
    const dibuat = [], ada = [];
    Object.keys(TAB_MASTER).forEach(function (k) {
      if (!tab[k]) return;
      const s = buku().getSheetByName(TAB_MASTER[k]) || buku().insertSheet(TAB_MASTER[k]);
      if (s.getLastRow()) { ada.push(TAB_MASTER[k]); return; }
      const isi = tab[k].map(function (r) { return r.map(sel); });
      s.getRange(1, 1, isi.length, isi[0].length).setValues(isi);
      s.getRange(1, 1, 1, isi[0].length).setFontWeight('bold').setBackground('#213a37').setFontColor('#ffffff');
      s.setFrozenRows(1);
      dibuat.push(TAB_MASTER[k]);
    });
    pilihan('Master', 1, 'Jenis_item', 1);
    return { dibuat: dibuat, ada: ada };
  } finally {
    kunci.releaseLock();
  }
}

/** Dropdown: kolom di tab "ke" mengambil pilihan dari kolom di tab "dari". Isian lain tetap boleh. */
function pilihan(ke, kolomKe, dari, kolomDari) {
  const a = buku().getSheetByName(TAB_MASTER[ke]), b = buku().getSheetByName(TAB_MASTER[dari]);
  if (!a || !b) return;
  const aturan = SpreadsheetApp.newDataValidation().requireValueInRange(b.getRange(2, kolomDari, 500, 1), true).setAllowInvalid(true).build();
  a.getRange(2, kolomKe, Math.max(1, a.getMaxRows() - 1), 1).setDataValidation(aturan);
}

/** Teks dari HP tidak boleh menjadi rumus, dan nomor panjang tetap tersimpan sebagai teks. */
function sel(v) {
  if (typeof v !== 'string') return v;
  const t = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(v);
  if (t) return new Date(+t[3], +t[1] - 1, +t[2]);
  return /^[=+\-@\t\r]/.test(v) || /^\d{2,}$/.test(v) ? "'" + v : v;
}

/** Tambah atau timpa baris menurut ID_Temuan; kolom dicocokkan lewat judul, kolom lain tidak disentuh. */
function tulis(kepala, baris, hapus) {
  const kunci = LockService.getScriptLock();
  kunci.waitLock(10000);
  try {
    const s = buku().getSheetByName(SHEET_DATA) || buku().insertSheet(SHEET_DATA);
    const judul = s.getLastColumn() ? s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); }) : [];
    const baru = kepala.filter(function (k) { return judul.indexOf(k) < 0; });
    if (baru.length) {
      s.getRange(1, judul.length + 1, 1, baru.length).setValues([baru]);
      Array.prototype.push.apply(judul, baru);
    }
    const kolomId = judul.indexOf('ID_Temuan');
    const idMasuk = kepala.indexOf('ID_Temuan');
    const ids = s.getLastRow() > 1 ? s.getRange(2, kolomId + 1, s.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
    baris.forEach(function (b) {
      let n = ids.indexOf(String(b[idMasuk]));
      if (n < 0) n = ids.push(String(b[idMasuk])) - 1;
      const rentang = s.getRange(n + 2, 1, 1, judul.length);
      const isi = rentang.getValues()[0];
      const rumus = rentang.getFormulas()[0];
      rumus.forEach(function (f, i) { if (f) isi[i] = f; });
      kepala.forEach(function (k, i) { isi[judul.indexOf(k)] = sel(b[i]); });
      rentang.setValues([isi]);
    });
    (hapus || []).map(function (id) { return ids.indexOf(String(id)); })
      .filter(function (n) { return n >= 0; })
      .sort(function (a, b) { return b - a; })
      .forEach(function (n) { s.deleteRow(n + 2); });
    return { ok: true };
  } finally {
    kunci.releaseLock();
  }
}

function folder() {
  const ada = DriveApp.getFoldersByName(FOLDER);
  return ada.hasNext() ? ada.next() : DriveApp.createFolder(FOLDER);
}

/** Nama file sama = kiriman ulang: kembalikan file yang sudah ada, jangan menggandakan. */
function simpan(nama, mime, isi) {
  const kunci = LockService.getScriptLock();
  kunci.waitLock(10000);
  try {
    const f = folder();
    const ada = f.getFilesByName(nama);
    if (ada.hasNext()) return ada.next().getId();
    return f.createFile(Utilities.newBlob(Utilities.base64Decode(isi), mime, nama)).getId();
  } finally {
    kunci.releaseLock();
  }
}

/** Hanya file di dalam folder foto yang boleh dibaca. */
function ambil(id) {
  const file = DriveApp.getFileById(id);
  const tujuan = folder().getId();
  const induk = file.getParents();
  while (induk.hasNext()) {
    if (induk.next().getId() === tujuan) return { isi: Utilities.base64Encode(file.getBlob().getBytes()) };
  }
  return { error: 'File bukan bagian dari folder foto' };
}
