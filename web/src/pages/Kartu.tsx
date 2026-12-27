import type { LocalRec } from '../db';
import { ONLINE_MODE } from '../sync';
import { areaRak, fmt, uomRec } from '../domain';

const tanggal = (t: string) => { const d = new Date(t + 'T00:00'); return isNaN(+d) ? t : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: '2-digit' }) }); };

/** Daftar temuan untuk HP: dua baris per temuan. */
export default function Kartu({ rows, onBuka }: { rows: LocalRec[]; onBuka: (uid: string) => void }) {
  return (
    <ul className="kartu">
      {rows.map(r => {
        const area = areaRak(r.rak);
        return (
          <li key={r.uid} data-s={r.status}>
            <button type="button" onClick={() => onBuka(r.uid)}>
              <span className="atas"><b>{r.item}</b><span className="jml"><b>{fmt(+r.qty)}</b> <small>{uomRec(r)}</small></span></span>
              <span className="bawah">
                <small>{tanggal(r.tgl)} · {r.plant.replace(/^Plant /, '')} · {r.defect}</small>
                {ONLINE_MODE && !r.remote && !r.uid.startsWith('dummy-') ? <span className="badge antre">Belum terkirim</span> : r.status === 'Ditolak' ? <span className="badge sDitolak">Ditolak</span> : area && <span className="badge area">Area {area}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
