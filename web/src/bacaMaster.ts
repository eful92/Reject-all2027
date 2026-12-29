/* Membaca file master buatan siapa pun: judul kolom boleh beda, tidak harus di baris pertama, jenis dan sub baru dibuatkan. Murni. */
import { lines, plantList, type Master } from './domain';
import { daftarJenis, ejaanSub, JENIS_BAWAAN, keTab, subJenis, TAB } from '../../server/src/master.js';

type Lembar = Record<string, unknown[][]>;
export type Bacaan = { tab: Lembar; item: number; tanpaJenis: number; catatan: string[]; galat?: string };
const rapi = (v: unknown) => String(v ?? '').replace(/[|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
const kode = (v: unknown) => rapi(v).toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
const sama = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// urutan = prioritas: judul paling jelas didahulukan
const JUDUL: Record<string, string[]> = {
  nama: ['namaitem', 'namabarang', 'namaproduk', 'namamaterial', 'itemname', 'itemdescription', 'materialdescription', 'namapipa', 'namafitting', 'deskripsi', 'description', 'uraian', 'nama', 'item', 'barang', 'produk'],
  jenis: ['jenisitem', 'jenisbarang', 'jenisproduk', 'jenis', 'tipe', 'type', 'productgroup', 'kelompok'],
  sub: ['subkategori', 'subcategory', 'category', 'kategori', 'subkelompok', 'sub'],
  artikel: ['article', 'articlenumber', 'nomorarticle', 'noarticle', 'artikel', 'kodeitem', 'itemcode', 'itemnumber', 'kodebarang', 'sku', 'kode'],
  berat: ['berat', 'beratkg', 'weight', 'beratbtg', 'beratperbtg', 'beratsatuan', 'kg'],
  harga: ['harga', 'hargarp', 'price', 'hargasatuan', 'hargabtg', 'hargaperbtg'],
  plant: ['plant', 'lokasiplant', 'site', 'lokasi'],
};
const JUDUL_TAB = Object.fromEntries(Object.keys(TAB).filter(t => t !== 'Master').map(t => [kode(t), t])) as Record<string, keyof typeof TAB>;

function kepalaItem(rows: unknown[][]) {
  let terbaik: { baris: number; letak: Record<string, number>; nilai: number } | undefined;
  rows.slice(0, 20).forEach((r, baris) => {
    const k = r.map(kode), letak: Record<string, number> = {}, pakai = new Set<number>();
    for (const [nm, kata] of Object.entries(JUDUL)) for (const x of kata) {
      const i = k.findIndex((v, n) => v === x && !pakai.has(n));
      if (i >= 0) { letak[nm] = i; pakai.add(i); break; }
    }
    const nilai = Object.keys(letak).length;
    if (letak.nama !== undefined && (nilai > 1 || k.filter(Boolean).length === 1) && nilai > (terbaik?.nilai || 0)) terbaik = { baris, letak, nilai };
  });
  return terbaik;
}
/** "Rp 12.500", "12,500", "5,8 kg" -> angka polos. Bukan angka = kosong. */
export function angkaBebas(v: unknown, ribuan: boolean) {
  if (typeof v === 'number') return String(v);
  let t = rapi(v).replace(/^rp\.?\s*/i, '').replace(/\s*(kg|\/?btg|\/?box|,-)$/i, '').replace(/\s/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) && (ribuan || t.includes(','))) t = t.replace(/\./g, '').replace(',', '.');
  else if (ribuan && /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else t = t.replace(',', '.');
  return /^\d+(\.\d+)?$/.test(t) ? String(+t) : '';
}
/** "LA", "CBT", "Cibitung" -> nama plant lengkap. */
function cariPlant(plants: string[], v: string) {
  const x = v.toLowerCase().replace(/^plant\s+/, '');
  return plants.find(p => {
    const n = p.toLowerCase().replace(/^plant\s+/, '');
    return n === x || (n.includes(' ') && n.split(' ').map(y => y[0]).join('') === x) || (x.length === 3 && n[0] + n.slice(1).replace(/[aiueo]/g, '').slice(0, 2) === x);
  });
}

export function rapikanMaster(lembar: Lembar, master: Master, jenisKosong = ''): Bacaan {
  const plants = plantList(master), catatan: string[] = [], hasil: Lembar = {};
  const jenis = new Map<string, string[]>(daftarJenis(master).map(r => [r[0].toLowerCase(), [...r]]));
  const isi: unknown[][] = [], judulTerbaca: string[] = [];
  let tanpaJenis = 0;
  for (const [nama, rows] of Object.entries(lembar)) {
    const baku = JUDUL_TAB[kode(nama)];
    if (baku) {
      const n = rows.slice(0, 20).findIndex(r => r.filter(v => TAB[baku].some(t => kode(t) === kode(v))).length >= Math.min(2, TAB[baku].length));
      if (n >= 0) hasil[baku] = [rows[n].map(v => TAB[baku].find(t => kode(t) === kode(v)) || rapi(v)), ...rows.slice(n + 1)];
    }
  }
  // daftar jenis di file didahulukan, lalu ditambah jenis yang baru ditemukan di baris item
  if (hasil.Jenis_item) for (const r of daftarJenis({ jenisItem: hasil.Jenis_item.slice(1).map(r => TAB.Jenis_item.map(t => rapi(r[hasil.Jenis_item[0].indexOf(t)])).join('|')).join('\n') })) jenis.set(r[0].toLowerCase(), [r[0], r[1], r[2], r[3] || jenis.get(r[0].toLowerCase())?.[3] || '']);
  const semuaSub = () => [...jenis.values()].flatMap(r => subJenis(r).map(s => [s, r[0]] as const));
  const jenisBaru = new Set<string>(), subBaru = new Map<string, Set<string>>();
  const STANDAR = /^pipa (retail|standar[td]?)$/i;

  for (const [nama, rows] of Object.entries(lembar)) {
    if (JUDUL_TAB[kode(nama)] || kode(nama) === 'petunjuk') continue;
    const h = kepalaItem(rows);
    if (!h) { const r = rows.find(x => x.filter(v => rapi(v)).length > 1); if (r) judulTerbaca.push(`${nama}: ${r.map(rapi).filter(Boolean).slice(0, 8).join(', ')}`); continue; }
    if (rows[h.baris].some(v => ['timestamp', 'idtemuan'].includes(kode(v)))) continue; // rekap temuan, bukan master
    const ambil = (r: unknown[], k: string) => (h.letak[k] === undefined ? '' : r[h.letak[k]]);
    for (const r of rows.slice(h.baris + 1)) {
      const item = rapi(ambil(r, 'nama'));
      if (!item) continue;
      let j = rapi(ambil(r, 'jenis')), sub = rapi(ambil(r, 'sub')).replace(/,/g, ' ');
      if (!j && sub && jenis.has(sub.toLowerCase())) { j = sub; sub = ''; }
      if (!j) { tanpaJenis++; j = jenisKosong; if (!j) continue; }
      let ada = jenis.get(j.toLowerCase());
      if (!ada) {
        const s = semuaSub().find(x => sama(x[0], j)); // yang ditulis ternyata nama sub kategori
        if (s) { ada = jenis.get(s[1].toLowerCase()); sub ||= s[0]; } else if (STANDAR.test(j)) ada = [...jenis.values()].find(x => STANDAR.test(x[0]));
      }
      if (!ada) {
        const nm = j.replace(/,/g, ' '), b = daftarJenis({ jenisItem: JENIS_BAWAAN }).find(x => sama(x[0], nm));
        ada = b ? [...b] : /fitting/i.test(nm) ? [nm, 'Fitting', 'BX', ''] : [nm, '', 'BTG', ''];
        jenis.set(nm.toLowerCase(), ada); jenisBaru.add(ada[0]);
      }
      const punya = subJenis(ada), cocok = punya.find(s => sama(ejaanSub(s), ejaanSub(sub)));
      if (cocok) sub = cocok;
      else if (sub && (jenis.has(sub.toLowerCase()) || ['pipa', 'fitting', '-'].includes(sub.toLowerCase()) || lines(master.jenisItem).some(l => sama(l.split('|')[1] || '', sub)) || ada[0] === 'Kelox')) sub = ''; // hanya mengulang nama kelompok
      else if (sub) (subBaru.get(ada[0]) ?? subBaru.set(ada[0], new Set()).get(ada[0])!).add(sub);
      const p = rapi(ambil(r, 'plant'));
      isi.push([ada[0], sub, rapi(ambil(r, 'artikel')), item, angkaBebas(ambil(r, 'berat'), false), angkaBebas(ambil(r, 'harga'), true), p.split(/[,;/]/).map(x => cariPlant(plants, x.trim()) || x.trim()).filter(Boolean).join(', ')]);
    }
    if (!Object.keys(h.letak).includes('harga')) catatan.push('Kolom harga tidak ada, jadi harga tidak diubah.');
  }
  for (const [j, s] of subBaru) {
    if (s.size > 40) { catatan.push(`${s.size} isi kolom kategori untuk ${j} terlalu banyak untuk sub kategori, jadi dilewati.`); for (const r of isi) if (r[0] === j && s.has(r[1] as string)) r[1] = ''; continue; }
    const r = jenis.get(j.toLowerCase())!, unik = [...new Map([...s].map(x => [x.toLowerCase(), x])).values()];
    r[3] = [...subJenis(r), ...unik].join(', ');
    catatan.push(`Sub kategori baru di ${j}: ${unik.slice(0, 8).join(', ')}${unik.length > 8 ? ` dan ${unik.length - 8} lagi` : ''}.`);
  }
  if (jenisBaru.size) catatan.unshift(`Jenis item baru: ${[...jenisBaru].join(', ')}. Kelompok dan satuannya bisa diatur di menu Jenis item.`);
  if (isi.length) {
    hasil.Master = [TAB.Master, ...isi];
    if (jenisBaru.size || subBaru.size || hasil.Jenis_item) hasil.Jenis_item = [TAB.Jenis_item, ...[...jenis.values()].filter(r => !hasil.Jenis_item || jenisBaru.has(r[0]) || hasil.Jenis_item.slice(1).some(x => sama(rapi(x[hasil.Jenis_item[0].indexOf('Jenis item')]), r[0])) || isi.some(x => x[0] === r[0]))];
  }
  const kosong = !Object.keys(hasil).length && !tanpaJenis;
  return { tab: hasil, item: isi.length, tanpaJenis, catatan, ...(kosong && { galat: judulTerbaca.length ? `Kolom nama item tidak ditemukan. Judul yang terbaca: ${judulTerbaca.join(' | ')}. Beri judul "Nama Item" di kolom nama barangnya.` : 'File ini kosong.' }) };
}
export const jenisPilihan = (m: Master) => keTab(m).Jenis_item.slice(1).map(r => String(r[0]));

/** Teks hasil copy dari Excel/Sheet atau file CSV. Satu kolom tanpa judul dianggap daftar nama item. */
export function dariTeks(teks: string): unknown[][] {
  const baris0 = teks.split(/\r?\n/, 1)[0], p = baris0.includes('\t') ? '\t' : baris0.split(';').length > baris0.split(',').length ? ';' : ',';
  const rows: string[][] = [[]];
  let sel = '', kutip = false;
  for (let i = 0; i < teks.length; i++) {
    const c = teks[i];
    if (kutip) { if (c === '"' && teks[i + 1] === '"') { sel += c; i++; } else if (c === '"') kutip = false; else sel += c; }
    else if (c === '"' && !sel && teks.indexOf('"', i + 1) > 0 && /^"[^"\n]*(""[^"\n]*)*"(\r?\n|$|[\t;,])/.test(teks.slice(i))) kutip = true;
    else if (c === p) { rows.at(-1)!.push(sel); sel = ''; } else if (c === '\n') { rows.at(-1)!.push(sel); rows.push([]); sel = ''; } else if (c !== '\r') sel += c;
  }
  rows.at(-1)!.push(sel);
  const isi = rows.filter(r => r.some(x => x.trim()));
  return isi.length && isi.every(r => r.length === 1) && !kepalaItem(isi) ? [['Nama Item'], ...isi] : isi;
}
