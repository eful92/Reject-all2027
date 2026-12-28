import { useEffect, useRef, useState, type CSSProperties, useDeferredValue, useMemo } from 'react';
import { putKv } from '../db';
import { aturJenis, bagianPlant, J, KELOMPOK, lines, P, plantList, ROLES, users, type Master, type User } from '../domain';
import { enqueue } from '../sync';
import { bacaExcel, unduhTemplate } from '../excel';
import { gabung, type Aturan } from '../impor';
import Teknis from './Teknis';
import { adaContoh, cekSiap, hapusContoh, salinItem } from '../siap';
import JenisItem from './JenisItem';
import SandiUser from './SandiUser';
import MasterExcel from './MasterExcel';
import { dariTabel, kelompokItem, keTabel, KOLOM_ITEM, lengkapiItem, sheetTabel, subDari, subItem } from '../masterItem';

const TAB = ['Jenis item', 'PIC', 'Coretan', 'Item', 'Defect', 'User', 'Rak', 'Excel & Sheet'];
/** Susunan di layar: dulu yang per plant, lalu yang berlaku umum. */
const URUT = [0, 3, 6, 2, 1, 4, 5, 7];
const PER_PLANT = [0, 1, 2, 3, 6];
/** Tab Setting -> tab di Google Sheet yang mengaturnya. */
const DARI_SHEET: Record<number, string> = { 0: 'Jenis_item', 2: 'Coretan', 3: 'Master', 4: 'Jenis_defect', 6: 'Rak' };
/** w: lebar kolom di layar lebar. setengah: di HP berbagi baris dengan kolom sebelah. */
type Col = { t: string; o?: readonly string[]; pilih?: (baris: string[]) => string[]; aktif?: (baris: string[]) => boolean; num?: boolean; kunci?: boolean; w?: string; setengah?: boolean; alias?: string; opsi?: (baris: string[]) => string[] };
const HAPUS = 'M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5';

