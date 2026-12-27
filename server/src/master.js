// Susunan tab master, dipakai bersama oleh server (Google Sheet) dan aplikasi web (template Excel). Murni: tanpa database.
export const TAB = {
  Jenis_item: ['Jenis item', 'Kelompok', 'Satuan'],
  Master: ['Jenis item', 'Category', 'Article', 'Nama Item', 'BERAT', 'HARGA', 'Plant'],
  Jenis_defect: ['Jenis_cacat', 'Asal Reject', 'jenis_Fisik'],
  Kategori_defect: ['Category', 'Berlaku untuk'],
  Rak: ['Plant', 'Kode rak'],
  Coretan: ['Plant', 'Warna'],
};
export const KELOMPOK_UTAMA = ['Pipa Standart', 'Pipa Project', 'Fitting'];
/** "Nama|Kelompok|Satuan". Kelompok kosong = berdiri sendiri di form. Kelox terbagi dua menurut nama itemnya. */
export const JENIS_BAWAAN = [
  'Pipa Standart|Pipa Standart|BTG', 'Pipa Project|Pipa Project|BTG', 'Fitting|Fitting|BX', 'Fitting PPR|Fitting|BX', 'HDPE|Pipa Project|BTG', 'Pipa PPR|Pipa Project|BTG',
  'SAFE|Pipa Project|BTG', 'Kelox|Pipa Project|BTG', 'PPSU|Fitting|BTG', 'JACKING|Pipa Project|BTG', 'Lite||BTG', 'Lok||BTG', 'Explas||BTG',
].join('\n');
const CATEGORY = ['Fittng Lokal', 'Fitting Import']; // ejaan mengikuti sheet

