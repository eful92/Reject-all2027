import type { LocalRec } from '../db';
import { fmt, uom } from '../domain';

const tanggal = (t: string) => { const d = new Date(t + 'T00:00'); return isNaN(+d) ? t : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: '2-digit' }) }); };
type Props = { rows: LocalRec[]; pilih?: Set<string>; onPilih: (s: Set<string>) => void; onBuka: (uid: string) => void };

/** Daftar temuan untuk HP: satu kartu per temuan. Kotak centang hanya bila pilih diberikan. */
export default function Kartu({ rows, pilih, onPilih, onBuka }: Props) {
  const ganti = (uid: string) => { const s = new Set(pilih); if (!s.delete(uid)) s.add(uid); onPilih(s); };
  return (
    <ul className="kartu">
      {rows.map(r => (
        <li key={r.uid} data-s={r.status} className={pilih?.has(r.uid) ? 'dipilih' : undefined}>
          {pilih && <label className="centang"><input type="checkbox" aria-label={`Pilih ${r.item}`} checked={pilih.has(r.uid)} onChange={() => ganti(r.uid)} /></label>}
          <button type="button" onClick={() => onBuka(r.uid)}>
            <span className="atas"><b>{r.item}</b><span className="jml"><b>{fmt(+r.qty)}</b> <small>{uom(r.jenis)}</small></span></span>
            <span className="bawah">
              <small>{tanggal(r.tgl)} · {r.plant.replace(/^Plant /, '')} · {r.defect}</small>
              <span className={'badge s' + r.status.replace(/ /g, '')} title={r.status}>{r.status.replace(/^Menunggu .*/, 'Menunggu')}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