/** Tabel berbasis teks "a|b|c" per baris. Baris kosong tidak ikut tersimpan. */
type TabelProps = { judul: string; berkas?: string; info: string; cols: Col[]; value: string; onChange: (v: string) => void; aturan?: Aturan; kelas?: string };
function Tabel({ judul, berkas = judul, info, cols, value, onChange, aturan, kelas = '' }: TabelProps) {
  const id = useRef(0);
  const row = (v: string[]) => ({ id: ++id.current, v: cols.map((c, i) => v[i] || c.o?.[0] || '') });
  const [rows, setRows] = useState(() => lines(value).map(l => row(l.split('|'))));
  const commit = (next: typeof rows) => {
    setRows(next);
    onChange(next.filter(r => r.v.some((x, i) => !cols[i].o && x.trim())).map(r => r.v.map(x => x.replace(/[|\n]/g, ' ').trim()).join('|')).join('\n'));
  };
  const satu = cols.length === 1;
  const [batas, setBatas] = useState(50); // daftar ribuan baris tidak dirender sekaligus
  const [laporan, setLaporan] = useState<{ teks: string; salah: string[] } | null>(null);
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
      const h = gabung(aturan?.lengkapi ? kolom.map(c => ({ ...c, pilih: undefined, o: c.opsi || c.alias ? undefined : c.o })) : kolom.map(c => ({ ...c, pilih: c.pilih && Object.keys(KELOMPOK) })), nilaiRows(), await bacaExcel(file), aturan);
      if (h.baru || h.diperbarui) commit(h.rows.map(row));
      setCari('');
      setLaporan({
        teks: `${h.baru} baru, ${h.diperbarui} diperbarui, ${h.sama} sudah ada (tidak digandakan)${h.salah.length ? `, ${h.salah.length} dilewati` : ''}.${h.baru || h.diperbarui ? ' Tekan Simpan perubahan.' : ''}`,
        salah: h.salah.slice(0, 5),
      });
    } catch (e) {
      setLaporan({ teks: `Gagal import: ${/Kolom /.test((e as Error).message) ? (e as Error).message : 'file tidak bisa dibaca. Pakai file .xlsx.'}`, salah: [] });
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
        <button type="button" onClick={() => unduh(nilaiRows(), namaFile('template'))}>Template Excel</button>
        <label>Import Excel<input type="file" accept=".xlsx" aria-label={`Import Excel ${judul}`} onChange={e => { impor(e.target.files?.[0]); e.target.value = ''; }} /></label>
      </div>
      {aturan?.dasar && <button type="button" className="add semua" onClick={() => unduh(semua(), namaFile('master'))}>Unduh semua master ({jumlahSemua.toLocaleString('id-ID')} item)</button>}
      {laporan && <div className="laporan" role="status"><p>{laporan.teks}</p>{laporan.salah.map(x => <small key={x}>{x}</small>)}</div>}
      {rows.length > 8 && <input type="search" className="cari" aria-label={`Cari di ${judul}`} placeholder="Cari…" value={cari} onChange={e => setCari(e.target.value)} />}
      {!tampil.length && <p className="kosong">{rows.length ? 'Tidak ada yang cocok.' : 'Belum ada isi.'}</p>}
      {tampil.slice(0, batas).map(({ r, n }) => (
        <div className="tr" key={r.id}>
          {!satu && <span className="no">Baris {n + 1}</span>}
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
      {tampil.length > batas && <button type="button" className="add" onClick={() => setBatas(batas + 200)}>Tampilkan lagi ({tampil.length - batas} baris)</button>}
      <button type="button" className="add" onClick={() => { setCari(''); setBatas(rows.length + 1); setRows([...rows, row([])]); }}>+ Tambah baris</button>
    </div>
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
  const [tab, setTab] = useState(0);
  const [massal, setMassal] = useState('');
  const [rakKe, setRakKe] = useState(0);
  const [sm, setSm] = useState('');
  const [versi, setVersi] = useState(0); // tabel dipasang ulang saat master baru masuk dari server
  const [bentrok, setBentrok] = useState(false);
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
  const wajib = kurang.filter(k => !k.opsional).length;
  const [semuaKurang, setSemuaKurang] = useState(false);
  const [yakin, setYakin] = useState<'' | 'contoh' | 'salin'>('');
  const d = m.plant[plant];
  const touch = (next: Master) => { aturJenis(next); setM(next); setDirty(true); setSm('Ada perubahan yang belum disimpan.'); };
  const cfg = (p: Partial<typeof d>) => touch({ ...m, plant: { ...m.plant, [plant]: { ...d, ...p } } });
  const key = `${plant}-${tab}-${versi}`;
  const jumlah = [J.length, lines(d.pic).length, lines(d.warna).length, lines(d.item).length, lines(m.defect).length, users(m).length, lines(d.rak).length, 0];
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

  return (
    <section id="p2">
      <div id="mf">
        <details className="card siap" open={wajib > 0}>
          <summary><b>{wajib ? `${wajib} hal perlu dibereskan` : 'Setelan wajib sudah lengkap'}</b></summary>
          {kurang.length > 0 && (
            <ul>
              {(semuaKurang ? kurang : kurang.slice(0, 4)).map(k => (
                <li key={k.teks} className={k.opsional ? 'opsional' : undefined}>
                  <span>{k.teks}{k.opsional && <em> (boleh menyusul)</em>}</span>
                  <button type="button" aria-label={'Buka: ' + k.teks} onClick={() => { if (k.plant) setPlant(k.plant); setTab(k.tab); document.querySelector('#mf .tabs')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }}>Buka</button>
                </li>
              ))}
            </ul>
          )}
          {kurang.length > 4 && <button type="button" className="tautan" onClick={() => setSemuaKurang(!semuaKurang)}>{semuaKurang ? 'Ringkas' : `Tampilkan ${kurang.length - 4} lagi`}</button>}
          {adaContoh(m) && <button type="button" className="add" onClick={() => massalkan('contoh')}>{yakin === 'contoh' ? 'Ya, hapus semua yang bertulisan CONTOH' : 'Hapus data contoh'}</button>}
        </details>
        <div className="tabs">
          {URUT.map(i => (
            <button type="button" key={TAB[i]} aria-label={TAB[i]} aria-pressed={i === tab} className={i === tab ? 'on' : ''} onClick={() => setTab(i)}>
              <span>{i ? TAB[i] : 'Jenis'}</span>{i !== 7 && <small>{jumlah[i]}</small>}
            </button>
          ))}
        </div>
        {PER_PLANT.includes(tab) && <>
        <div className="pilihplant">
          <select className="pl" aria-label="Plant" value={plant} onChange={e => setPlant(e.target.value)}>{plantList(m).map(n => <option key={n}>{n}</option>)}</select>
          <button type="button" aria-expanded={tambah} onClick={() => setTambah(!tambah)}>{tambah ? 'Batal' : '+ Plant'}</button>
        </div>
        {tambah && (
          <div className="tambahplant">
            <input aria-label="Nama plant baru" placeholder="Nama plant baru" autoFocus value={baru} onChange={e => setBaru(e.target.value)} onKeyDown={e => e.key === 'Enter' && buatPlant()} />
            <button type="button" disabled={!namaBaru || plantList(m).some(p => p.toLowerCase() === namaBaru.toLowerCase())} onClick={buatPlant}>Tambah plant</button>
          </div>
        )}
        </>}
        {tab === 0 && (
          <JenisItem key={versi} master={m} plant={plant} onUbah={touch} />
        )}
        {tab === 1 && <Tabel key={key} judul="Daftar PIC" berkas={`pic ${plant}`} info={`Nama yang bisa dipilih di ${plant}.`} cols={[{ t: 'Nama PIC' }]} value={d.pic} onChange={v => cfg({ pic: v })} />}
        {tab === 2 && <Tabel key={key} judul="Warna coretan" berkas={`warna ${plant}`} info={`Standar coretan ${plant}.`} cols={[{ t: 'Warna' }]} value={d.warna} onChange={v => cfg({ warna: v })} />}
        {m.sheet?.includes(DARI_SHEET[tab]) && <p className="darisheet" role="note"><b>Diatur di Google Sheet,</b> tab {DARI_SHEET[tab]}. Ubah di sana; perubahan di sini akan tertimpa isi Sheet.</p>}
        {tab === 3 && plantList(m).length > 1 && lines(d.item).length > 0 && (
          <button type="button" className="add salin" onClick={() => massalkan('salin')}>{yakin === 'salin' ? `Ya, salin ke ${plantList(m).length - 1} plant lain` : `Salin ${lines(d.item).length.toLocaleString('id-ID')} item ${plant} ke semua plant`}</button>
        )}
        {tab === 3 && <Tabel key={key} kelas="itemtabel" judul="Master item" berkas={`item ${plant}`}
          info={sheetTabel().length ? `Item dari sheet Master sudah tersedia. Tabel ini berisi tambahan dan perubahan (mis. harga) untuk ${plant}.` : `Daftar item untuk ${plant}. Isi lewat Import Excel.`}
          cols={[
            { t: KOLOM_ITEM[0], o: kelompokItem() }, { t: KOLOM_ITEM[1], o: subItem(), opsi: v => subDari(v[0]), alias: 'Jenis' }, { t: KOLOM_ITEM[2], kunci: true },
            { t: KOLOM_ITEM[3] }, { t: KOLOM_ITEM[4], num: true, setengah: true }, { t: KOLOM_ITEM[5], num: true, setengah: true },
          ]}
          aturan={{ dasar: sheetTabel(), lengkapi: lengkapiItem }}
          value={lines(d.item).map(x => keTabel(x).join('|')).join('\n')} onChange={v => cfg({ item: lines(v).map(x => dariTabel(x.split('|'))).join('\n') })} />}
        {tab === 4 && <>
          <Tabel key={`defect-${versi}`} judul="Jenis defect" info="Berlaku untuk semua plant, sesuai asal reject." cols={[{ t: 'Asal reject', kunci: true }, { t: 'Jenis defect', kunci: true }, { t: 'Jenis fisik', o: ['Semua', 'Pipa', 'Fitting'] }]} value={m.defect} onChange={v => touch({ ...m, defect: v })} />
          <Tabel key={`kategori-${versi}`} judul="Category defect" info="Pilih jenis item untuk tiap category. Semua = muncul di semua jenis." cols={[{ t: 'Category', kunci: true }, { t: 'Berlaku untuk', o: ['Semua', ...J], kunci: true }]} value={m.kategori || ''} onChange={v => touch({ ...m, kategori: v })} />
        </>}
        {tab === 5 && <>
          <Tabel key={`users-${versi}`} judul="Manajemen user" info="Bagian menentukan jenis item yang dipegang PIC dan SPV: form, data, dan dashboard mereka hanya berisi bagian itu. Pilihannya mengikuti jenis item yang aktif di plant. Tidak dipilih = semua." cols={[{ t: 'Nama', w: 'minmax(0,1.2fr)', kunci: true }, { t: 'Peran', o: ROLES, w: '140px' }, { t: 'Plant', o: plantList(m) }, { t: 'Bagian', pilih: v => bagianPlant(m, v[2]), aktif: v => v[1] === 'PIC' || v[1] === 'SPV' }]} value={m.users || ''} onChange={v => touch({ ...m, users: v })} />
          {setPassword && buatPin && <SandiUser master={master} tanpaSandi={tanpaSandi} setPassword={setPassword} buatPin={buatPin} onSelesai={cekAkun} />}
        </>}
        {tab === 7 && <>
          <MasterExcel master={m} onUbah={next => { touch(next); setVersi(v => v + 1); }} />
          {user.peran === 'Teknisi' ? <Teknis onMaster={onSaved} /> : <div className="card teknis"><div className="ch"><b>Sambungan Google Sheet</b><small>{m.sheet?.length ? `Aktif untuk tab ${m.sheet.join(', ')}.` : 'Belum aktif.'} Diatur lewat akun Teknisi: Setting → Excel & Sheet.</small></div></div>}
        </>}
        {tab === 6 && <>
          <Tabel key={key + rakKe} judul="Master rak" berkas={`rak ${plant}`} info={`Rak yang bisa dipilih di ${plant}.`} cols={[{ t: 'Kode rak' }]} value={d.rak || ''} onChange={v => cfg({ rak: v })} />
          <div className="card sandi">
            <label htmlFor="massal">Tambah banyak sekaligus (satu rak per baris)</label>
            <textarea id="massal" rows={3} value={massal} onChange={e => setMassal(e.target.value)} />
            <button type="button" className="add" onClick={() => {
              const baru = lines(massal).map(x => x.replace(/\|/g, ' '));
              if (!baru.length) return;
              cfg({ rak: [...new Set([...lines(d.rak), ...baru])].join('\n') });
              setMassal(''); setRakKe(rakKe + 1);
            }}>Masukkan ke daftar</button>
          </div>
        </>}
      </div>
      {bentrok && (
        <p className="err" role="alert">Konfigurasi baru saja diubah dari perangkat lain. Menyimpan akan menimpanya.{' '}
          <button type="button" className="add" onClick={() => { muat(master); setSm(''); }}>Muat yang terbaru</button></p>
      )}
      <div className={'simpan' + (dirty ? ' ubah' : '')}>
        <p id="sm" role="status">{sm}</p>
        <button type="button" className={'go' + (dirty ? ' dirty' : '')} id="save" onClick={() => simpan()}>Simpan perubahan</button>
      </div>
    </section>
  );
}
