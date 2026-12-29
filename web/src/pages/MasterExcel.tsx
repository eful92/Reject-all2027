import { useEffect, useState } from 'react';
import { bolehItem, lines, type Master, type User } from '../domain';
import { bacaMaster, unduhMaster } from '../excel';
import { dariTeks, jenisPilihan, rapikanMaster } from '../bacaMaster';
import { bandingMaster, type Beda } from '../banding';
import { bandingPlant, gabungMaster, keTab, terapkanPlant } from '../../../server/src/master.js';

const PETUNJUK = [
  'Template master aplikasi Temuan Reject',
  'Isi atau ubah tab lain, simpan, lalu upload lagi di Setting → Update massal. File ini juga bisa diunggah ke Google Drive dan dibuka sebagai Google Sheet.',
  'Jangan mengubah nama tab dan judul kolom di baris pertama. Urutan kolom boleh berubah.',
  'Jenis_item: Kelompok diisi Pipa Standart, Pipa Project, atau Fitting (kosong = berdiri sendiri di form). Satuan diisi BTG atau BX.',
  'Master: satu baris per item. Item berlaku untuk semua plant yang jenis itemnya aktif. BERAT dalam kg per batang/box, HARGA dalam rupiah.',
  'Jenis_defect: Asal Reject diisi Produksi, Warehouse, atau Antar Site. jenis_Fisik diisi Pipa, Fitting, atau Semua.',
  'Kategori_defect: jenis handling. Berlaku untuk diisi nama jenis item atau Semua.',
  'Rak: huruf depan kode rak menjadi area di dashboard. Contoh A1-B1 masuk Area A.',
  'Coretan: warna standar coretan tiap plant.',
  'Tab yang kosong tidak menghapus apa pun di aplikasi.',
];
const NAMA: Record<string, string> = { Jenis_item: 'jenis item', Master: 'item', Jenis_defect: 'jenis defect', Kategori_defect: 'kategori', Rak: 'rak', Coretan: 'coretan' };
export const ringkasJumlah = (j: Record<string, number>) => Object.entries(j).filter(x => x[1]).map(([t, n]) => `${n.toLocaleString('id-ID')} ${NAMA[t] || t}`).join(', ');

const TANYA: [string, string][] = [
  ['Ganti harga atau berat', 'Tab Master, ubah kolom HARGA atau BERAT di baris itemnya.'],
  ['Tambah item baru', 'Tab Master, tambah baris di paling bawah. Boleh copy-paste ribuan baris.'],
  ['Item untuk plant tertentu saja', 'Atur di menu Jenis item: matikan jenis yang tidak ada di plant itu. Daftar item cukup satu untuk semua plant.'],
  ['Ganti daftar rak atau coretan', 'Tab Rak atau Coretan. Isi lengkap, karena daftar lama plant itu diganti seluruhnya.'],
  ['Hapus item', 'Tidak lewat Excel. Hapus di menu Item, supaya tidak ada yang terhapus tanpa sengaja.'],
];

const TANYA_SPV: [string, string][] = [TANYA[0], TANYA[1], ['Ganti daftar rak atau coretan', 'Tab Rak atau Coretan. Isi lengkap, karena daftar lama diganti seluruhnya.'], ['Hapus item', 'Item dipakai bersama semua plant, jadi hanya Admin yang bisa menghapus.']];
const TAB_SPV = ['Master', 'Rak', 'Coretan'];

