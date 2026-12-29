import { useEffect, useRef, useState, type CSSProperties, useDeferredValue, useMemo } from 'react';
import { putKv } from '../db';
import { areaRak, aturJenis, bagianPlant, J, KELOMPOK, lines, P, plantList, ROLES, users, type Master, type User } from '../domain';
import { enqueue } from '../sync';
import { bacaExcel, unduhTemplate } from '../excel';
import { gabung, type Aturan } from '../impor';
import Teknis from './Teknis';
import { adaContoh, cekSiap, hapusContoh, salinItem, statusSetting } from '../siap';
import { useHp } from '../layar';
import JenisItem from './JenisItem';
import SandiUser from './SandiUser';
import MasterExcel from './MasterExcel';
import { dariTabel, kelompokItem, keTabel, KOLOM_ITEM, lengkapiItem, sheetTabel, subDari, subItem } from '../masterItem';

type Menu = { id: number; nama: string; ringkas: string; jelas: string; ikon: string };
const MENU: { judul: string; isi: Menu[] }[] = [
  { judul: 'Isi banyak sekaligus', isi: [
    { id: 7, nama: 'Update massal', ringkas: 'Ribuan data lewat satu file Excel', jelas: 'Tambah atau ubah ribuan data sekaligus lewat satu file Excel. Ikuti tiga langkah ini.', ikon: 'M12 16V4m0 0L8 8m4-4 4 4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4' },
    { id: 8, nama: 'Google Sheet', ringkas: 'Master dan rekap otomatis', jelas: 'Bila tersambung, master diatur dari Google Sheet dan setiap temuan tertulis ke sana otomatis.', ikon: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14' },
  ] },
  { judul: 'Pilihan di form PIC', isi: [
    { id: 0, nama: 'Jenis item', ringkas: 'Produk yang bisa dilaporkan', jelas: 'Produk yang bisa dipilih PIC di form. Matikan yang tidak ada di plant itu.', ikon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
    { id: 3, nama: 'Item', ringkas: 'Nama barang, berat, harga', jelas: 'Daftar barang beserta berat dan harganya. Tonase dan nilai kerugian dihitung dari sini.', ikon: 'M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10' },
    { id: 6, nama: 'Rak', ringkas: 'Lokasi asal pipa', jelas: 'Lokasi asal pipa reject. Cukup isi hurufnya: A, B, C. Kalau diisi A1-B1, dashboard tetap menghitungnya sebagai A.', ikon: 'M4 3v18M20 3v18M4 8h16M4 15h16' },
    { id: 2, nama: 'Coretan', ringkas: 'Warna tanda pada pipa', jelas: 'Warna tanda pada pipa reject yang bisa dipilih PIC. Tiap plant boleh berbeda.', ikon: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3' },
    { id: 4, nama: 'Defect & handling', ringkas: 'Jenis kerusakan dan penyebabnya', jelas: 'Jenis kerusakan dan penyebabnya (handling). Berlaku untuk semua plant.', ikon: 'M12 3 2 20h20zM12 10v4m0 3v.5' },
  ] },
  { judul: 'Orang', isi: [
    { id: 5, nama: 'User & PIN', ringkas: 'Siapa yang bisa masuk', jelas: 'Siapa yang boleh masuk, perannya, dan plant-nya. Setelah menambah orang: simpan, lalu buat PIN di bawah.', ikon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0' },
  ] },
];
const SEMUA_MENU = MENU.flatMap(g => g.isi);
const PER_PLANT = [0, 2, 3, 6];
/** Menu Setting -> tab di Google Sheet yang mengaturnya. */
const DARI_SHEET: Record<number, string> = { 0: 'Jenis_item', 2: 'Coretan', 3: 'Master', 4: 'Jenis_defect', 6: 'Rak' };
const PERAN: [string, string][] = [
  ['PIC', 'Menginput temuan di plant-nya. Masuk dengan PIN.'], ['SPV', 'Melihat, mengubah, dan menghapus temuan di plant-nya. Masuk dengan PIN.'],
  ['SPV QA', 'Memantau reject asal Produksi di semua plant. Masuk dengan PIN.'], ['Manager', 'Melihat dashboard semua plant. Masuk dengan kata sandi.'], ['Admin', 'Mengatur semuanya. Masuk dengan kata sandi.'],
];
/** w: lebar kolom di layar lebar. setengah: di HP berbagi baris dengan kolom sebelah. */
type Col = { t: string; o?: readonly string[]; pilih?: (baris: string[]) => string[]; aktif?: (baris: string[]) => boolean; num?: boolean; kunci?: boolean; w?: string; setengah?: boolean; alias?: string; opsi?: (baris: string[]) => string[] };
const HAPUS = 'M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5';

/** Tabel berbasis teks "a|b|c" per baris. Baris kosong tidak ikut tersimpan. */
type TabelProps = { onMassal?: (f: File) => void; judul: string; berkas?: string; info: string; cols: Col[]; value: string; onChange: (v: string) => void; aturan?: Aturan; kelas?: string; tambah?: string; grup?: (v: string) => string };
function Tabel({ judul, berkas = judul, info, cols, value, onChange, aturan, kelas = '', tambah = '+ Tambah baris', grup, onMassal }: TabelProps) {
  const hp = useHp();
  const [buka, setBuka] = useState(0); // di HP baris diringkas; yang diketuk terbuka untuk diubah
  const id = useRef(0);
  const row = (v: string[]) => ({ id: ++id.current, v: cols.map((c, i) => v[i] || c.o?.[0] || '') });
  const [rows, setRows] = useState(() => lines(value).map(l => row(l.split('|'))));
  const commit = (next: typeof rows) => {
    setRows(next);
    onChange(next.filter(r => r.v.some((x, i) => !cols[i].o && x.trim())).map(r => r.v.map(x => x.replace(/[|\n]/g, ' ').trim()).join('|')).join('\n'));
  };
  const satu = cols.length === 1;
  const utama = cols.reduce((a, c, i) => (c.kunci ? i : a), 0);
  const [batas, setBatas] = useState(50); // daftar ribuan baris tidak dirender sekaligus
  const [laporan, setLaporan] = useState<{ teks: string; salah: string[]; file?: File } | null>(null);
  const kolom = satu ? [{ ...cols[0], kunci: true }] : cols;
  const nilaiRows = () => rows.map(r => r.v).filter(v => v.some((x, i) => !cols[i].o && x.trim()));
  const namaFile = (awalan: string) => `${awalan}-${berkas}.xlsx`.toLowerCase().replace(/\s+/g, '-');
  const unduh = (isi: string[][], nama: string) => unduhTemplate(cols.map(c => c.t), isi, nama).catch(() => setLaporan({ teks: 'File Excel tidak bisa dibuat. Coba lagi saat online.', salah: [] }));
  /** Semua data bawaan, dengan perubahan milik tabel ini di atasnya. */
  const semua = () => {
    const i = kolom.findIndex(c => c.kunci);
    const sendiri = nilaiRows();
    const punya = new Set(sendiri.map(r => r[i].toLowerCase()));
    return [...sendiri, ...aturan!.dasar!.filter(r => !punya.has(r[i].toLowerCase()))].sort((a, b) => `${a[0]}|${a[1]}|${a[i]}`.localeCompare(`${b[0]}|${b[1]}|${b[i]}`, 'id', { numeric: true }));
  };
  async function impor(file?: File) {
    if (!file) return;
    setLaporan({ teks: 'Membaca file…', salah: [] });
    try {
      // pilihan yang saling bergantung diperiksa oleh aturan.lengkapi, bukan per kolom
      const h = gabung(aturan?.lengkapi ? kolom.map(c => ({ ...c, pilih: undefined, o: c.opsi || c.alias ? undefined : c.o })) : kolom.map(c => ({ ...c, pilih: c.pilih && Object.keys(KELOMPOK) })), nilaiRows(), await bacaExcel(file, kolom.flatMap(c => [c.t, c.alias || '']).filter(Boolean), kolom.filter(c => c.kunci).map(c => c.t)), aturan);
      if (h.baru || h.diperbarui) commit(h.rows.map(row));
      setCari('');
      setLaporan({
        teks: `${h.baru} baru, ${h.diperbarui} diperbarui, ${h.sama} sudah ada (tidak digandakan)${h.salah.length ? `, ${h.salah.length} dilewati` : ''}.${h.baru || h.diperbarui ? ' Tekan Simpan perubahan.' : ''}`,
        salah: h.salah.slice(0, 5), file: h.salah.length ? file : undefined,
      });
    } catch (e) {
      setLaporan({ teks: `Gagal import: ${/Kolom /.test((e as Error).message) ? (e as Error).message : /format lama/.test((e as Error).message) ? (e as Error).message : 'file tidak bisa dibaca. Pakai file .xlsx.'}`, salah: [], file });
    }
  }
  const [cari, setCari] = useState('');
  const kata = useDeferredValue(cari.trim().toLowerCase()); // ketikan tidak menunggu ribuan baris disaring
  const jumlahSemua = useMemo(() => {
    if (!aturan?.dasar) return 0;
    const i = kolom.findIndex(c => c.kunci), nama = new Set(rows.map(r => r.v[i].toLowerCase()));
    return rows.length + aturan.dasar.filter(r => !nama.has(r[i].toLowerCase())).length;
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const tampil = rows.map((r, n) => ({ r, n })).filter(x => !kata || x.r.v.join(' ').toLowerCase().includes(kata));
  return (
    <div className={`card grup ${kelas}` + (satu ? ' satu' : '')} style={{ '--kolom': cols.filter(c => !c.pilih).map(c => c.w || 'minmax(0,1fr)').join(' ') } as CSSProperties}>
      <div className="ch"><b>{judul}<em>{rows.length}</em></b><small>{info}</small></div>
      <div className="excel-alat">
        <button type="button" onClick={() => unduh(nilaiRows(), namaFile('template'))}>Unduh Excel</button>
        <label>Upload Excel<input type="file" accept=".xlsx" aria-label={`Import Excel ${judul}`} onChange={e => { impor(e.target.files?.[0]); e.target.value = ''; }} /></label>
      </div>
      {aturan?.dasar && <button type="button" className="add semua" onClick={() => unduh(semua(), namaFile('master'))}>Unduh semua master ({jumlahSemua.toLocaleString('id-ID')} item)</button>}
      {laporan && <div className="laporan" role="status"><p>{laporan.teks}</p>{laporan.salah.map(x => <small key={x}>{x}</small>)}{onMassal && laporan.file && <button type="button" className="ok" onClick={() => onMassal(laporan.file!)}>Baca otomatis di Update massal</button>}</div>}
      {rows.length > 8 && <input type="search" className="cari" aria-label={`Cari di ${judul}`} placeholder="Cari…" value={cari} onChange={e => setCari(e.target.value)} />}
      {!tampil.length && <p className="kosong">{rows.length ? 'Tidak ada yang cocok.' : 'Belum ada isi.'}</p>}
      {satu && <Keping rows={tampil.map(x => x.r)} apa={cols[0].t.toLowerCase()} grup={grup} onHapus={id => commit(rows.filter(y => y.id !== id))}
        onTambah={baru => { const punya = new Set(rows.map(x => x.v[0].toLowerCase())); commit([...rows, ...baru.filter(x => !punya.has(x.toLowerCase())).map(x => row([x]))]); }} />}
      {!satu && tampil.slice(0, batas).map(({ r, n }) => hp && cols.length > 2 && buka !== r.id ? (
        <button type="button" className="tr brs" key={r.id} onClick={() => setBuka(r.id)}>
          <span><b>{r.v[utama] || 'Belum diberi nama'}</b><small>{cols.map((c, i) => (i === utama || !r.v[i] ? '' : c.num ? `${c.t.replace(/ \(.*/, '')} ${r.v[i]}` : r.v[i])).filter(Boolean).join(' · ')}</small></span><i>Ubah</i>
        </button>
      ) : (
        <div className="tr" key={r.id}>
          {!satu && <span className="no">Baris {n + 1}{hp && cols.length > 2 && <button type="button" className="selesai" onClick={() => setBuka(0)}>Selesai</button>}</span>}
          {cols.map((c, i) => {
            const set = (x: string) => commit(rows.map(y => {
              if (y.id !== r.id) return y;
              const v = y.v.map((z, j) => (j === i ? x : z));
              // pilihan turunan (sub kategori) menyesuaikan pilihan induknya
              cols.forEach((k, j) => { if (k.opsi && !k.opsi(v).includes(v[j])) v[j] = k.opsi(v)[0] || ''; });
              return { ...y, v };
            }));
            if (c.pilih) { // beberapa pilihan, disimpan dipisah koma; kosong = semua
              const dipilih = r.v[i].split(',').map(x => x.trim()).filter(Boolean);
              return (
                <div key={c.t} className="kolom" role="group" aria-label={c.t}><span>{c.t}</span>
                  {c.aktif && !c.aktif(r.v) ? <div className="pilihan"><em>Semua bagian</em></div> : (
                    <div className="pilihan">
                      {[...new Set([...c.pilih(r.v), ...dipilih])].map(o => {
                        const on = dipilih.includes(o);
                        return <button type="button" key={o} aria-pressed={on} className={on ? 'on' : ''} onClick={() => set((on ? dipilih.filter(x => x !== o) : [...dipilih, o]).join(', '))}>{o}</button>;
                      })}
                    </div>
                  )}
                </div>
              );
            }
            return (
              <label key={c.t} className={c.setengah ? 'setengah' : undefined}><span>{c.t}</span>
                {c.o ? <select value={r.v[i]} onChange={e => set(e.target.value)}>{(c.opsi?.(r.v) || c.o).map(o => <option key={o}>{o}</option>)}</select>
                  : <input inputMode={c.num ? 'decimal' : undefined} value={r.v[i]} onChange={e => set(e.target.value)} />}
              </label>
            );
          })}
          <button type="button" className="del" aria-label={`Hapus baris ${n + 1}`} title="Hapus baris" onClick={() => commit(rows.filter(y => y.id !== r.id))}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={HAPUS} /></svg>
          </button>
        </div>
      ))}
      {!satu && tampil.length > batas && <button type="button" className="add" onClick={() => setBatas(batas + 200)}>Tampilkan lagi ({tampil.length - batas} baris)</button>}
      {!satu && <button type="button" className="add" onClick={() => { const x = row([]); setCari(''); setBatas(rows.length + 1); setRows([...rows, x]); setBuka(x.id); }}>{tambah}</button>}
    </div>
  );
}

/** Daftar kata pendek (rak, warna): ketik beberapa sekaligus, hapus dengan satu ketukan. */
function Keping({ rows, apa, grup, onTambah, onHapus }: { rows: { id: number; v: string[] }[]; apa: string; grup?: (v: string) => string; onTambah: (v: string[]) => void; onHapus: (id: number) => void }) {
  const [isi, setIsi] = useState('');
  const baru = [...new Map(isi.split(/[\n,;]+/).map(x => x.replace(/\|/g, ' ').trim()).filter(Boolean).map(x => [x.toLowerCase(), x])).values()];
  const per = new Map<string, typeof rows>();
  for (const r of rows) { const g = grup?.(r.v[0]) ?? ''; (per.get(g) ?? per.set(g, []).get(g)!).push(r); }
  return (
    <>
      <div className="ketik">
        <textarea rows={2} aria-label={`Tambah ${apa}`} placeholder={`Ketik ${apa}. Boleh banyak, pisahkan dengan koma.`} value={isi} onChange={e => setIsi(e.target.value)} />
        <button type="button" className="go" disabled={!baru.length} onClick={() => { onTambah(baru); setIsi(''); }}>{baru.length > 1 ? `Tambah ${baru.length}` : 'Tambah'}</button>
      </div>
      {[...per].sort((a, b) => a[0].localeCompare(b[0])).map(([g, isiGrup]) => {
        const keping = <div className="keping">{isiGrup.slice(0, 400).map(r => <span key={r.id} className="kata">{r.v[0]}<button type="button" aria-label={`Hapus ${r.v[0]}`} onClick={() => onHapus(r.id)}>✕</button></span>)}{isiGrup.length > 400 && <small>dan {isiGrup.length - 400} lagi, pakai Cari</small>}</div>;
        return grup ? <details key={g} className="grupkata" open={rows.length <= 60}><summary><b>{g ? `Area ${g}` : 'Tanpa area'}</b> {isiGrup.length} {apa}</summary>{keping}</details> : <div key={g}>{keping}</div>;
      })}
    </>
  );
}

type Props = {
  master: Master; user: User; onSaved: () => void;
  setPassword?: (nama: string, password: string) => Promise<unknown>;
  buatPin?: () => Promise<{ nama: string; plant: string; peran: string; pin: string }[]>;
  akunAda?: () => Promise<string[]>; // nama yang sudah punya kata sandi di server
};
export default function Setting({ master, user, onSaved, setPassword, buatPin, akunAda }: Props) {
  const [m, setM] = useState(master);
  const [dirty, setDirty] = useState(false);
  const [plant, setPlant] = useState(P[0]);
  const [baru, setBaru] = useState('');
  const [tambah, setTambah] = useState(false);
  const [tab, setTab] = useState<number | null>(null); // null = daftar menu
  const [sm, setSm] = useState('');
  useEffect(() => { if (!sm || dirty) return; const t = setTimeout(() => setSm(''), 4000); return () => clearTimeout(t); }, [sm, dirty]);
  useEffect(() => { if (!dirty) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [dirty]);
  const [versi, setVersi] = useState(0); // tabel dipasang ulang saat master baru masuk dari server
  const [bentrok, setBentrok] = useState(false);
  const [berkas, setBerkas] = useState<File | null>(null); // file dari menu Item yang diteruskan ke Update massal
  const diterima = useRef(master);
  const muat = (x: Master) => { aturJenis(x); setM(x); setVersi(v => v + 1); setDirty(false); setBentrok(false); };
  useEffect(() => {
    if (master === diterima.current) return;
    diterima.current = master;
    if (dirty) setBentrok(true); else if (master !== m) muat(master);
  }, [master]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ada, setAda] = useState<string[]>();
  const cekAkun = () => { akunAda?.().then(setAda, () => setAda(undefined)); };
  useEffect(() => { cekAkun(); }, [tab, master]); // eslint-disable-line react-hooks/exhaustive-deps
  const tanpaSandi = ada ? users(master).filter(u => !ada.includes(u.nama)).map(u => u.nama) : [];
  const kurang = cekSiap(m, tanpaSandi).sort((a, b) => +!!a.opsional - +!!b.opsional);
  const status = statusSetting(m, tanpaSandi);
  const buka = (t: number | null) => { if (t !== 7) setBerkas(null); setTab(t); scrollTo(0, 0); };
  const menu = SEMUA_MENU.find(x => x.id === tab);
  const urusan = kurang.filter(k => k.tab === tab);
  const [yakin, setYakin] = useState<'' | 'contoh' | 'salin'>('');
  const d = m.plant[plant];
  const touch = (next: Master) => { aturJenis(next); setM(next); setDirty(true); setSm('Ada perubahan yang belum disimpan.'); };
  const cfg = (p: Partial<typeof d>) => touch({ ...m, plant: { ...m.plant, [plant]: { ...d, ...p } } });
  const key = `${plant}-${tab}-${versi}`;
  const namaBaru = baru.replace(/\|/g, '').trim();
  const buatPlant = () => {
    if (!namaBaru || plantList(m).some(p => p.toLowerCase() === namaBaru.toLowerCase())) return;
    touch({ ...m, plant: { ...m.plant, [namaBaru]: { pic: '', warna: '', item: '', rak: '', jenis: [...J] } } });
    setPlant(namaBaru);
    setBaru('');
    setTambah(false);
  };

  // perubahan massal: konfirmasi dua ketuk, lalu tabel dipasang ulang
  const massalkan = (apa: 'contoh' | 'salin') => {
    if (yakin !== apa) return setYakin(apa);
    setYakin('');
    touch(apa === 'contoh' ? hapusContoh(m) : salinItem(m, plant));
    setVersi(v => v + 1);
  };

  async function simpan(isi = m) {
    const next = users(isi).some(u => u.peran === 'Admin') ? isi : { ...isi, users: `${isi.users}\nAdmin|Admin|${P[0]}` };
    try {
      await putKv('master', next);
      await enqueue({ t: 'master', by: user.nama });
      setM(next); setDirty(false); setBentrok(false); setSm('Perubahan tersimpan.'); onSaved();
    } catch { setSm('Gagal menyimpan. Penyimpanan HP mungkin penuh.'); }
  }

  const tugas = SEMUA_MENU.filter(x => status[x.id] && !status[x.id].beres).sort((a, b) => +!!status[a.id].opsional - +!!status[b.id].opsional);
  const wajibBeres = [3, 2, 4, 5].filter(x => status[x].beres).length;
  return (
    <section id="p2" className={menu ? 'dibuka' : 'beranda'}>
      <div role="navigation" className="menuset" aria-label="Menu setting">
        <button type="button" className="ringkasan" aria-current={!menu || undefined} onClick={() => buka(null)}>Ringkasan</button>
        {MENU.map(g => (
          <div key={g.judul}><h3>{g.judul}</h3>
            <div className="grupmenu">
              {g.isi.map(x => {
                const st = status[x.id];
                return (
                  <button type="button" key={x.id} aria-label={x.nama} aria-current={x.id === tab || undefined} onClick={() => buka(x.id)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={x.ikon} /></svg>
                    <span><b>{x.nama}</b><small className={st && !st.beres && !st.opsional ? 'kurang' : ''}>{!st || (!st.beres && st.opsional) ? x.ringkas : st.beres ? `${x.ringkas} (${st.teks})` : st.teks}</small></span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div id="mf">
        {!menu && (
          <div className="card siap">
            <b className="besar">{wajibBeres === 4 ? 'Siap dipakai' : `${4 - wajibBeres} hal lagi sebelum siap dipakai`}</b>
            <progress max={4} value={wajibBeres} aria-label={`${wajibBeres} dari 4 bagian wajib selesai`} />
            {tugas.length > 0 && <ol>{tugas.map(x => (
              <li key={x.id}><button type="button" aria-label={`Isi ${x.nama}`} onClick={() => { const k = kurang.find(y => y.tab === x.id && y.plant); if (k?.plant) setPlant(k.plant); buka(x.id); }}>
                <span><b>{x.nama}</b><small>{status[x.id].teks}{status[x.id].opsional && ' (boleh menyusul)'}</small></span><i aria-hidden="true">›</i></button></li>
            ))}</ol>}
            {adaContoh(m) && <button type="button" className="add" onClick={() => massalkan('contoh')}>{yakin === 'contoh' ? 'Ya, hapus semua yang bertulisan CONTOH' : 'Hapus data contoh'}</button>}
          </div>
        )}
        {menu && <div className="kepalaset">
          <button type="button" className="kembali" onClick={() => buka(null)}>‹ Semua setting</button>
          <h2>{menu.nama}</h2><p>{menu.jelas}</p>
        </div>}
        {tab !== null && PER_PLANT.includes(tab) && <>
        <div className="pilihplant">
          <label>Untuk plant<select className="pl" aria-label="Plant" value={plant} onChange={e => setPlant(e.target.value)}>{plantList(m).map(n => <option key={n}>{n}</option>)}</select></label>
          <button type="button" aria-expanded={tambah} onClick={() => setTambah(!tambah)}>{tambah ? 'Batal' : '+ Plant'}</button>
        </div>
        {tambah && (
          <div className="tambahplant">
            <input aria-label="Nama plant baru" placeholder="Nama plant baru" autoFocus value={baru} onChange={e => setBaru(e.target.value)} onKeyDown={e => e.key === 'Enter' && buatPlant()} />
            <button type="button" disabled={!namaBaru || plantList(m).some(p => p.toLowerCase() === namaBaru.toLowerCase())} onClick={buatPlant}>Tambah plant</button>
          </div>
        )}
        </>}
        {urusan.length > 0 && <ul className="urusan">{urusan.map(k => <li key={k.teks}>{k.teks}{k.opsional && ' (boleh menyusul)'}{k.plant && k.plant !== plant && <button type="button" onClick={() => setPlant(k.plant!)}>Buka</button>}</li>)}</ul>}
        {tab === 0 && (
          <JenisItem key={versi} master={m} plant={plant} onUbah={touch} />
        )}
        {tab === 2 && <Tabel key={key} judul="Daftar warna" berkas={`warna ${plant}`} info={`Warna coretan di ${plant}.`} cols={[{ t: 'Warna' }]} value={d.warna} onChange={v => cfg({ warna: v })} />}
        {tab !== null && m.sheet?.includes(DARI_SHEET[tab]) && <p className="darisheet" role="note"><b>Tersambung ke Google Sheet,</b> tab {DARI_SHEET[tab]}. Boleh diubah di sini atau di Sheet, keduanya digabung. Perubahan di sini tidak ditulis ke Sheet.</p>}
        {tab === 3 && plantList(m).length > 1 && lines(d.item).length > 0 && (
          <button type="button" className="add salin" onClick={() => massalkan('salin')}>{yakin === 'salin' ? `Ya, salin ke ${plantList(m).length - 1} plant lain` : `Salin ${lines(d.item).length.toLocaleString('id-ID')} item ${plant} ke semua plant`}</button>
        )}
        {tab === 3 && <Tabel key={key} kelas="itemtabel" onMassal={f => { setBerkas(f); buka(7); }} judul="Master item" berkas={`item ${plant}`}
          info={sheetTabel().length ? `Item bawaan sudah tersedia. Daftar ini berisi tambahan dan perubahan (mis. harga) untuk ${plant}.` : 'Untuk ratusan item atau lebih, pakai menu Update massal.'} tambah="+ Tambah item"
          cols={[
            { t: KOLOM_ITEM[0], o: kelompokItem() }, { t: KOLOM_ITEM[1], o: subItem(), opsi: v => subDari(v[0]), alias: 'Jenis' }, { t: KOLOM_ITEM[2], kunci: true },
            { t: KOLOM_ITEM[3] }, { t: KOLOM_ITEM[4], num: true, setengah: true }, { t: KOLOM_ITEM[5], num: true, setengah: true },
          ]}
          aturan={{ dasar: sheetTabel(), lengkapi: lengkapiItem }}
          value={lines(d.item).map(x => keTabel(x).join('|')).join('\n')} onChange={v => cfg({ item: lines(v).map(x => dariTabel(x.split('|'))).join('\n') })} />}
        {tab === 4 && <>
          <Tabel key={`defect-${versi}`} judul="Jenis defect" tambah="+ Tambah defect" info="Asal reject: Produksi, Warehouse, atau Antar Site." cols={[{ t: 'Asal reject', kunci: true }, { t: 'Jenis defect', kunci: true }, { t: 'Jenis fisik', o: ['Semua', 'Pipa', 'Fitting'] }]} value={m.defect} onChange={v => touch({ ...m, defect: v })} />
          <Tabel key={`kategori-${versi}`} judul="Handling (penyebab)" berkas="kategori" tambah="+ Tambah handling" info="Pilih jenis item yang memakainya. Semua = muncul di semua jenis." cols={[{ t: 'Category', kunci: true }, { t: 'Berlaku untuk', o: ['Semua', ...J], kunci: true }]} value={m.kategori || ''} onChange={v => touch({ ...m, kategori: v })} />
        </>}
        {tab === 5 && <>
          <details className="card peran"><summary>Arti tiap peran</summary><dl>{PERAN.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></details>
          <Tabel key={`users-${versi}`} judul="Daftar orang" berkas="user" tambah="+ Tambah orang" info="Bagian = jenis item yang dipegang PIC dan SPV. Tidak dipilih berarti semua." cols={[{ t: 'Nama', w: 'minmax(0,1.2fr)', kunci: true }, { t: 'Peran', o: ROLES, w: '140px' }, { t: 'Plant', o: plantList(m) }, { t: 'Bagian', pilih: v => bagianPlant(m, v[2]), aktif: v => v[1] === 'PIC' || v[1] === 'SPV' }]} value={m.users || ''} onChange={v => touch({ ...m, users: v })} />
          {setPassword && buatPin && dirty && <p className="darisheet" role="note">Simpan perubahan dulu, baru buat PIN untuk orang yang baru ditambahkan.</p>}
          {setPassword && buatPin && <SandiUser master={master} tanpaSandi={tanpaSandi} setPassword={setPassword} buatPin={buatPin} onSelesai={cekAkun} />}
        </>}
        {tab === 7 && <MasterExcel awal={berkas} master={m} onTerapkan={async next => { aturJenis(next); await simpan(next); setVersi(v => v + 1); }} />}
        {tab === 8 && (user.peran === 'Teknisi' ? <Teknis onMaster={onSaved} /> : <div className="card teknis"><div className="ch"><b>{m.sheet?.length ? 'Tersambung' : 'Belum tersambung'}</b><small>{m.sheet?.length ? `Tab yang dibaca: ${m.sheet.join(', ')}.` : 'Tanpa Google Sheet aplikasi tetap berjalan penuh.'}</small></div>
          <ol className="langkahsheet"><li>Buka menu <b>User & PIN</b>, buat kata sandi untuk akun <b>Teknisi</b>.</li><li>Keluar, lalu masuk sebagai <b>Teknisi</b>.</li><li>Buka menu ini lagi dan ikuti tiga langkahnya.</li></ol></div>)}
        {tab === 6 && <Tabel key={key} judul="Daftar rak" berkas={`rak ${plant}`} info={`Rak di ${plant}.`} cols={[{ t: 'Kode rak' }]} grup={areaRak} value={d.rak || ''} onChange={v => cfg({ rak: v })} />}
      </div>
      {bentrok && (
        <p className="err" role="alert">Konfigurasi baru saja diubah dari perangkat lain. Menyimpan akan menimpanya.{' '}
          <button type="button" className="add" onClick={() => { muat(master); setSm(''); }}>Muat yang terbaru</button></p>
      )}
      {(dirty || sm) && <div className={'simpan' + (dirty ? ' ubah' : '')}>
        <p id="sm" role="status">{dirty && sm === 'Perubahan tersimpan.' ? 'Ada perubahan yang belum disimpan.' : sm}</p>
        {dirty && <><button type="button" onClick={() => { muat(master); setSm('Perubahan dibatalkan.'); }}>Batalkan</button>
        <button type="button" className="go dirty" id="save" onClick={() => simpan()}>Simpan</button></>}
      </div>}
    </section>
  );
}
