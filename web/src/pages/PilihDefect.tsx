import { useEffect, useRef, useState } from 'react';
import { allRecords } from '../db';

/* Kelompok dibaca dari nama defect, jadi defect baru dari Admin langsung ikut tersusun. Aturan pertama yang cocok yang dipakai. */
const ATURAN: [string, RegExp][] = [
  ['Box', /\bbox\b/i],
  ['Uji lab', /hidrostatik|\boven\b|\btest\b|vicat|tensile/i],
  ['Stempel & cetakan', /stempel|roo?ster|tumpak|logo|printing|sticker|barcode/i],
  ['Ukuran', /tebal|panjang|diameter/i],
  ['Socket', /socke[tr]/i],
  ['Potongan', /potongan/i],
  ['Visual luar', /visual luar/i],
  ['Visual dalam', /visual dalam/i],
  ['Warna & noda', /warna|belang|bercak|noda|kuning|karat|gosong|bakar|basah|kotor/i],
];
const LAIN = 'Bentuk & lainnya';
const TAMPIL = ['Box', 'Socket', 'Potongan', 'Ukuran', LAIN, 'Warna & noda', 'Visual luar', 'Visual dalam', 'Stempel & cetakan', 'Uji lab'];

export function kelompokDefect(list: string[]): [string, string[]][] {
  const isi = new Map<string, string[]>(TAMPIL.map(k => [k, []]));
  for (const d of list) isi.get(ATURAN.find(a => a[1].test(d))?.[0] || LAIN)!.push(d);
  for (const [k, v] of isi) if (k !== LAIN && v.length === 1) { isi.get(LAIN)!.push(...v); isi.set(k, []); } // satu isi tidak perlu kelompok
  return [...isi].filter(x => x[1].length);
}

/** Defect yang paling sering dicatat di HP ini untuk asal reject yang sama. */
export function useSering(asal: string, list: string[], pemicu: string) {
  const [hitung, setHitung] = useState<string[]>([]);
  useEffect(() => {
    let batal = false;
    allRecords().then(rows => {
      const n = new Map<string, number>();
      for (const r of rows.filter(x => x.asal === asal && x.status !== 'Dihapus').slice(0, 300)) for (const d of r.defect.split(', ')) n.set(d, (n.get(d) || 0) + 1);
      if (!batal) setHitung([...n].sort((a, b) => b[1] - a[1]).map(x => x[0]));
    }).catch(() => {});
    return () => { batal = true; };
  }, [asal, pemicu]);
  return hitung.filter(d => list.includes(d)).slice(0, 6);
}

/** Isian defect: yang sering dan yang terpilih langsung bisa diketuk, sisanya di layar pilih. */
export function IsianDefect({ list, nilai, sering, onUbah, onBuka }: { list: string[]; nilai: string[]; sering: string[]; onUbah: (v: string[]) => void; onBuka: () => void }) {
  const ubah = (d: string) => onUbah(nilai.includes(d) ? nilai.filter(x => x !== d) : [...nilai, d]);
  const pendek = list.length <= 6;
  const cepat = pendek ? list : [...new Set([...sering.slice(0, 4), ...nilai])];
  return <>
    {!!cepat.length && <div className="seg">{cepat.map(d => <button type="button" key={d} aria-pressed={nilai.includes(d)} className={nilai.includes(d) ? 'on' : ''} onClick={() => ubah(d)}>{d}</button>)}</div>}
    {!pendek && <button type="button" className="fld semuadefect" aria-label={`Jenis defect: ${nilai.join(', ') || 'belum dipilih'}`} onClick={onBuka}><span className="ph">{nilai.length ? 'Tambah defect lain' : cepat.length ? `Lihat semua (${list.length})` : 'Pilih defect'}</span><span>▾</span></button>}
    {!list.length && <div className="seg"><span>Isi pilihan di atasnya dulu.</span></div>}
  </>;
}

export default function PilihDefect({ list, nilai, sering, onUbah, onTutup }: { list: string[]; nilai: string[]; sering: string[]; onUbah: (v: string[]) => void; onTutup: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const badan = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');
  const [grup, setGrup] = useState('');
  useEffect(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, []);
  const semua = list.length > 12 ? kelompokDefect(list) : [['', list] as [string, string[]]];
  const kata = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hasil = list.filter(d => kata.every(k => d.toLowerCase().includes(k)));
  const tampil: [string, string[]][] = kata.length ? [['', hasil]]
    : grup ? semua.filter(x => x[0] === grup)
      : [...(sering.length && semua.length > 1 ? [['Sering dipakai', sering] as [string, string[]]] : []), ...semua];
  const ubah = (d: string) => onUbah(nilai.includes(d) ? nilai.filter(x => x !== d) : [...nilai, d]);
  const buka = (g: string) => { setGrup(g); setQ(''); badan.current?.scrollTo(0, 0); };
  return (
    <dialog ref={ref} className="pilih pilihdefect" aria-label="Jenis defect" onClose={onTutup}>
      <header><b>Jenis defect</b><button type="button" className="silang" aria-label="Tutup" onClick={onTutup}>✕</button></header>
      {list.length > 8 && <input type="search" aria-label="Cari" enterKeyHint="search" placeholder={`Cari dari ${list.length} defect`} value={q} onChange={e => { setQ(e.target.value); badan.current?.scrollTo(0, 0); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />}
      {semua.length > 1 && <div className="grupdefect" role="group" aria-label="Kelompok defect">
        {['', ...semua.map(x => x[0])].map(g => {
          const on = !kata.length && grup === g;
          return <button type="button" key={g} aria-pressed={on} className={on ? 'on' : ''} onClick={e => { buka(g); e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }}>{g || 'Semua'}</button>;
        })}
      </div>}
      <div className="isi" ref={badan}>
        {tampil.map(([g, isi]) => <section key={g}>
          {g && !grup && <h4>{g}</h4>}
          <div>{isi.map(d => <button type="button" key={d} aria-pressed={nilai.includes(d)} className={nilai.includes(d) ? 'on' : ''} onClick={() => ubah(d)}>{d}</button>)}</div>
        </section>)}
        {!!kata.length && !hasil.length && <p>Defect "{q}" tidak ada. Coba kata lain.</p>}
        {!list.length && <p>Belum ada pilihan. Isi pilihan sebelumnya dulu.</p>}
      </div>
      <footer>
        {!!nilai.length && <div className="terpilihdefect">{nilai.map(d => <button type="button" key={d} aria-label={`Hapus ${d}`} onClick={() => ubah(d)}>{d}<i aria-hidden="true">✕</i></button>)}</div>}
        <button type="button" className="tutup" onClick={onTutup}>{nilai.length ? `Selesai (${nilai.length})` : 'Tutup'}</button>
      </footer>
    </dialog>
  );
}
