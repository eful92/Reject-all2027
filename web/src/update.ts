import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

let terapkan: (() => void) | null = null;
const pendengar = new Set<() => void>();
const jalankan = registerSW({
  immediate: true,
  onNeedRefresh() { terapkan = () => void jalankan(true); pendengar.forEach(f => f()); },
  onRegisteredSW(_, reg) {
    // cek versi baru saat aplikasi dibuka lagi, dan tiap 15 menit bila layar terus menyala
    const cek = () => { if (!document.hidden && navigator.onLine) reg?.update().catch(() => {}); };
    document.addEventListener('visibilitychange', cek);
    setInterval(cek, 15 * 60_000);
  },
});
/** Fungsi untuk memperbarui, atau null bila belum ada versi baru. Tidak pernah memuat ulang sendiri. */
export const useUpdate = () => useSyncExternalStore(f => { pendengar.add(f); return () => { pendengar.delete(f); }; }, () => terapkan);
