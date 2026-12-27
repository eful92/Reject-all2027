import { useSyncExternalStore } from 'react';

const lebar = matchMedia('(min-width:900px)');
/** true di layar HP. Batasnya sama dengan @media di styles.css. */
export const useHp = () => useSyncExternalStore(f => { lebar.addEventListener('change', f); return () => lebar.removeEventListener('change', f); }, () => !lebar.matches);
