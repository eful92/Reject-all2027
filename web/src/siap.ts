/* Daftar setelan yang belum beres sebelum aplikasi dipakai, supaya pengaturan awal tinggal diikuti. */
import { daftarJenis } from '../../server/src/master.js';
import { bagianPlant, bolehItem, dalamBagian, isBox, ITEM_BAWAAN, lines, plantList, users, type Master, type User } from './domain';

export const TAB_SETTING = { jenis: 0, warna: 2, item: 3, defect: 4, user: 5, rak: 6, excel: 7, sheet: 8 };
export type Kurang = { teks: string; tab: number; plant?: string; opsional?: boolean };

const contoh = (x: string) => /\bCONTOH\b/.test(x);
const asli = (teks?: string) => lines(teks).filter(x => !contoh(x));

export const adaContoh = (m: Master) =>
  contoh(m.defect) || Object.values(m.plant).some(d => [d.item, d.rak || '', d.warna].some(contoh));

/** Buang semua baris bertulisan CONTOH. Data asli tidak disentuh. */
export function hapusContoh(m: Master): Master {
  const bersih = (t: string) => asli(t).join('\n');
  return {
    ...m, defect: bersih(m.defect),
    plant: Object.fromEntries(Object.entries(m.plant).map(([p, d]) => [p, { ...d, item: bersih(d.item), rak: bersih(d.rak || ''), warna: bersih(d.warna) }])),
  };
}

export function cekSiap(m: Master, tanpaSandi: string[] = []): Kurang[] {
  const hasil: Kurang[] = [];
  const semua = users(m);
  const item = asli(Object.values(m.plant)[0]?.item); // satu daftar untuk semua plant
  if (!ITEM_BAWAAN.length && !item.length) hasil.push({ teks: 'Daftar item belum diimport', tab: TAB_SETTING.item });
  else {
    const n = item.filter(x => !x.split('|')[3]?.trim()).length;
    if (n) hasil.push({ teks: `${n.toLocaleString('id-ID')} item belum ada harga`, tab: TAB_SETTING.item, opsional: true });
    const isi = new Set(item.map(x => x.split('|')[0].trim())), tanpa = daftarJenis(m).map(r => r[0]).filter(j => !isi.has(j) && Object.values(m.plant).some(d => d.jenis?.includes(j)));
    if (item.length && !ITEM_BAWAAN.length && tanpa.length) hasil.push({ teks: `Belum ada item untuk ${tanpa.join(', ')}, jadi belum muncul di form`, tab: TAB_SETTING.item, opsional: true });
  }
  // plant tanpa PIC belum dipakai input, jadi tidak ditagih
  for (const p of plantList(m).filter(p => semua.some(u => u.peran === 'PIC' && u.plant === p))) {
    const d = m.plant[p];
    if (!asli(d.warna).length) hasil.push({ teks: `${p}: warna coretan belum diisi (wajib di form)`, tab: TAB_SETTING.warna, plant: p });
    if (!asli(d.rak).length) hasil.push({ teks: `${p}: rak belum diisi`, tab: TAB_SETTING.rak, plant: p, opsional: true });
  }
  // pembagian tugas: setiap bagian yang aktif di plant perlu PIC dan SPV, dan bagian user harus masih ada
  for (const p of plantList(m)) for (const peran of ['PIC', 'SPV']) {
    const orang = semua.filter(u => u.peran === peran && u.plant === p), ada = bagianPlant(m, p);
    if (!orang.length || orang.some(u => !u.bagian?.length)) continue;
    const kosong = ada.filter(b => !orang.some(u => u.bagian!.includes(b)));
    if (kosong.length) hasil.push({ teks: `${p}: belum ada ${peran} untuk ${kosong.join(', ')}`, tab: TAB_SETTING.user, opsional: true });
    const tanpaIsi = orang.filter(u => !u.bagian!.some(b => ada.includes(b)));
    if (tanpaIsi.length) hasil.push({ teks: `${p}: bagian ${tanpaIsi.map(u => u.nama).join(', ')} sudah tidak ada, pilih lagi bagiannya`, tab: TAB_SETTING.user });
  }
  const umum = semua.filter(u => /^Nama PIC\b/.test(u.nama)).length;
  if (umum) hasil.push({ teks: `${umum} user masih bernama "Nama PIC …"`, tab: TAB_SETTING.user });
  if (tanpaSandi.length) hasil.push({ teks: `${tanpaSandi.length} user belum punya kata sandi`, tab: TAB_SETTING.user });
  return hasil;
}