/** Update massal dengan satu file Excel: unduh, ubah, upload, periksa, baru simpan. */
export default function MasterExcel({ master, onTerapkan, awal, spv }: { spv?: User; master: Master; onTerapkan: (m: Master) => Promise<void>; awal?: File | null }) {
  const [pesan, setPesan] = useState('');
  const [cek, setCek] = useState<{ file: string; hasil: Master; beda: Beda[]; salah: string[]; jumlah: Record<string, number>; catatan: string[]; tanpaJenis: number } | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [mentah, setMentah] = useState<{ nama: string; lembar: Record<string, unknown[][]> } | null>(null);
  const [jenis, setJenis] = useState('');
  const [teks, setTeks] = useState('');
  /** SPV hanya mengunduh dan mengubah rak, coretan, dan item bagiannya sendiri. */
  const bolehSpv = spv && bolehItem(master, spv);
  const isiFile = () => {
    if (!spv) return keTab(master);
    const d = master.plant[spv.plant];
    const t = keTab({ ...master, plant: { [spv.plant]: { ...d, item: lines(d.item).filter(l => { const v = l.split('|').map(x => x.trim()); return bolehSpv!(v[0], v[1]); }).join('\n') } } });
    return Object.fromEntries(TAB_SPV.map(k => [k, t[k]]));
  };
  const unduh = () => unduhMaster(isiFile(), spv ? PETUNJUK.filter(x => !/^(Jenis_|Kategori_)/.test(x)) : PETUNJUK).then(() => setPesan('File master-reject.xlsx sudah diunduh. Buka di Excel, lalu lanjut ke langkah 2.'), () => setPesan('File Excel tidak bisa dibuat. Coba lagi saat online.'));
  const impor = async (file?: File) => {
    if (!file) return;
    setPesan('Membaca file…'); setCek(null);
    try { olah(file.name, await bacaMaster(file)); }
    catch (e) { setPesan(/format lama/.test((e as Error).message) ? (e as Error).message : 'File tidak bisa dibaca. Simpan sebagai Excel (.xlsx) atau CSV, lalu upload lagi. Bisa juga copy isinya dan tempel di bawah.'); }
  };
  const olah = (nama: string, lembar: Record<string, unknown[][]>, untuk = '') => {
    const b = rapikanMaster(lembar, master, untuk);
    if (spv) b.tab = Object.fromEntries(TAB_SPV.filter(k => b.tab[k]).map(k => [k, b.tab[k]]));
    setMentah({ nama, lembar }); setJenis(untuk);
    if (b.galat) { setCek(null); return setPesan(b.galat); }
    const h = gabungMaster(master, b.tab);
    if (spv) { const x = terapkanPlant(master, spv.plant, bandingPlant(master, h.master, spv.plant), bolehSpv!); h.master = x.master; h.salah.push(...x.salah); }
    setPesan(''); setCek({ file: nama, hasil: h.master, beda: bandingMaster(master, h.master), salah: h.salah, jumlah: h.jumlah, catatan: b.catatan, tanpaJenis: b.tanpaJenis });
  };
  // hasil baca muncul di bawah layar HP: gulir ke sana supaya terlihat
  useEffect(() => { if (cek || (pesan && pesan !== 'Membaca file…')) document.querySelector('.semuamaster :is(.periksa,.laporan)')?.scrollIntoView({ block: cek ? 'start' : 'center', behavior: 'smooth' }); }, [cek, pesan]);
  useEffect(() => { if (awal) impor(awal); }, [awal]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = (x: number) => x.toLocaleString('id-ID');
  const hapus = cek?.beda.some(b => b.hapus);
  return (
    <div className="card semuamaster">
      <ol className="langkah3">
        <li><div><b>Unduh file Excel</b><p>{spv ? `Isinya item, rak, dan coretan ${spv.plant} yang sekarang dipakai.` : 'Isinya semua master yang sekarang dipakai.'}</p><button type="button" className="add" onClick={unduh}>Unduh Excel</button></div></li>
        <li><div><b>Ubah di Excel, lalu simpan</b><p>Boleh juga memakai file sendiri. Yang wajib ada hanya kolom nama item; jenis, sub kategori, article, berat, dan harga dibaca kalau ada. Item berlaku untuk semua plant.</p>
          <details><summary>Mau mengubah apa?</summary><dl>{(spv ? TANYA_SPV : TANYA).map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></details></div></li>
        <li><div><b>Upload file yang sudah diubah</b><p>Belum langsung disimpan. Anda bisa memeriksa perubahannya dulu.</p>
          <label className="unggah">Pilih file Excel atau CSV<input type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv" aria-label="Import semua master" onChange={e => { impor(e.target.files?.[0]); e.target.value = ''; }} /></label>
          <details className="tempel"><summary>Atau tempel dari Excel / Google Sheet</summary><textarea rows={5} aria-label="Tempel isi tabel" placeholder="Blok tabel di Excel beserta judul kolomnya, copy, lalu tempel di sini" value={teks} onChange={e => setTeks(e.target.value)} /><button type="button" className="add" disabled={!teks.trim()} onClick={() => olah('Tempelan', { Tempelan: dariTeks(teks) })}>Periksa tempelan</button></details></div></li>
      </ol>
      {pesan && <p className="laporan" role="status">{pesan}</p>}
      {cek && (
        <div className="periksa" role="status">
          <h3>Periksa dulu</h3>
          <p>{cek.file}. Terbaca: {ringkasJumlah(cek.jumlah) || 'tidak ada isi'}.</p>
          {cek.tanpaJenis > 0 && mentah && <label className="tanpajenis">{n(cek.tanpaJenis)} item tidak punya jenis item. Masukkan ke:<select value={jenis} onChange={e => olah(mentah.nama, mentah.lembar, e.target.value)}><option value="">Pilih jenis item (kalau tidak, dilewati)</option>{jenisPilihan(master).filter(x => !bolehSpv || bolehSpv(x, '')).map(x => <option key={x}>{x}</option>)}</select></label>}
          {cek.catatan.length > 0 && <ul className="catatanimpor">{cek.catatan.map(x => <li key={x}>{x}</li>)}</ul>}
          {cek.beda.length ? <table><thead><tr><th>Data</th><th>Baru</th><th>Diubah</th><th>Dihapus</th></tr></thead>
            <tbody>{cek.beda.map(b => <tr key={b.nama}><td>{b.nama}</td><td>{n(b.baru)}</td><td>{n(b.ubah)}</td><td className={b.hapus ? 'awas' : ''}>{n(b.hapus)}</td></tr>)}</tbody></table>
            : <p><b>Tidak ada perubahan.</b> Isi file sama dengan yang sekarang.</p>}
          {cek.beda.some(b => b.contoh.length) && <details open><summary>Contoh perubahan</summary><ul>{cek.beda.flatMap(b => b.contoh).map(x => <li key={x}>{x}</li>)}</ul></details>}
          {cek.salah.length > 0 && <details className="dilewati" open><summary>{n(cek.salah.length)} baris dilewati karena salah isi</summary><ul>{cek.salah.slice(0, 8).map(x => <li key={x}>{x}</li>)}{cek.salah.length > 8 && <li>dan {n(cek.salah.length - 8)} baris lain</li>}</ul><p>Baris lain tetap bisa disimpan. Perbaiki di Excel lalu upload lagi bila perlu.</p></details>}
          {hapus && <p className="err">Ada data yang akan dihapus. Pastikan memang disengaja.</p>}
          <div className="duatombol">
            <button type="button" onClick={() => setCek(null)}>Batal</button>
            {cek.beda.length > 0 && <button type="button" className="ok" disabled={sibuk} onClick={async () => { setSibuk(true); await onTerapkan(cek.hasil); setSibuk(false); setCek(null); setTeks(''); setPesan('Perubahan sudah disimpan dan dikirim ke semua HP.'); }}>{sibuk ? 'Menyimpan…' : 'Terapkan dan simpan'}</button>}
          </div>
        </div>
      )}
    </div>
  );
}
