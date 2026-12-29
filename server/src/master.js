// Susunan tab master, dipakai bersama oleh server (Google Sheet) dan aplikasi web (template Excel). Murni: tanpa database.
export const TAB = {
  Jenis_item: ['Jenis item', 'Kelompok', 'Satuan', 'Sub kategori'],
  Master: ['Jenis item', 'Category', 'Article', 'Nama Item', 'BERAT', 'HARGA'],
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
/** Sub kategori bawaan Fitting. Item menyimpannya dengan ejaan sheet: "Fittng Lokal". */
const SUB_FITTING = 'Fitting Lokal, Fitting Import';
export const ejaanSub = v => (/^fit+(i?)ng lokal$/i.test(v) ? 'Fittng Lokal' : v);

const rapi = v => String(v ?? '').replace(/[|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
const kecil = v => rapi(v).toLowerCase();
const lines = s => (s || '').split('\n').map(x => x.trim()).filter(Boolean);
const kunci = baris => kecil((baris.split('|')[1] || ''));
const contoh = x => /\bCONTOH\b/.test(x);
const plantSama = (a, b) => kecil(a).replace(/^plant /, '') === kecil(b).replace(/^plant /, '');
const angka = v => { const x = /^\d{1,3}(\.\d{3})+$/.test(v) ? v.replace(/\./g, '') : v.replace(',', '.'); return v && !isNaN(+x) ? +x : v; };
const semuaPlant = v => !v || /^semua( plant)?$/i.test(v);

const rapiSub = (n, v) => (v === '-' ? '-' : [...new Map(String(v || '').split(',').map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean).map(x => [x.toLowerCase(), x])).values()].join(', ')) || (n === 'Fitting' ? SUB_FITTING : '');
/** Daftar sub kategori sebuah baris jenis. "-" = sengaja dikosongkan. */
export const subJenis = r => (r[3] === '-' ? [] : (r[3] || '').split(', ').filter(Boolean));
/** Tulisan baku satu baris; sub kategori bawaan tidak ditulis supaya sama dengan isi Sheet lama. */
export const tulisJenis = r => (r[3] && !(r[0] === 'Fitting' && r[3] === SUB_FITTING) ? r.slice(0, 4) : r.slice(0, 3)).join('|');
const STANDART = /^pipa (retail|standar[td]?)$/i; // ejaan yang dipakai orang untuk kelompok yang sama
const utama = v => KELOMPOK_UTAMA.find(u => u.toLowerCase() === v.toLowerCase()) || (/^pipa standar[td]?$/i.test(v) ? 'Pipa Standart' : undefined);
/** [nama, kelompok, satuan, sub kategori] tiap jenis. Master lama tanpa daftar memakai bawaan. */
export const daftarJenis = master => lines(master?.jenisItem || JENIS_BAWAAN).map(l => l.split('|').map(x => x.trim())).filter(x => x[0])
  .map(([n, k = '', s = '', sub]) => [n, k || utama(n) || '', /^(bx|box|dus)$/i.test(s) ? 'BX' : 'BTG', rapiSub(n, sub)]);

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
    Master: [...item.keys()].map(k => [...k.split('|').map((v, i) => (i === 4 ? angka(v.includes(',') ? v : v && +v ? String(+v) : v) : i === 5 ? angka(v) : v))]),
    Jenis_defect: lines(master.defect).filter(x => !contoh(x)).map(l => l.split('|').map(x => x.trim())).map(([asal, d = '', f]) => [d, asal, f || 'Semua']),
    Kategori_defect: lines(master.kategori).map(l => l.split('|').map(x => x.trim())).map(([c, j]) => [c, j || 'Semua']),
    Rak: perPlant('rak'),
    Coretan: perPlant('warna'),
  };
  return Object.fromEntries(Object.entries(TAB).map(([t, kepala]) => [t, [kepala, ...isi[t]]]));
}