/** Keadaan setelan satu plant untuk SPV-nya, dan hal yang perlu dibereskan. */
export function statusSpv(m: Master, u: User): { status: Record<number, Status>; kurang: Kurang[] } {
  const d = m.plant[u.plant], n = (x: number) => x.toLocaleString('id-ID'), boleh = bolehItem(m, u), kurang: Kurang[] = [];
  const item = asli(d?.item).map(l => l.split('|').map(x => x.trim())).filter(x => boleh(x[0], x[1])), rak = asli(d?.rak).length, warna = asli(d?.warna).length;
  const pipa = (d?.jenis || []).some(j => !isBox(j) && (!u.bagian?.length || dalamBagian(u, { jenis: j, item: '' }))); // rak dan coretan hanya ditanya untuk pipa
  if (!item.length) kurang.push({ teks: 'Daftar item belum diisi', tab: TAB_SETTING.item });
  const harga = item.filter(x => !x[3]).length, berat = item.filter(x => !x[4]).length, janggal = item.filter(x => isBox(x[0]) && +(x[4] || '').replace(',', '.') > 100).length;
  if (harga) kurang.push({ teks: `${n(harga)} item belum ada harga`, tab: TAB_SETTING.item, opsional: true });
  if (berat) kurang.push({ teks: `${n(berat)} item belum ada berat`, tab: TAB_SETTING.item, opsional: true });
  if (janggal) kurang.push({ teks: `${n(janggal)} item beratnya di atas 100 kg per box. Periksa, satuannya harus kg`, tab: TAB_SETTING.item });
  if (pipa && !warna) kurang.push({ teks: 'Warna coretan belum diisi (wajib di form)', tab: TAB_SETTING.warna });
  if (pipa && !rak) kurang.push({ teks: 'Rak belum diisi', tab: TAB_SETTING.rak, opsional: true });
  const isi = (x: number, satuan: string, wajib: boolean): Status => (x ? { teks: `${n(x)} ${satuan}`, beres: true } : { teks: wajib ? 'Belum diisi' : 'Tidak dipakai di form Fitting', beres: false, opsional: !wajib });
  return { status: { 3: isi(item.length, 'item', true), 6: isi(rak, 'rak', pipa), 2: isi(warna, 'warna', pipa) }, kurang };
}

export type Status = { teks: string; beres: boolean; opsional?: boolean };
/** Keadaan tiap menu Setting dalam satu kalimat pendek. */
export function statusSetting(m: Master, tanpaSandi: string[] = []): Record<number, Status> {
  const semua = users(m), n = (x: number) => x.toLocaleString('id-ID'), pendek = (p: string) => p.replace(/^Plant /, '');
  const dipakai = plantList(m).filter(p => semua.some(u => u.peran === 'PIC' && u.plant === p));
  const plants = dipakai.length ? dipakai : plantList(m);
  const per = (isi: (p: string) => string[], satuan: string, opsional = false): Status => {
    const kosong = plants.filter(p => !isi(p).length), total = plants.reduce((a, p) => a + isi(p).length, 0);
    return kosong.length ? { teks: `Belum diisi: ${kosong.map(pendek).join(', ')}`, beres: false, opsional } : { teks: `${n(total)} ${satuan} di ${plants.length} plant`, beres: true };
  };
  const contohNama = semua.filter(u => /^Nama PIC\b/.test(u.nama)).length;
  const kurangUser = [contohNama && `${contohNama} nama masih contoh`, tanpaSandi.length && `${tanpaSandi.length} orang belum punya PIN atau sandi`].filter(Boolean).join(', ');
  const defect = asli(m.defect).length, item = asli(Object.values(m.plant)[0]?.item).length;
  return {
    0: { teks: `${daftarJenis(m).length} jenis`, beres: true },
    2: per(p => asli(m.plant[p].warna), 'warna'),
    3: ITEM_BAWAAN.length ? { teks: `${n(ITEM_BAWAAN.length)} item bawaan`, beres: true } : item ? { teks: `${n(item)} item untuk semua plant`, beres: true } : { teks: 'Belum diisi', beres: false },
    4: defect ? { teks: `${n(defect)} jenis defect`, beres: true } : { teks: 'Belum diisi', beres: false },
    5: kurangUser ? { teks: kurangUser, beres: false } : { teks: `${semua.length} orang`, beres: true },
    6: per(p => asli(m.plant[p].rak), 'rak', true),
    8: m.sheet?.length ? { teks: 'Tersambung', beres: true } : { teks: 'Belum tersambung', beres: false, opsional: true },
  };
}
