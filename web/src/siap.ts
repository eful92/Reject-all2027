/* Daftar setelan yang belum beres sebelum aplikasi dipakai, supaya pengaturan awal tinggal diikuti. */
import { daftarJenis } from '../../server/src/master.js';
import { bagianPlant, ITEM_BAWAAN, lines, plantList, users, type Master } from './domain';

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
  // plant tanpa PIC belum dipakai input, jadi tidak ditagih
  for (const p of plantList(m).filter(p => semua.some(u => u.peran === 'PIC' && u.plant === p))) {
    const d = m.plant[p];
    const item = asli(d.item);
    if (!ITEM_BAWAAN.length && !item.length) hasil.push({ teks: `${p}: daftar item belum diimport`, tab: TAB_SETTING.item, plant: p });
    else if (item.length) {
      const n = item.filter(x => !x.split('|')[3]?.trim()).length;
      if (n) hasil.push({ teks: `${p}: ${n.toLocaleString('id-ID')} item belum ada harga`, tab: TAB_SETTING.item, plant: p, opsional: true });
    }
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
    if (tanpaIsi.length) hasil.push({ teks: `${p}: bagian ${tanpaIsi.map(u => u.nama).join(', ')} tidak aktif lagi, form mereka kosong`, tab: TAB_SETTING.user });
  }
  const umum = semua.filter(u => /^Nama PIC\b/.test(u.nama)).length;
  if (umum) hasil.push({ teks: `${umum} user masih bernama "Nama PIC …"`, tab: TAB_SETTING.user });
  if (tanpaSandi.length) hasil.push({ teks: `${tanpaSandi.length} user belum punya kata sandi`, tab: TAB_SETTING.user });
  return hasil;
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
  const defect = asli(m.defect).length;
  return {
    0: { teks: `${daftarJenis(m).length} jenis`, beres: true },
    2: per(p => asli(m.plant[p].warna), 'warna'),
    3: ITEM_BAWAAN.length ? { teks: `${n(ITEM_BAWAAN.length)} item bawaan`, beres: true } : per(p => asli(m.plant[p].item), 'item'),
    4: defect ? { teks: `${n(defect)} jenis defect`, beres: true } : { teks: 'Belum diisi', beres: false },
    5: kurangUser ? { teks: kurangUser, beres: false } : { teks: `${semua.length} orang`, beres: true },
    6: per(p => asli(m.plant[p].rak), 'rak', true),
    8: m.sheet?.length ? { teks: 'Tersambung', beres: true } : { teks: 'Belum tersambung', beres: false, opsional: true },
  };
}

/** Item plant asal ditambahkan ke plant lain. Nama yang sama diperbarui, tidak digandakan. */
export function salinItem(m: Master, dari: string): Master {
  const nama = (x: string) => (x.split('|')[1] || '').trim().toLowerCase();
  const sumber = lines(m.plant[dari].item);
  const punya = new Set(sumber.map(nama));
  return {
    ...m,
    plant: Object.fromEntries(Object.entries(m.plant).map(([p, d]) => [p, p === dari ? d : { ...d, item: [...lines(d.item).filter(x => !punya.has(nama(x))), ...sumber].join('\n') }])),
  };
}
