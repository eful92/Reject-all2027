import { useState } from 'react';
import type { Master } from '../domain';
import { bacaMaster, unduhMaster } from '../excel';
import { gabungMaster, keTab, TAB } from '../../../server/src/master.js';

const PETUNJUK = [
  'Template master aplikasi Temuan Reject',
  'Isi atau ubah tab lain, simpan, lalu import lagi di Setting → Excel & Sheet. File ini juga bisa diunggah ke Google Drive dan dibuka sebagai Google Sheet.',
  'Jangan mengubah nama tab dan judul kolom di baris pertama. Urutan kolom boleh berubah.',
  'Jenis_item: Kelompok diisi Pipa Standart, Pipa Project, atau Fitting (kosong = berdiri sendiri di form). Satuan diisi BTG atau BX.',
  'Master: satu baris per item. Kolom Plant kosong = semua plant; beberapa plant dipisah koma. BERAT dalam kg per batang/box, HARGA dalam rupiah.',
  'Jenis_defect: Asal Reject diisi Produksi, Warehouse, atau Antar Site. jenis_Fisik diisi Pipa, Fitting, atau Semua.',
  'Kategori_defect: jenis handling. Berlaku untuk diisi nama jenis item atau Semua.',
  'Rak: huruf depan kode rak menjadi area di dashboard. Contoh A1-B1 masuk Area A.',
  'Coretan: warna standar coretan tiap plant.',
  'Tab yang kosong tidak menghapus apa pun di aplikasi.',
];
const NAMA: Record<string, string> = { Jenis_item: 'jenis item', Master: 'item', Jenis_defect: 'jenis defect', Kategori_defect: 'kategori', Rak: 'rak', Coretan: 'coretan' };
export const ringkasJumlah = (j: Record<string, number>) => Object.entries(j).filter(x => x[1]).map(([t, n]) => `${n.toLocaleString('id-ID')} ${NAMA[t] || t}`).join(', ');

/** Semua master dalam satu file Excel. */
export default function MasterExcel({ master, onUbah }: { master: Master; onUbah: (m: Master) => void }) {
  const [pesan, setPesan] = useState<{ teks: string; salah: string[] }>({ teks: '', salah: [] });
  const unduh = () => unduhMaster(keTab(master), PETUNJUK).then(() => setPesan({ teks: 'File master-reject.xlsx diunduh.', salah: [] }), () => setPesan({ teks: 'File Excel tidak bisa dibuat. Coba lagi saat online.', salah: [] }));
  const impor = async (file?: File) => {
    if (!file) return;
    setPesan({ teks: 'Membaca file…', salah: [] });
    try {
      const tab = await bacaMaster(file);
      if (!Object.keys(TAB).some(t => tab[t])) return setPesan({ teks: 'Tidak ada tab master di file ini. Pakai template dari tombol Unduh.', salah: [] });
      const h = gabungMaster(master, tab);
      if (h.berubah) onUbah(h.master);
      setPesan({ teks: `Terbaca: ${ringkasJumlah(h.jumlah) || 'tidak ada isi'}. ${h.berubah ? 'Tekan Simpan perubahan.' : 'Sudah sama dengan aplikasi.'}`, salah: h.salah });
    } catch { setPesan({ teks: 'File tidak bisa dibaca. Pakai file .xlsx.', salah: [] }); }
  };
  return (
    <div className="card semuamaster">
      <div className="ch"><b>Semua master dalam satu Excel</b><small>Jenis item, item, defect, kategori, rak, dan coretan. Unduh, isi, lalu import.</small></div>
      <div className="duatombol">
        <button type="button" onClick={unduh}>Unduh template</button>
        <label>Import Excel<input type="file" accept=".xlsx" aria-label="Import semua master" onChange={e => { impor(e.target.files?.[0]); e.target.value = ''; }} /></label>
      </div>
      {pesan.teks && <div className="laporan" role="status"><p>{pesan.teks}</p>{pesan.salah.slice(0, 8).map(x => <small key={x}>{x}</small>)}{pesan.salah.length > 8 && <small>dan {pesan.salah.length - 8} baris lain</small>}</div>}
    </div>
  );
}
