// Master item dan jenis defect dari Google Sheet (tab "Master" dan "Jenis_defect"). Murni: tidak menyentuh database.
const J = ['Pipa Standart', 'Pipa Project', 'Fitting', 'Fitting PPR', 'HDPE', 'Pipa PPR', 'SAFE', 'Kelox', 'PPSU', 'JACKING', 'Lite', 'Lok', 'Explas']; // sama dengan J di web/src/domain.ts
const CATEGORY = ['Fittng Lokal', 'Fitting Import']; // ejaan mengikuti sheet
const rapi = v => String(v ?? '').replace(/[|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
const lines = s => (s || '').split('\n').map(x => x.trim()).filter(Boolean);
const kunci = baris => (baris.split('|')[1] || '').trim().toLowerCase();

/** Ambil kolom menurut judul di baris pertama, dalam urutan yang diminta. */
function kolom(sheet, judul) {
  const ada = (sheet?.[0] || []).map(v => rapi(v).toLowerCase());
  const letak = judul.map(j => ada.indexOf(j.toLowerCase()));
  return (sheet || []).slice(1).map(r => letak.map(i => (i < 0 ? '' : rapi(r[i]))));
}

/**
 * Sheet menang: item di sheet berlaku untuk semua plant, item yang dihapus dari sheet ikut hilang.
 * Item yang hanya ada di aplikasi tetap. Sel kosong tidak menghapus isi lama; sheet kosong tidak mengubah apa pun.
 * sebelumnya = nama item (huruf kecil) dari pengambilan terakhir.
 */
export function gabungMaster(master, item, defect, sebelumnya = []) {
  const dariSheet = new Map();
  let dilewati = 0;
  for (const [j, cat, art, nama, berat, harga] of kolom(item, ['Jenis item', 'Category', 'Article', 'Nama Item', 'BERAT', 'HARGA'])) {
    if (!nama) continue;
    const jenis = J.find(x => x.toLowerCase() === (/^pipa retail$/i.test(j) ? 'pipa standart' : j.toLowerCase()));
    if (!jenis) { dilewati++; continue; }
    dariSheet.set(nama.toLowerCase(), [jenis, nama, art, harga, berat, jenis === 'Fitting' ? CATEGORY.find(c => c.toLowerCase() === cat.toLowerCase()) || '' : '']);
  }
  const hapus = new Set(dariSheet.size ? sebelumnya : []);
  const plant = Object.fromEntries(Object.entries(master.plant).map(([p, d]) => {
    const lama = new Map(lines(d.item).map(x => [kunci(x), x.split('|').map(y => y.trim())]));
    const sendiri = lines(d.item).filter(x => !dariSheet.has(kunci(x)) && !hapus.has(kunci(x)));
    const sheet = [...dariSheet].map(([k, v]) => v.map((x, i) => x || (i === 5 && v[0] !== 'Fitting' ? '' : lama.get(k)?.[i] || '')).join('|').replace(/\|$/, ''));
    return [p, dariSheet.size ? { ...d, item: [...sendiri, ...sheet].join('\n') } : d];
  }));
  const daftar = [...new Set(kolom(defect, ['Asal Reject', 'Jenis_cacat', 'jenis_Fisik']).filter(([a, d]) => a && d).map(([a, d, f]) => [a, d, f || 'Semua'].join('|')))];
  const hasil = { ...master, plant, defect: daftar.length ? daftar.join('\n') : master.defect };
  if (dariSheet.size || daftar.length) hasil.sheet = 1; // aplikasi menandai bahwa item dan defect diatur di Sheet
  const berubah = hasil.sheet !== master.sheet || hasil.defect !== master.defect || Object.keys(plant).some(p => plant[p].item !== master.plant[p].item);
  return { master: hasil, berubah, nama: dariSheet.size ? [...dariSheet.keys()] : sebelumnya, item: dariSheet.size, defect: daftar.length, dilewati };
}
