// Unduh .xlsx dari baris yang sedang tampil; pustaka baru dimuat saat dipakai.
import { areaRak, barisSheet, SHEET, type Rec } from './domain';

const ANGKA = ['Berat', 'Total Berat', 'Jumlah Pipa Reject', 'Harga', 'Total Harga'];

export async function unduhExcel(list: Rec[], nama: string) {
  const { default: tulis } = await import('write-excel-file/browser');
  const judul = [...SHEET, 'Area'].map(value => ({ value, type: String, fontWeight: 'bold' as const }));
  const isi = list.map(r => [...barisSheet(r), areaRak(r.rak)].map((v, i) => {
    if (v === '') return null;
    return ANGKA.includes(SHEET[i]) ? { value: Number(v.replace(',', '.')), type: Number } : { value: v, type: String };
  }));
  await tulis([judul, ...isi], { columns: judul.map(k => ({ width: k.value === 'Nama Item' ? 44 : 18 })), stickyRowsCount: 1 }).toFile(nama);
}

/** Template = judul kolom ditambah isi saat ini, jadi bisa diedit lalu diimport kembali. */
export async function unduhTemplate(judul: string[], isi: string[][], nama: string) {
  const { default: tulis } = await import('write-excel-file/browser');
  const teks = (value: string) => (value ? { value, type: String } : null);
  await tulis([judul.map(value => ({ value, type: String, fontWeight: 'bold' as const })), ...isi.map(r => judul.map((_, i) => teks(r[i] || '')))],
    { columns: judul.map(t => ({ width: t === 'Nama item' ? 48 : 22 })), stickyRowsCount: 1 }).toFile(nama);
}

/** Satu file berisi semua tab master, susunannya sama dengan Google Sheet. */
export async function unduhMaster(tab: Record<string, (string | number)[][]>, petunjuk: string[]) {
  const { default: tulis } = await import('write-excel-file/browser');
  const tebal = { fontWeight: 'bold' as const, backgroundColor: '#213a37', color: '#ffffff' };
  const sel = (v: string | number, kepala: boolean) => (v === '' ? null : { value: v, type: typeof v === 'number' ? Number : String, ...(kepala && tebal) });
  const lembar = Object.entries(tab).map(([sheet, isi]) => ({
    sheet, stickyRowsCount: 1, columns: isi[0].map(j => ({ width: j === 'Nama Item' ? 46 : 20 })),
    data: isi.map((r, n) => r.map(v => sel(v, !n))),
  }));
  const awal = { sheet: 'Petunjuk', stickyRowsCount: 0, columns: [{ width: 110 }], data: petunjuk.map((v, n) => [{ value: v, type: String, ...(!n && { fontWeight: 'bold' as const }) }]) };
  await tulis([awal, ...lembar] as unknown as Parameters<typeof tulis>[0]).toFile('master-reject.xlsx');
}
export async function bacaMaster(file: File): Promise<Record<string, unknown[][]>> {
  const { default: baca } = await import('read-excel-file/browser');
  return Object.fromEntries((await baca(file)).map(x => [x.sheet, x.data as unknown[][]]));
}

export async function bacaExcel(file: File): Promise<unknown[][]> {
  const { readSheet } = await import('read-excel-file/browser');
  return readSheet(file);
}
