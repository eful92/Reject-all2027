/* Pratinjau update massal: apa saja yang berubah antara master sekarang dan isi file. Murni. */
import { lines, type Master } from './domain';
import { daftarJenis } from '../../server/src/master.js';

export type Beda = { nama: string; baru: number; ubah: number; hapus: number; contoh: string[] };
const KOLOM = ['jenis', '', 'article', 'harga', 'berat', 'category'];
const pendek = (p: string) => p.replace(/^Plant /, '');

function item(lama: Master, baru: Master): Beda {
  const b: Beda = { nama: 'Item', baru: 0, ubah: 0, hapus: 0, contoh: [] };
  const per = (m: Master) => {
    const x = new Map<string, Map<string, string[]>>(); // nama -> plant -> kolom
    for (const [p, d] of Object.entries(m.plant)) for (const l of lines(d.item)) {
      const v = l.split('|').map(y => y.trim()), k = (v[1] || '').toLowerCase();
      (x.get(k) ?? x.set(k, new Map()).get(k)!).set(p, v);
    }
    return x;
  };
  const a = per(lama), z = per(baru), contohBaru: string[] = [];
  for (const [k, plant] of z) {
    const dulu = a.get(k);
    if (!dulu) { b.baru++; if (contohBaru.length < 3) contohBaru.push(`Baru: ${[...plant.values()][0][1]}`); continue; }
    const beda = new Set<string>();
    for (const [p, v] of plant) {
      const w = dulu.get(p);
      if (!w) { beda.add(`ditambahkan ke ${pendek(p)}`); continue; }
      KOLOM.forEach((nama, i) => { if (nama && (v[i] || '') !== (w[i] || '')) beda.add(`${nama} ${w[i] || 'kosong'} → ${v[i] || 'kosong'}`); });
    }
    if (beda.size) { b.ubah++; if (b.contoh.length < 5) b.contoh.push(`${[...plant.values()][0][1]}: ${[...beda].slice(0, 2).join(', ')}`); }
  }
  for (const k of a.keys()) if (!z.has(k) && !contoh(k.toUpperCase())) b.hapus++;
  b.contoh.push(...contohBaru);
  return b;
}
/** Jenis dikenali dari namanya: sub kategori atau satuan yang berubah bukan berarti dihapus. */
function jenis(lama: Master, baru: Master): Beda {
  const per = (m: Master) => new Map(daftarJenis(m).map(r => [r[0].toLowerCase(), r]));
  const a = per(lama), z = per(baru), hilang = [...a].filter(([k]) => !z.has(k)).map(([, r]) => r[0]);
  return { nama: 'Jenis item', baru: [...z.keys()].filter(k => !a.has(k)).length, ubah: [...z].filter(([k, r]) => a.has(k) && a.get(k)!.join('|') !== r.join('|')).length, hapus: hilang.length, contoh: hilang.length ? [`Dihapus: ${hilang.slice(0, 5).join(', ')}`] : [] };
}
const contoh = (x: string) => /\bCONTOH\b/.test(x); // data contoh memang tidak ikut ke Excel
function daftar(nama: string, lama: string[], baru: string[]): Beda {
  // beda spasi atau "Semua" yang tidak ditulis bukan perubahan
  const rapi = (x: string[]) => [...new Set(x.filter(y => !contoh(y)).map(y => y.split('|').map(v => v.replace(/\s+/g, ' ').trim()).join('|').replace(/(\|(Semua)?)+$/, '')))];
  const a = rapi(lama), z = rapi(baru);
  const dulu = new Set(a), kini = new Set(z), hilang = a.filter(x => !kini.has(x));
  return { nama, baru: z.filter(x => !dulu.has(x)).length, ubah: 0, hapus: hilang.length, contoh: hilang.length ? [`Dihapus: ${hilang.slice(0, 5).map(x => x.replace(/\|/g, ' ')).join(', ')}${hilang.length > 5 ? ` dan ${hilang.length - 5} lainnya` : ''}`] : [] };
}
export function bandingMaster(lama: Master, baru: Master): Beda[] {
  const per = (m: Master, f: 'rak' | 'warna') => Object.entries(m.plant).flatMap(([p, d]) => lines(d[f]).map(x => `${pendek(p)} ${x}`));
  return [
    item(lama, baru),
    jenis(lama, baru),
    daftar('Rak', per(lama, 'rak'), per(baru, 'rak')),
    daftar('Warna coretan', per(lama, 'warna'), per(baru, 'warna')),
    daftar('Jenis defect', lines(lama.defect), lines(baru.defect)),
    daftar('Handling', lines(lama.kategori), lines(baru.kategori)),
  ].filter(x => x.baru + x.ubah + x.hapus);
}
