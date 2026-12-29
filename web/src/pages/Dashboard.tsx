import { useEffect, useRef, useState } from 'react';
import type { LocalRec } from '../db';
import { dalamBagian, subItem, type User } from '../domain';

// dipakai iframe dashboard untuk relasi item → sub kategori
(window as Window & { subItem?: typeof subItem }).subItem = subItem;

/** Dashboard yang sudah ada ("Dashboard (1).html"), diisi temuan dari IndexedDB. */
export default function Dashboard({ records, plant, user, aktif }: { records: LocalRec[]; plant: string; user: User; aktif: boolean }) {
  // iframe membaca IndexedDB sendiri, jadi saringan plant SPV QA dan bagian SPV dititipkan lewat window
  (window as Window & { bagianUser?: (r: LocalRec) => boolean }).bagianUser = r => (user.peran === 'SPV QA' ? r.plant === user.plant : user.peran !== 'SPV' || dalamBagian(user, r));
  const ref = useRef<HTMLIFrameElement>(null);
  const [top] = useState(() => document.querySelector('header')?.offsetHeight ?? 64);
  useEffect(() => {
    // muat ulang datanya saja, filter yang dipilih tetap
    (ref.current?.contentWindow as (Window & { reload?: (force: boolean) => void }) | null)?.reload?.(true);
  }, [records, user.plant, user.bagian?.join()]);
  return <iframe ref={ref} name={plant} id="dash" className={aktif ? '' : 'sembunyi'} onLoad={e => {
    const doc = e.currentTarget.contentDocument;
    const css = [...document.styleSheets].flatMap(s => [...s.cssRules]).filter(r => r instanceof CSSFontFaceRule).map(r => r.cssText).join('');
    doc?.head.append(Object.assign(doc.createElement('style'), { textContent: css + ":root{--font:'Inter Variable',system-ui,sans-serif}" }));
  }} title="Dashboard" src={`${import.meta.env.BASE_URL}dashboard.html#app`} allowFullScreen style={{ top, height: `calc(100% - ${top}px - var(--nav))` }} />;
}