const rapi = v => String(v ?? '').replace(/[|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
const kecil = v => rapi(v).toLowerCase();
const lines = s => (s || '').split('\n').map(x => x.trim()).filter(Boolean);
const kunci = baris => kecil((baris.split('|')[1] || ''));
const contoh = x => /\bCONTOH\b/.test(x);
const plantSama = (a, b) => kecil(a).replace(/^plant /, '') === kecil(b).replace(/^plant /, '');
const angka = v => { const x = /^\d{1,3}(\.\d{3})+$/.test(v) ? v.replace(/\./g, '') : v.replace(',', '.'); return v && !isNaN(+x) ? +x : v; };
const semuaPlant = v => !v || /^semua( plant)?$/i.test(v);

/** [nama, kelompok, satuan] tiap jenis. Master lama tanpa daftar memakai bawaan. */
export const daftarJenis = master => lines(master?.jenisItem || JENIS_BAWAAN).map(l => l.split('|').map(x => x.trim())).filter(x => x[0])
  .map(([n, k = '', s = '']) => [n, KELOMPOK_UTAMA.includes(k) ? k : '', /^(bx|box|dus)$/i.test(s) ? 'BX' : 'BTG']);

/** Ambil kolom menurut judul di baris pertama, dalam urutan yang diminta. */
function kolom(sheet, judul) {
  const ada = (sheet?.[0] || []).map(kecil);
  const letak = judul.map(j => ada.indexOf(j.toLowerCase()));
  return (sheet || []).slice(1).map(r => letak.map(i => (i < 0 ? '' : rapi(r[i]))));
}

/** Master aplikasi -> isi tab, untuk template Excel dan tab baru di Google Sheet. Data CONTOH tidak ikut. */
export function keTab(master) {
  const plants = Object.keys(master.plant);
  const item = new Map();
  for (const p of plants) for (const l of lines(master.plant[p].item)) {
    if (contoh(l)) continue;
    const [jenis = '', nama = '', art = '', harga = '', berat = '', cat = ''] = l.split('|').map(x => x.trim());
    const k = [jenis, cat, art, nama, berat, harga].join('|');
    (item.get(k) ?? item.set(k, []).get(k)).push(p);
  }
  const perPlant = f => plants.flatMap(p => lines(master.plant[p][f]).filter(x => !contoh(x)).map(x => [p, x]));
  const isi = {
    Jenis_item: daftarJenis(master),
    Master: [...item].map(([k, p]) => [...k.split('|').map((v, i) => (i === 4 ? angka(v.includes(',') ? v : v && +v ? String(+v) : v) : i === 5 ? angka(v) : v)), p.length === plants.length ? '' : p.join(', ')]),
    Jenis_defect: lines(master.defect).filter(x => !contoh(x)).map(l => l.split('|').map(x => x.trim())).map(([asal, d = '', f]) => [d, asal, f || 'Semua']),
    Kategori_defect: lines(master.kategori).map(l => l.split('|').map(x => x.trim())).map(([c, j]) => [c, j || 'Semua']),
    Rak: perPlant('rak'),
    Coretan: perPlant('warna'),
  };
  return Object.fromEntries(Object.entries(TAB).map(([t, kepala]) => [t, [kepala, ...isi[t]]]));
}

/**
 * Isi tab menang atas aplikasi. Kolom Plant kosong = semua plant. Item yang pernah datang dari Sheet lalu dihapus di sana ikut hilang.
 * Yang hanya ada di aplikasi tetap; sel, tab kosong, atau tab yang tidak ada tidak menghapus apa pun.
 * sebelumnya = nama item (huruf kecil) dari pengambilan terakhir.
 */
export function gabungMaster(master, tab, sebelumnya = []) {
  const plants = Object.keys(master.plant);
  const dipakai = [], salah = [];
  const hasil = { ...master };

  // jenis item: daftar di tab menggantikan seluruh daftar
  const lamaJenis = daftarJenis(master).map(x => x[0]);
  const jenis = [...new Map(kolom(tab.Jenis_item, TAB.Jenis_item).filter(r => r[0]).map(r => [r[0].toLowerCase(), r])).values()];
  if (jenis.length) { hasil.jenisItem = daftarJenis({ jenisItem: jenis.map(r => r.join('|')).join('\n') }).map(r => r.join('|')).join('\n'); dipakai.push('Jenis_item'); }
  const kiniJenis = daftarJenis(hasil).map(x => x[0]);
  const cariJenis = v => kiniJenis.find(x => x.toLowerCase() === (/^pipa retail$/i.test(v) ? 'pipa standart' : v.toLowerCase()));

  // item
  const item = [];
  for (const [j, cat, art, nama, berat, harga, plant] of kolom(tab.Master, TAB.Master)) {
    if (!nama) continue;
    const jn = cariJenis(j);
    const untuk = semuaPlant(plant) ? plants : plant.split(/[,;]/).map(x => plants.find(p => plantSama(p, x)));
    if (!jn) { salah.push(`Master: jenis "${j}" belum ada di daftar jenis item (${nama})`); continue; }
    if (untuk.some(p => !p)) { salah.push(`Master: plant "${plant}" tidak dikenal (${nama})`); continue; }
    item.push({ untuk, isi: [jn, nama, art, harga, berat, CATEGORY.find(c => c.toLowerCase() === cat.toLowerCase()) || ''] });
  }
  if (item.length) dipakai.push('Master');
  const hapus = new Set(item.length ? sebelumnya : []);

  // rak dan coretan per plant: hanya plant yang disebut yang diganti
  const daftarPlant = (nm) => {
    const per = new Map();
    for (const [plant, v] of kolom(tab[nm], TAB[nm])) {
      if (!v) continue;
      const untuk = semuaPlant(plant) ? plants : [plants.find(p => plantSama(p, plant))];
      if (!untuk[0]) { salah.push(`${nm}: plant "${plant}" tidak dikenal (${v})`); continue; }
      for (const p of untuk) (per.get(p) ?? per.set(p, new Set()).get(p)).add(v);
    }
    if (per.size) dipakai.push(nm);
    return per;
  };
  const rak = daftarPlant('Rak'), warna = daftarPlant('Coretan');

  hasil.plant = Object.fromEntries(plants.map(p => {
    const d = { ...master.plant[p] };
    if (jenis.length) {
      const aktif = d.jenis || lamaJenis;
      d.jenis = kiniJenis.filter(j => aktif.includes(j) || !lamaJenis.includes(j)); // jenis baru langsung aktif
    }
    if (item.length) {
      const lama = new Map(lines(d.item).map(x => [kunci(x), x.split('|').map(y => y.trim())]));
      const baru = new Map(item.filter(x => x.untuk.includes(p)).map(x => [x.isi[1].toLowerCase(), x.isi]));
      const sendiri = lines(d.item).filter(x => !contoh(x) && !baru.has(kunci(x)) && !hapus.has(kunci(x)));
      d.item = [...sendiri, ...[...baru].map(([k, v]) => v.map((x, i) => x || (i === 5 && v[0] !== 'Fitting' ? '' : lama.get(k)?.[i] || '')).join('|').replace(/\|$/, ''))].join('\n');
    }
    if (rak.has(p)) d.rak = [...rak.get(p)].join('\n');
    if (warna.has(p)) d.warna = [...warna.get(p)].join('\n');
    return [p, d];
  }));

  const defect = [...new Set(kolom(tab.Jenis_defect, TAB.Jenis_defect).filter(([d, a]) => a && d).map(([d, a, f]) => [a, d, f || 'Semua'].join('|')))];
  if (defect.length) { hasil.defect = defect.join('\n'); dipakai.push('Jenis_defect'); }
  const kategori = [...new Set(kolom(tab.Kategori_defect, TAB.Kategori_defect).filter(r => r[0]).map(([c, j]) => (j && !/^semua$/i.test(j) ? `${c}|${cariJenis(j) || j}` : c)))];
  if (kategori.length) { hasil.kategori = kategori.join('\n'); dipakai.push('Kategori_defect'); }

  const sidik = m => JSON.stringify([m.jenisItem, m.defect, m.kategori, plants.map(p => [m.plant[p].item, m.plant[p].rak, m.plant[p].warna, m.plant[p].jenis])]);
  return {
    master: hasil, berubah: sidik(hasil) !== sidik(master), dipakai, salah,
    nama: item.length ? [...new Set(item.map(x => x.isi[1].toLowerCase()))] : sebelumnya,
    jumlah: { Jenis_item: jenis.length, Master: item.length, Jenis_defect: defect.length, Kategori_defect: kategori.length, Rak: [...rak.values()].reduce((n, s) => n + s.size, 0), Coretan: [...warna.values()].reduce((n, s) => n + s.size, 0) },
  };
}