/** Sidik pendek sebuah teks, untuk tahu apakah baris Sheet berubah sejak pengambilan terakhir. */
const sidikTeks = t => { let a = 5381, b = 52711; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = (a * 33) ^ c; b = (b * 33) ^ (c + 7); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

/**
 * Gabungan tiga arah. sheet = isi tab sekarang, app = isi aplikasi, dasar = isi tab pada pengambilan terakhir.
 * Yang ditambah, diubah, atau dihapus di aplikasi tetap berlaku; perubahan di Sheet juga masuk. Tanpa dasar: Sheet menang.
 */
function tigaArah(sheet, app, dasar, baku = x => x, kunci = x => x) {
  if (!dasar) return sheet;
  const S = new Set(sheet), B = new Set(dasar), a = app.map(baku), A = new Set(a);
  if (S.size === B.size && sheet.every(x => B.has(x))) return app;
  const hasil = [...sheet.filter(x => A.has(x) || !B.has(x)), ...a.filter(x => !B.has(x) && !S.has(x))];
  const per = new Map(); // baris yang sama diubah di dua tempat: Sheet yang dipakai
  for (const x of hasil) if (!per.has(kunci(x))) per.set(kunci(x), x);
  return [...per.values()];
}

/**
 * Isi tab digabung dengan aplikasi (lihat tigaArah). Dipanggil tanpa ingatan (import Excel): isi tab menang. Kolom Plant kosong = semua plant. Item yang pernah datang dari Sheet lalu dihapus di sana ikut hilang.
 * Yang hanya ada di aplikasi tetap; sel, tab kosong, atau tab yang tidak ada tidak menghapus apa pun.
 * ingatan = hasil "nama" dari pengambilan terakhir: { nama, dasar }. Bentuk lama berupa daftar nama saja.
 */
export function gabungMaster(master, tab, ingatan = []) {
  const sebelumnya = Array.isArray(ingatan) ? ingatan : ingatan.nama;
  const dasar = Array.isArray(ingatan) ? {} : ingatan.dasar;
  // tab yang sudah tersambung sebelum ada ingatan: anggap Sheet belum berubah, jadi isi aplikasi dipertahankan
  const dasarUntuk = (tabnya, isi, lama) => lama || (Array.isArray(ingatan) && arguments.length > 2 && master.sheet?.includes(tabnya) ? isi : undefined);
  const dasarBaru = { ...dasar, plants: Object.keys(master.plant) };
  const plants = Object.keys(master.plant);
  const dipakai = [], salah = [];
  const hasil = { ...master };

  // jenis item: daftar di tab menggantikan seluruh daftar
  const lamaJenis = daftarJenis(master).map(x => x[0]);
  const jenis = [...new Map(kolom(tab.Jenis_item, TAB.Jenis_item).filter(r => r[0]).map(r => [r[0].toLowerCase(), r])).values()];
  if (jenis.length) {
    // "Pipa Standar" di Sheet mengikuti ejaan kelompok yang dipakai aplikasi
    const standar = daftarJenis(master).map(r => r[1]).find(k => utama(k) === 'Pipa Standart') || 'Pipa Standart';
    // besar kecil huruf kelompok mengikuti aplikasi: "Pipa Project" di Sheet masuk "PIPA PROJECT"
    const ejaan = new Map([...KELOMPOK_UTAMA, ...daftarJenis(master).map(r => r[1])].filter(Boolean).map(k => [k.toLowerCase(), k]));
    const baku = teks => daftarJenis({ jenisItem: teks }).map(r => tulisJenis([r[0], utama(r[1]) === 'Pipa Standart' ? standar : ejaan.get(r[1].toLowerCase()) || r[1], r[2], r[3]]));
    // import Excel lama tanpa kolom Sub kategori: sub yang sudah diatur tetap dipakai
    const adaSub = (tab.Jenis_item[0] || []).map(kecil).includes('sub kategori'), subLama = new Map(daftarJenis(master).map(r => [r[0].toLowerCase(), r[3]]));
    const isi = baku(jenis.map(r => (adaSub || arguments.length > 2 ? r : [...r.slice(0, 3), subLama.get(r[0].toLowerCase()) || '']).join('|')).join('\n'));
    hasil.jenisItem = tigaArah(isi, daftarJenis(master).map(tulisJenis), dasarUntuk('Jenis_item', isi, dasar.jenis && baku(dasar.jenis.join('\n'))), undefined, x => x.split('|')[0].toLowerCase()).join('\n');
    dasarBaru.jenis = isi; dipakai.push('Jenis_item');
  }
  const kiniJenis = daftarJenis(hasil).map(x => x[0]), subPer = new Map(daftarJenis(hasil).map(r => [r[0], subJenis(r)]));
  const cariSub = (j, v) => { const x = ejaanSub(v).toLowerCase(), s = v && subPer.get(j)?.find(y => ejaanSub(y).toLowerCase() === x); return s ? ejaanSub(s) : ''; };
  const cariJenis = v => kiniJenis.find(x => x.toLowerCase() === v.toLowerCase()) || (STANDART.test(v) ? kiniJenis.find(x => STANDART.test(x)) : undefined);

  // item
  const item = [], asing = new Set(); // asing: jenisnya sudah diganti nama atau dihapus di aplikasi
  // item berlaku di semua plant; yang tampil di tiap plant mengikuti jenis yang aktif di sana
  for (const [j, cat, art, nama, berat, harga] of kolom(tab.Master, TAB.Master)) {
    if (!nama) continue;
    const jn = cariJenis(j);
    if (!jn) { asing.add(nama.toLowerCase()); salah.push(`Master: jenis "${j}" belum ada di daftar jenis item (${nama})`); continue; }
    item.push({ isi: [jn, nama, art, harga, berat, cariSub(jn, cat)] });
  }
  if (item.length) dipakai.push('Master');
  const hapus = new Set(item.length ? sebelumnya : []);
  const sidikItem = {};
  for (const x of item) { const k = x.isi[1].toLowerCase(); sidikItem[k] = sidikTeks((sidikItem[k] || '') + JSON.stringify(x.isi)); }
  if (item.length) dasarBaru.item = sidikItem;
  /** Baris item di Sheet belum berubah sejak terakhir: isi aplikasi yang berlaku, termasuk bila sudah dihapus di sana. */
  const tetap = (k, p) => dasar.item?.[k] === sidikItem[k] && dasar.plants?.includes(p);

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
      const baru = new Map(item.filter(x => !tetap(x.isi[1].toLowerCase(), p)).map(x => [x.isi[1].toLowerCase(), x.isi]));
      const sendiri = lines(d.item).filter(x => !contoh(x) && !baru.has(kunci(x)) && !(hapus.has(kunci(x)) && !sidikItem[kunci(x)] && !(asing.has(kunci(x)) && kiniJenis.includes(x.split('|')[0].trim()))));
      d.item = [...sendiri, ...[...baru].map(([k, v]) => v.map((x, i) => x || (i === 5 && !subPer.get(v[0])?.length ? '' : lama.get(k)?.[i] || '')).join('|').replace(/\|$/, ''))].join('\n');
    }
    for (const [f, nm, per] of [['rak', 'Rak', rak], ['warna', 'Coretan', warna]]) if (per.has(p)) {
      const isi = [...per.get(p)];
      d[f] = tigaArah(isi, lines(d[f]), dasarUntuk(nm, isi, dasar[f]?.[p])).join('\n');
      dasarBaru[f] = { ...dasarBaru[f], [p]: isi };
    }
    return [p, d];
  }));

  const defect = [...new Set(kolom(tab.Jenis_defect, TAB.Jenis_defect).filter(([d, a]) => a && d).map(([d, a, f]) => [a, d, f || 'Semua'].join('|')))];
  const bakuDefect = l => { const [a, d = '', f] = l.split('|').map(x => x.trim()); return [a, d, f || 'Semua'].join('|'); };
  if (defect.length) { hasil.defect = tigaArah(defect, lines(master.defect), dasarUntuk('Jenis_defect', defect, dasar.defect), bakuDefect, x => x.split('|').slice(0, 2).join('|').toLowerCase()).join('\n'); dasarBaru.defect = defect; dipakai.push('Jenis_defect'); }
  const kategori = [...new Set(kolom(tab.Kategori_defect, TAB.Kategori_defect).filter(r => r[0]).map(([c, j]) => (j && !/^semua$/i.test(j) ? `${c}|${cariJenis(j) || j}` : c)))];
  if (kategori.length) { hasil.kategori = tigaArah(kategori, lines(master.kategori), dasarUntuk('Kategori_defect', kategori, dasar.kategori), x => x.split('|').map(y => y.trim()).join('|').replace(/\|(semua)?$/i, '')).join('\n'); dasarBaru.kategori = kategori; dipakai.push('Kategori_defect'); }

  const sidik = m => JSON.stringify([m.jenisItem, m.defect, m.kategori, plants.map(p => [m.plant[p].item, m.plant[p].rak, m.plant[p].warna, m.plant[p].jenis])]);
  return {
    master: hasil, berubah: sidik(hasil) !== sidik(master), dipakai, salah,
    nama: { nama: item.length ? [...Object.keys(sidikItem), ...sebelumnya.filter(x => asing.has(x))] : sebelumnya, dasar: dasarBaru },
    jumlah: { Jenis_item: jenis.length, Master: item.length, Jenis_defect: defect.length, Kategori_defect: kategori.length, Rak: [...rak.values()].reduce((n, s) => n + s.size, 0), Coretan: [...warna.values()].reduce((n, s) => n + s.size, 0) },
  };
}

