export type Tab = Record<string, unknown[][] | undefined>;
type M = { plant: Record<string, { pic: string; warna: string; item: string; rak?: string; jenis?: string[] }>; defect: string; kategori?: string; jenisItem?: string };
export const TAB: Record<'Jenis_item' | 'Master' | 'Jenis_defect' | 'Kategori_defect' | 'Rak' | 'Coretan', string[]>;
export const KELOMPOK_UTAMA: string[];
export const JENIS_BAWAAN: string;
export function daftarJenis(master?: { jenisItem?: string }): [string, string, 'BX' | 'BTG'][];
export function keTab(master: M): Record<string, (string | number)[][]>;
export function gabungMaster<T extends M>(master: T, tab: Tab, sebelumnya?: string[]): { master: T; berubah: boolean; dipakai: string[]; salah: string[]; nama: string[]; jumlah: Record<string, number> };
