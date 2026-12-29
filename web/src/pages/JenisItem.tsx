import { useState } from 'react';
import { jenisBawaan, KELOMPOK, lines, type Master } from '../domain';
import { daftarJenis, ejaanSub, subJenis } from '../../../server/src/master.js';

const barisItem = (m: Master, jenis: string) => lines(Object.values(m.plant)[0]?.item).filter(x => x.split('|')[0].trim() === jenis).length; // satu daftar untuk semua plant

/** Daftar jenis item: aktifkan per plant, tambah, hapus. Temuan lama tidak ikut berubah. */
export default function JenisItem({ master, plant, onUbah }: { master: Master; plant: string; onUbah: (m: Master) => void }) {
  const daftar = daftarJenis(master);
  const aktif = master.plant[plant].jenis || [];
  const [nama, setNama] = useState('');
  const [kelompok, setKelompok] = useState('Pipa Standart');
  const [satuan, setSatuan] = useState('BTG');
  const [yakin, setYakin] = useState('');
  const [ubah, setUbah] = useState<{ asal: string; nama: string; kelompok: string; satuan: string; sub: { asal: string; nama: string }[] } | null>(null);
  const [subBaru, setSubBaru] = useState('');
  const [kel, setKel] = useState<{ asal: string; nama: string } | null>(null);
  const kelompokAda = [...new Set([...Object.keys(KELOMPOK).filter(k => daftar.some(r => r[1] === k)), 'Pipa Standart', 'Pipa Project', 'Fitting'])].filter(k => daftar.some(r => r[1] === k) || !/^pipa standar/i.test(k) || !daftar.some(r => /^pipa standar/i.test(r[1])));
  const pilihanKelompok = kelompokAda.filter(k => daftar.some(r => r[1] === k) || !daftar.some(r => r[1].toLowerCase() === k.toLowerCase())); // tidak menawarkan ejaan kembar
  const rapi = (x: string) => x.replace(/[|\n,]/g, ' ').replace(/\s+/g, ' ').trim();
  const bersih = rapi(nama);
  const dobel = daftar.some(x => x[0].toLowerCase() === bersih.toLowerCase());
  const simpan = (d: string[][], plantBaru: Master['plant']) => onUbah({ ...master, jenisItem: d.map(x => x.join('|')).join('\n'), plant: plantBaru });
  const petakan = (f: (d: Master['plant'][string]) => Master['plant'][string]) => Object.fromEntries(Object.entries(master.plant).map(([p, d]) => [p, f(d)]));

  const tambah = () => {
    if (!bersih || dobel) return;
    simpan([...daftar, [bersih, kelompok, satuan, subBaru.split(',').map(rapi).filter(Boolean).join(', ')]], petakan(d => ({ ...d, jenis: [...(d.jenis || []), bersih] })));
    setNama(''); setSubBaru('');
  };
  const hapus = (j: string) => {
    if (yakin !== j) return setYakin(j);
    setYakin('');
    simpan(daftar.filter(x => x[0] !== j), petakan(d => ({ ...d, jenis: (d.jenis || []).filter(x => x !== j), item: lines(d.item).filter(x => x.split('|')[0].trim() !== j).join('\n') })));
  };
  const namaUbah = ubah ? rapi(ubah.nama) : '';
  const bentrok = !!ubah && daftar.some(x => x[0] !== ubah.asal && x[0].toLowerCase() === namaUbah.toLowerCase());
  // nama sub kategori tidak boleh kembar dengan pilihan lain di kelompok yang sama
  const isiSub = ubah ? ubah.sub.map(x => rapi(x.nama)).filter(Boolean) : [];
  const terpakai = ubah ? [namaUbah, ...daftar.filter(x => x[0] !== ubah.asal && x[1] === ubah.kelompok && x[1]).flatMap(x => [x[0], ...subJenis(x)])].map(x => x.toLowerCase()) : [];
  const kembar = isiSub.find((x, i) => terpakai.includes(x.toLowerCase()) || isiSub.findIndex(y => y.toLowerCase() === x.toLowerCase()) !== i);
  /** Ganti nama ikut ke plant, item, handling, dan bagian PIC/SPV. Temuan lama tetap memakai nama lamanya. */
  const simpanUbah = () => {
    if (!ubah || !namaUbah || bentrok || kembar) return;
    const namaSub = new Map(ubah.sub.filter(x => x.asal).map(x => [ejaanSub(x.asal), ejaanSub(rapi(x.nama))]));
    const ganti = (x: string) => (x.trim() === ubah.asal ? namaUbah : x.trim());
    // kelompok lama tidak punya jenis lagi: bagian PIC/SPV ikut pindah, supaya mereka tetap bisa input
    const dulu = daftar.find(x => x[0] === ubah.asal)![1], pindah = !!dulu && dulu !== ubah.kelompok && !daftar.some(x => x[0] !== ubah.asal && x[1] === dulu);
    const bagian = (x: string) => (pindah && x.trim() === dulu ? ubah.kelompok || namaUbah : ganti(x));
    const kolom = (teks: string | undefined, i: number, f = ganti) => lines(teks).map(l => l.split('|').map((x, n) => (n === i ? f(x) : x)).join('|')).join('\n');
    onUbah({
      ...master, jenisItem: daftar.map(x => (x[0] === ubah.asal ? [namaUbah, ubah.kelompok, ubah.satuan, isiSub.join(', ') || '-'] : x).join('|')).join('\n'),
      kategori: kolom(master.kategori, 1), users: kolom(master.users, 3, x => [...new Set(x.split(',').map(bagian).filter(Boolean))].join(', ')),
      plant: petakan(d => ({ ...d, jenis: (d.jenis || []).map(ganti), item: lines(d.item).map(l => {
        const x = l.split('|').map(y => y.trim());
        if (x[0] !== ubah.asal) return l;
        x[0] = namaUbah;
        if (x[5]) x[5] = namaSub.get(x[5]) || ''; // sub yang dihapus: item masuk "lain"
        return x.join('|').replace(/\|$/, '');
      }).join('\n') })),
    });
    setUbah(null);
  };
  /** Ganti nama kelompok: semua jenis di dalamnya dan bagian PIC/SPV ikut. */
  const namaKel = kel ? rapi(kel.nama) : '', kelBentrok = !!kel && namaKel !== kel.asal && [...daftar.map(x => x[1]).filter(Boolean), ...daftar.map(x => x[0]).filter(x => !daftar.some(y => y[0] === x && y[1] === kel.asal))].some(x => x !== kel.asal && x.toLowerCase() === namaKel.toLowerCase());
  const simpanKel = () => {
    if (!kel || !namaKel || kelBentrok) return;
    onUbah({
      ...master, jenisItem: daftar.map(x => [x[0], x[1] === kel.asal ? namaKel : x[1], x[2], x[3]].join('|')).join('\n'),
      users: lines(master.users).map(l => l.split('|').map((x, n) => (n === 3 ? x.split(',').map(y => (y.trim() === kel.asal ? namaKel : y.trim())).filter(Boolean).join(', ') : x)).join('|')).join('\n'),
    });
    setKel(null);
  };
  const isian = (v: { kelompok: string; satuan: string }, set: (x: { kelompok: string; satuan: string }) => void, kunci = false) => <>
    <label>Kelompok di form<select value={v.kelompok} disabled={kunci} onChange={e => { const k = e.target.value; const baru = k === '+' ? rapi(prompt('Nama kelompok baru:') || '') : k; if (k !== '+' || baru) set({ kelompok: baru, satuan: baru === 'Fitting' ? 'BX' : v.satuan }); }}>{[...new Set([...pilihanKelompok, v.kelompok])].filter(Boolean).map(b => <option key={b}>{b}</option>)}<option value="">Berdiri sendiri</option><option value="+">+ Kelompok baru…</option></select></label>
    <label>Satuan<select value={v.satuan} onChange={e => set({ ...v, satuan: e.target.value })}><option value="BTG">Batang (pakai rak dan coretan)</option><option value="BX">Box (pakai scan barcode)</option></select></label>
  </>;
  return (
    <div className="card jenisitem">
      <div className="ch"><b>Jenis item<em>{daftar.length}</em></b><small>Geser untuk menampilkan atau menyembunyikan di {plant}. Tambah, ubah, dan hapus berlaku untuk semua plant.</small></div>
      <div className="daftarjenis">
        {daftar.map(r => {
          const [j, k, s] = r, subs = j === 'Kelox' ? [] : subJenis(r);
          const n = barisItem(master, j);
          if (ubah?.asal === j) return (
            <form key={j} className="jenisubah" onSubmit={e => { e.preventDefault(); simpanUbah(); }}>
              <label>Nama<input value={ubah.nama} autoFocus disabled={j === 'Kelox'} onChange={e => setUbah({ ...ubah, nama: e.target.value })} /></label>
              {isian(ubah, x => setUbah({ ...ubah, ...x }), j === 'Kelox')}
              {j !== 'Kelox' && <fieldset><legend>Sub kategori</legend>
                {ubah.sub.map((x, i) => <div key={i} className="subbaris"><input aria-label={`Sub kategori ${i + 1}`} value={x.nama} onChange={e => setUbah({ ...ubah, sub: ubah.sub.map((y, n) => (n === i ? { ...y, nama: e.target.value } : y)) })} /><button type="button" aria-label={`Hapus sub kategori ${x.nama || i + 1}`} onClick={() => setUbah({ ...ubah, sub: ubah.sub.filter((_, n) => n !== i) })}>✕</button></div>)}
                <button type="button" className="add" onClick={() => setUbah({ ...ubah, sub: [...ubah.sub, { asal: '', nama: '' }] })}>+ Tambah sub kategori</button>
              </fieldset>}
              {j === 'Kelox' && <p className="note">Kelox terbagi otomatis: pipa masuk Pipa Project, fitting masuk Fitting. Hanya satuannya yang bisa diubah.</p>}
              <div className="duo"><button type="button" onClick={() => setUbah(null)}>Batal</button><button className="go" disabled={!namaUbah || bentrok || !!kembar}>{bentrok ? 'Nama sudah ada' : kembar ? `"${kembar}" kembar` : 'Pakai'}</button></div>
            </form>
          );
          return (
            <div key={j} className="jn">
              <label className="sw"><span>{j}<small>{k || 'Berdiri sendiri'} · {s === 'BX' ? 'Box' : 'Batang'}{n ? ` · ${n.toLocaleString('id-ID')} item` : ''}{subs.length > 0 && <><br />Sub: {subs.join(', ')}</>}</small></span>
                <input type="checkbox" aria-label={`${j} aktif di ${plant}`} checked={aktif.includes(j)} onChange={e => onUbah({ ...master, plant: { ...master.plant, [plant]: { ...master.plant[plant], jenis: daftar.map(x => x[0]).filter(y => (y === j ? e.target.checked : aktif.includes(y))) } } })} /></label>
              <button type="button" className="ubah" aria-label={`Ubah ${j}`} onClick={() => { setYakin(''); setUbah({ asal: j, nama: j, kelompok: k, satuan: s, sub: subs.map(x => ({ asal: x, nama: x })) }); }}>Ubah</button>
              <button type="button" className={'del' + (yakin === j ? ' yakin' : '')} disabled={daftar.length === 1} aria-label={yakin === j ? `Ya, hapus ${j}` : `Hapus ${j}`} onClick={() => hapus(j)} onBlur={() => setYakin('')}>
                {yakin === j ? (n ? `Hapus + ${n} item` : 'Ya, hapus') : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" /></svg>}
              </button>
            </div>
          );
        })}
      </div>
      <div className="kelompokform"><b>Kelompok di form</b><small>Pilihan pertama yang dilihat PIC, dan yang dipakai untuk bagian PIC/SPV.</small>
        {kelompokAda.filter(k => daftar.some(r => r[1] === k)).map(k => (kel?.asal === k ? (
          <form key={k} onSubmit={e => { e.preventDefault(); simpanKel(); }}><input aria-label="Nama kelompok" autoFocus value={kel.nama} onChange={e => setKel({ ...kel, nama: e.target.value })} /><button type="button" onClick={() => setKel(null)}>Batal</button><button className="go" disabled={!namaKel || kelBentrok}>{kelBentrok ? 'Sudah ada' : 'Pakai'}</button></form>
        ) : <div key={k}><span>{k}<small>{daftar.filter(r => r[1] === k).map(r => r[0]).join(', ')}</small></span><button type="button" className="ubah" aria-label={`Ubah kelompok ${k}`} onClick={() => setKel({ asal: k, nama: k })}>Ubah</button></div>))}
      </div>
      <form className="jenisbaru" onSubmit={e => { e.preventDefault(); tambah(); }}>
        <label>Jenis item baru<input value={nama} placeholder="Contoh: Pipa Conduit" onChange={e => setNama(e.target.value)} /></label>
        {isian({ kelompok, satuan }, x => { setKelompok(x.kelompok); setSatuan(x.satuan); })}
        <label>Sub kategori (boleh kosong)<input value={subBaru} placeholder="Contoh: AW, D, C" onChange={e => setSubBaru(e.target.value)} /></label>
        <button className="add" disabled={!bersih || dobel}>{dobel ? 'Sudah ada' : '+ Tambah jenis item'}</button>
      </form>
      {[...jenisBawaan].some(j => !daftar.some(x => x[0] === j)) && <button type="button" className="tautan" onClick={() => {
        const asli = daftarJenis({}).filter(x => !daftar.some(y => y[0] === x[0]));
        simpan([...daftar, ...asli], petakan(d => ({ ...d, jenis: [...(d.jenis || []), ...asli.map(x => x[0])] })));
      }}>Kembalikan jenis bawaan yang dihapus</button>}
    </div>
  );
}