const barisItem = l => l.split('|').map(rapi).slice(0, 6);
const bakuItem = l => barisItem(l).join('|').replace(/\|+$/, '');
/** Beda rak, coretan, dan item satu plant. Hanya perubahannya yang dikirim SPV, jadi dua orang bisa mengubah bersamaan. Item yang hilang tidak dihitung: menghapus item hanya lewat Admin. */
export function bandingPlant(lama, baru, plant) {
  const daftar = f => {
    const a = lines(lama.plant[plant]?.[f]), z = lines(baru.plant[plant]?.[f]), A = new Set(a.map(kecil)), Z = new Set(z.map(kecil));
    return { tambah: z.filter(x => !A.has(kecil(x))), hapus: a.filter(x => !Z.has(kecil(x))) };
  };
  const a = new Map(lines(lama.plant[plant]?.item).map(l => [kunci(l), l])), z = lines(baru.plant[plant]?.item).filter(kunci), ada = new Set(z.map(kunci));
  const hilang = [...a.keys()].filter(k => !ada.has(k)), muncul = z.filter(l => !a.has(kunci(l)));
  const art = l => barisItem(l)[2] || '';
  const item = [];
  for (const l of z) {
    const k = kunci(l);
    if (a.has(k)) { if (bakuItem(a.get(k)) !== bakuItem(l)) item.push({ lama: k, isi: bakuItem(l) }); continue; }
    // nama yang diganti: cocok article-nya, atau urutannya bila jumlah yang hilang dan muncul sama
    const dari = hilang.find(h => art(l) && art(a.get(h)) === art(l)) || (hilang.length === muncul.length ? hilang[muncul.indexOf(l)] : undefined);
    item.push({ ...(dari && { lama: dari }), isi: bakuItem(l) });
  }
  return { rak: daftar('rak'), warna: daftar('warna'), item };
}
/** Terapkan perubahan dari bandingPlant. boleh(jenis, nama) = item yang dipegang SPV itu. Dipakai server (penentu) dan aplikasi (tampilan). */
export function terapkanPlant(master, plant, ubah, boleh) {
  const salah = [], d = master.plant[plant];
  const daftar = f => {
    const h = new Set((ubah[f]?.hapus || []).map(kecil)), per = new Map(lines(d[f]).filter(x => !h.has(kecil(x))).map(x => [kecil(x), x]));
    for (const x of (ubah[f]?.tambah || []).map(rapi)) if (x && !per.has(kecil(x))) per.set(kecil(x), x);
    return [...per.values()].join('\n');
  };
  const semua = new Map(Object.values(master.plant).flatMap(p => lines(p.item)).map(l => [kunci(l), l]));
  const jenis = daftarJenis(master).map(r => r[0]), ganti = [];
  for (const x of ubah.item || []) {
    const v = barisItem(String(x?.isi ?? '')), [j, nama = '', , harga = '', berat = ''] = v, k = kecil(nama), dari = kecil(x?.lama) || k;
    const asal = semua.get(dari);
    if (!nama) salah.push('Item tanpa nama');
    else if (!jenis.includes(j) || !boleh(j, nama) || (asal && !boleh(barisItem(asal)[0], barisItem(asal)[1]))) salah.push(`${nama}: jenis "${j}" bukan bagian Anda`);
    else if (![harga, berat].every(n => !n || /^\d+([.,]\d+)*$/.test(n))) salah.push(`${nama}: harga dan berat harus angka`);
    else if (dari !== k && semua.has(k)) salah.push(`${nama}: nama ini sudah dipakai item lain`);
    else { ganti.push([asal ? dari : k, v.join('|').replace(/\|+$/, '')]); semua.delete(dari); semua.set(k, v.join('|')); }
  }
  const hasil = Object.fromEntries(Object.entries(master.plant).map(([p, x]) => {
    if (!ganti.length) return [p, x];
    const isi = new Map(lines(x.item).map(l => [kunci(l), l])), baru = new Map(ganti);
    return [p, { ...x, item: [...[...isi].map(([k, l]) => baru.get(k) ?? l), ...[...baru].filter(([k]) => !isi.has(k)).map(([, l]) => l)].join('\n') }];
  }));
  hasil[plant] = { ...hasil[plant], rak: daftar('rak'), warna: daftar('warna') };
  return { master: { ...master, plant: hasil }, salah };
}
