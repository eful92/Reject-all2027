import { useState } from 'react';
import { BAGIAN, jenisBawaan, lines, type Master } from '../domain';
import { daftarJenis } from '../../../server/src/master.js';

const barisItem = (m: Master, jenis: string) => Object.values(m.plant).reduce((n, d) => n + lines(d.item).filter(x => x.split('|')[0].trim() === jenis).length, 0);

/** Daftar jenis item: aktifkan per plant, tambah, hapus. Temuan lama tidak ikut berubah. */
export default function JenisItem({ master, plant, onUbah }: { master: Master; plant: string; onUbah: (m: Master) => void }) {
  const daftar = daftarJenis(master);
  const aktif = master.plant[plant].jenis || [];
  const [nama, setNama] = useState('');
  const [kelompok, setKelompok] = useState('Pipa Standart');
  const [satuan, setSatuan] = useState<'BTG' | 'BX'>('BTG');
  const [yakin, setYakin] = useState('');
  const bersih = nama.replace(/[|\n]/g, ' ').replace(/\s+/g, ' ').trim();
  const dobel = daftar.some(x => x[0].toLowerCase() === bersih.toLowerCase());
  const simpan = (d: string[][], plantBaru: Master['plant']) => onUbah({ ...master, jenisItem: d.map(x => x.join('|')).join('\n'), plant: plantBaru });
  const petakan = (f: (d: Master['plant'][string]) => Master['plant'][string]) => Object.fromEntries(Object.entries(master.plant).map(([p, d]) => [p, f(d)]));

  const tambah = () => {
    if (!bersih || dobel) return;
    simpan([...daftar, [bersih, kelompok, satuan]], petakan(d => ({ ...d, jenis: [...(d.jenis || []), bersih] })));
    setNama('');
  };
  const hapus = (j: string) => {
    if (yakin !== j) return setYakin(j);
    setYakin('');
    simpan(daftar.filter(x => x[0] !== j), petakan(d => ({ ...d, jenis: (d.jenis || []).filter(x => x !== j), item: lines(d.item).filter(x => x.split('|')[0].trim() !== j).join('\n') })));
  };
  return (
    <div className="card jenisitem">
      <div className="ch"><b>Jenis item<em>{daftar.length}</em></b><small>Geser untuk menampilkan atau menyembunyikan di {plant}. Tambah dan hapus berlaku untuk semua plant.</small></div>
      <div className="daftarjenis">
        {daftar.map(([j, k, s]) => {
          const n = barisItem(master, j);
          return (
            <div key={j} className="jn">
              <label className="sw"><span>{j}<small>{k || 'Berdiri sendiri'} · {s === 'BX' ? 'Box' : 'Batang'}{n ? ` · ${n.toLocaleString('id-ID')} item` : ''}</small></span>
                <input type="checkbox" aria-label={`${j} aktif di ${plant}`} checked={aktif.includes(j)} onChange={e => onUbah({ ...master, plant: { ...master.plant, [plant]: { ...master.plant[plant], jenis: daftar.map(x => x[0]).filter(y => (y === j ? e.target.checked : aktif.includes(y))) } } })} /></label>
              <button type="button" className={'del' + (yakin === j ? ' yakin' : '')} disabled={daftar.length === 1} aria-label={yakin === j ? `Ya, hapus ${j}` : `Hapus ${j}`} onClick={() => hapus(j)} onBlur={() => setYakin('')}>
                {yakin === j ? (n ? `Hapus + ${n} item` : 'Ya, hapus') : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" /></svg>}
              </button>
            </div>
          );
        })}
      </div>
      <form className="jenisbaru" onSubmit={e => { e.preventDefault(); tambah(); }}>
        <label>Jenis item baru<input value={nama} placeholder="Contoh: Pipa Conduit" onChange={e => setNama(e.target.value)} /></label>
        <label>Kelompok di form<select value={kelompok} onChange={e => { setKelompok(e.target.value); setSatuan(e.target.value === 'Fitting' ? 'BX' : 'BTG'); }}>{BAGIAN.map(b => <option key={b}>{b}</option>)}<option value="">Berdiri sendiri</option></select></label>
        <label>Satuan<select value={satuan} onChange={e => setSatuan(e.target.value as 'BTG' | 'BX')}><option value="BTG">Batang (pakai rak dan coretan)</option><option value="BX">Box (pakai scan barcode)</option></select></label>
        <button className="add" disabled={!bersih || dobel}>{dobel ? 'Sudah ada' : '+ Tambah jenis item'}</button>
      </form>
      {[...jenisBawaan].some(j => !daftar.some(x => x[0] === j)) && <button type="button" className="tautan" onClick={() => {
        const asli = daftarJenis({}).filter(x => !daftar.some(y => y[0] === x[0]));
        simpan([...daftar, ...asli], petakan(d => ({ ...d, jenis: [...(d.jenis || []), ...asli.map(x => x[0])] })));
      }}>Kembalikan jenis bawaan yang dihapus</button>}
    </div>
  );
}
