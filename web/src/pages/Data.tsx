import Aksi from './Aksi';
import Kartu from './Kartu';
import { useHp } from '../layar';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { backup, db, getPhoto, restore, type LocalRec } from '../db';
import { unduhExcel } from '../excel';
import { areaRak, kelola, fmt, produk, toCsv, uomRec, type User } from '../domain';
import { banding, keTsv, KOLOM, kolom, lolos, nilaiBaris, ringkasan, RINGKAS, tampil, type Saring } from '../kolom';
import Tabel, { type Urut } from './Tabel';
import { api, ONLINE_MODE, importLocal } from '../sync';
import { hapusDummy, isDummy, isiDummy } from '../dummy';

const PERIODE = ['Semua waktu', '7 hari terakhir', '30 hari terakhir', 'Bulan ini'];
/** Tanggal lokal paling awal untuk periode yang dipilih. */
function sejak(p: number) {
  if (!p) return '';
  const n = new Date();
  const d = p === 3 ? new Date(n.getFullYear(), n.getMonth(), 1) : new Date(n.getFullYear(), n.getMonth(), n.getDate() - (p === 1 ? 6 : 29));
  return new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
}
/** Kolom yang dipilih diingat di perangkat ini. */
function kolomAwal(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem('kolomTampak') || 'null');
    const ada = Array.isArray(v) ? v.filter(x => KOLOM.some(k => k.id === x)) : [];
    return ada.length ? ada : RINGKAS;
  } catch { return RINGKAS; }
}
type Props = { records: LocalRec[]; user: User; onChanged: () => void; onInput: () => void };

export default function Data({ records, user, onChanged, onInput }: Props) {
  const [text, setText] = useState('');
  const [kc, setKc] = useState('');
  const [area, setArea] = useState('');
  const [hal, setHal] = useState(0);
  const [ukuran, setUkuran] = useState(50);
  const [periode, setPeriode] = useState(0);
  const [plant, setPlant] = useState('');
  const [jenisProduk, setProduk] = useState('');
  const [xm, setXm] = useState('');
  const [urut, setUrut] = useState<Urut>({ k: 'Tanggal temuan', arah: -1 });
  const [contoh, setContoh] = useState(150);
  const [saring, setSaring] = useState<Saring>({}); // filter per kolom di kepala tabel, seperti Excel
  const [pilih, setPilih] = useState(() => new Set<string>());
  const [tampakId, setTampakId] = useState(kolomAwal);
  const tampak = useMemo(() => KOLOM.filter(k => tampakId.includes(k.id)).sort((a, b) => tampakId.indexOf(a.id) - tampakId.indexOf(b.id)), [tampakId]);
  const gantiTampak = (id: string[]) => {
    // urutan mengikuti susunan ringkas lalu susunan sheet
    const rapi = [...RINGKAS.filter(x => id.includes(x)), ...KOLOM.map(k => k.id).filter(x => id.includes(x) && !RINGKAS.includes(x))];
    setTampakId(rapi);
    try { localStorage.setItem('kolomTampak', JSON.stringify(rapi)); } catch { /* tidak diingat */ }
  };
  const hp = useHp();
  const [bentuk, setBentuk] = useState(() => { try { return localStorage.getItem('bentukData') || 'kartu'; } catch { return 'kartu'; } });
  const gantiBentuk = (v: string) => { setBentuk(v); try { localStorage.setItem('bentukData', v); } catch { /* tidak diingat */ } };
  const [panel, setPanel] = useState(false); // saringan di HP
  const [csv, setCsv] = useState(false);
  const [cm, setCm] = useState('');
  const [rm, setRm] = useState('');
  useEffect(() => { const t = setTimeout(() => { setKc(text.trim().toLowerCase()); setHal(0); }, 200); return () => clearTimeout(t); }, [text]);
  const deferred = useDeferredValue(kc);
  const dasar = useMemo(() => {
    const mulai = sejak(periode);
    return records.filter(r => r.tgl >= mulai && (!plant || r.plant === plant) && (!jenisProduk || produk(r) === jenisProduk)
      && [r.item, r.boxid, r.artikel, r.plant, r.defect, r.oleh, r.pic].join(' ').toLowerCase().includes(deferred));
  }, [records, periode, plant, jenisProduk, deferred]);
  const perArea = useMemo(() => dasar.filter(r => !area || areaRak(r.rak) === area), [dasar, area]);
  const list = useMemo(() => {
    const k = kolom(urut.k);
    return [...lolos(perArea, saring) as LocalRec[]].sort((a, b) => urut.arah * banding(k, nilaiBaris(a)[k.i], nilaiBaris(b)[k.i]) || b.id - a.id);
  }, [perArea, saring, urut]);
  const dipilih = useMemo(() => list.filter(r => pilih.has(r.uid)), [list, pilih]);
  const jumlahPilih = ringkasan(dipilih);
  const jumlah = useMemo(() => dasar.reduce((n, r) => { const a = areaRak(r.rak); if (a) n[a] = (n[a] || 0) + 1; return n; }, {} as Record<string, number>), [dasar]);
  const semuaArea = useMemo(() => [...new Set(records.map(r => areaRak(r.rak)))].filter(Boolean).sort(), [records]);
  const semuaPlant = useMemo(() => [...new Set(records.map(r => r.plant))].sort(), [records]);
  const halaman = Math.max(1, Math.ceil(list.length / ukuran));
  const p = Math.min(hal, halaman - 1);
  const tampil = list.slice(p * ukuran, (p + 1) * ukuran);
  const pindah = (ke: number) => { setHal(ke); document.getElementById('list')?.scrollIntoView({ block: 'start' }); };
  const csvText = useMemo(() => (csv ? toCsv(list) : ''), [csv, list]);
  const disaring = !!area || !!kc || !!periode || !!plant || !!jenisProduk || !!Object.keys(saring).length;
  const jumlahSaring = +!!periode + +!!plant + +!!jenisProduk + Object.keys(saring).length;
  const kartu = hp && bentuk === 'kartu';
  const [buka, setBuka] = useState(''); // uid baris yang rinciannya dibuka
  const terpilih = records.find(r => r.uid === buka);
  const unduh = async (rows: LocalRec[]) => {
    try { await unduhExcel(rows, `temuan-reject-${jenisProduk || 'semua'}-${new Date().toLocaleDateString('sv')}.xlsx`.toLowerCase()); setXm(`${fmt(rows.length)} baris diunduh ke Excel.`); }
    catch { setXm('Gagal membuat file Excel.'); }
  };
  const salin = async () => {
    try { await navigator.clipboard.writeText(keTsv(dipilih, tampak)); setXm(`${fmt(dipilih.length)} baris disalin. Tempel di Excel atau Google Sheet.`); }
    catch { setXm('Tidak bisa menyalin di browser ini.'); }
  };

  return (
    <section id="p1" className={records.length ? undefined : 'kosong'}>
      <p id="sum">{fmt(list.length)} temuan{user.peran === 'SPV' ? ' di ' + user.plant : ''}</p>
      <input id="q" type="search" placeholder="Cari item, defect, PIC" aria-label="Cari temuan" value={text} onChange={e => setText(e.target.value)} />
      {hp && !!records.length && <>
        <button type="button" className="tombolsaring" aria-expanded={panel} aria-controls="panelsaring" aria-label={`Filter${jumlahSaring ? `, ${jumlahSaring} aktif` : ''}`} onClick={() => setPanel(!panel)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4" /></svg>{!!jumlahSaring && <i>{jumlahSaring}</i>}
        </button>
        <div className="bentuk">
          <button type="button" title={kartu ? 'Tampilkan tabel' : 'Tampilkan kartu'} onClick={() => gantiBentuk(kartu ? 'tabel' : 'kartu')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={kartu ? 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14' : 'M4 5h16v5H4zM4 14h16v5H4z'} /></svg><span>{kartu ? 'Tabel' : 'Kartu'}</span>
          </button>
        </div>
        {!!semuaArea.length && <div className="statuschip" role="group" aria-label="Area rak">
          {['', ...semuaArea].map(n => <button type="button" key={n} aria-pressed={area === n} onClick={() => { setArea(n); setHal(0); }}>{n ? `Area ${n}` : 'Semua'} <span>{fmt(n ? jumlah[n] || 0 : dasar.length)}</span></button>)}
        </div>}
      </>}
      <div className="saring" id="panelsaring" hidden={hp && !panel}>
        <select aria-label="Area" value={area} onChange={e => { setArea(e.target.value); setHal(0); }}>
          {['', ...semuaArea].map(n => <option key={n} value={n}>{n ? `Area ${n}` : 'Semua area'} ({fmt(n ? jumlah[n] || 0 : dasar.length)})</option>)}
        </select>
        <select aria-label="Periode" value={periode} onChange={e => { setPeriode(+e.target.value); setHal(0); }}>{PERIODE.map((n, i) => <option key={n} value={i}>{n}</option>)}</select>
        <select aria-label="Produk" value={jenisProduk} onChange={e => { setProduk(e.target.value); setHal(0); }}><option value="">Pipa dan Fitting</option><option>Pipa</option><option>Fitting</option></select>
        {(semuaPlant.length > 1 || kelola(user) || user.peran === 'Manager') && <select aria-label="Saring plant" value={plant} onChange={e => { setPlant(e.target.value); setHal(0); }}><option value="">Semua plant</option>{semuaPlant.map(n => <option key={n}>{n}</option>)}</select>}
        <button type="button" className="excel" disabled={!list.length} onClick={() => unduh(list)}>Unduh Excel</button>
        {hp && !!jumlahSaring && <button type="button" onClick={() => { setPeriode(0); setPlant(''); setProduk(''); setSaring({}); setHal(0); }}>Hapus filter</button>}
      </div>
      {xm && <p role="status" className="note">{xm}</p>}
      <div id="list">
        {kartu ? <Kartu rows={tampil} onBuka={setBuka} /> : <Tabel rows={tampil} semua={list} dasar={perArea} awal={p * ukuran} urut={urut} onUrut={u => { setUrut(u); setHal(0); }} saring={saring} onSaring={v => { setSaring(v); setHal(0); }}
          pilih={pilih} onPilih={setPilih} onBuka={setBuka} tampak={tampak} onTampak={gantiTampak} />}
        {list.length > 25 && (
          <div className="hal" role="navigation" aria-label="Halaman">
            <button disabled={!p} onClick={() => pindah(p - 1)}>Sebelumnya</button>
            <span role="status">{fmt(p * ukuran + 1)}–{fmt(p * ukuran + tampil.length)} dari {fmt(list.length)}</span>
            <button disabled={p >= halaman - 1} onClick={() => pindah(p + 1)}>Berikutnya</button>
            <select aria-label="Baris per halaman" value={ukuran} onChange={e => { setUkuran(+e.target.value); setHal(0); }}>{[25, 50, 100, 200, 500].map(n => <option key={n} value={n}>{n} per halaman</option>)}</select>
          </div>
        )}
        {!list.length && (
          <div className="empty">
            <b>{disaring ? 'Tidak ada yang cocok' : 'Belum ada temuan'}</b>
            <span>{disaring ? 'Ubah kata cari atau hapus filter.' : 'Temuan yang disimpan akan muncul di sini.'}</span>
            {!disaring && user.peran === 'PIC' && <><br /><button onClick={onInput}>Input temuan</button></>}
          </div>
        )}
      </div>
      {!kartu && !!dipilih.length && (
        <div className="terpilih" role="region" aria-label="Baris terpilih">
          <p role="status"><b>{fmt(dipilih.length)} dipilih</b><span>Qty {fmt(jumlahPilih.qty)}</span><span>{fmt(jumlahPilih.kg)} kg</span><span>Rp {fmt(jumlahPilih.rp)}</span></p>
          <div>
            <button type="button" onClick={salin}>Salin</button>
            <button type="button" onClick={() => unduh(dipilih)}>Excel</button>
            <button type="button" onClick={() => setPilih(new Set())}>Batal</button>
          </div>
        </div>
      )}
      {terpilih && <Rincian key={terpilih.uid} r={terpilih} user={user} onChanged={onChanged} tutup={() => setBuka('')} />}
      <details id="ekspor" onToggle={e => setCsv(e.currentTarget.open)}>
        <summary>Ekspor CSV</summary>
        <textarea id="csv" rows={6} readOnly aria-label="Data CSV" value={csvText} />
        <button type="button" onClick={() => {
          const url = URL.createObjectURL(new Blob(['\ufeff' + csvText], { type: 'text/csv' }));
          Object.assign(document.createElement('a'), { href: url, download: 'temuan-reject.csv' }).click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}>Unduh CSV</button>
        <button className="go" onClick={async () => {
          try { await navigator.clipboard.writeText(csvText); setCm('CSV disalin.'); }
          catch { (document.getElementById('csv') as HTMLTextAreaElement).select(); setCm('Tekan lama pada teks, lalu pilih Salin.'); }
        }}>Salin CSV</button>
        <p role="status">{cm}</p>
      </details>
      {!ONLINE_MODE && (
        <details>
          <summary>Data contoh (dummy)</summary>
          <p>Temuan karangan untuk mencoba tampilan. Bisa dihapus tanpa menyentuh data asli.</p>
          {!records.some(isDummy) && <select aria-label="Jumlah data contoh" value={contoh} onChange={e => setContoh(+e.target.value)}>{[150, 1000, 5000].map(n => <option key={n} value={n}>{fmt(n)} temuan</option>)}</select>}
          {records.some(isDummy)
            ? <button className="go" onClick={async () => { await hapusDummy(); onChanged(); }}>Hapus data contoh</button>
            : <button className="go" onClick={async () => { await isiDummy(contoh); onChanged(); }}>Isi data contoh</button>}
        </details>
      )}
      {!ONLINE_MODE || kelola(user) ? (
        <details>
          <summary>Cadangkan dan pulihkan data</summary>
          <p>Cadangan berisi master, temuan, dan foto di HP ini. Simpan sebelum pindah ke alamat web baru.</p>
          <button type="button" onClick={async () => {
            try {
              const url = URL.createObjectURL(new Blob([await backup()], { type: 'application/json' }));
              Object.assign(document.createElement('a'), { href: url, download: 'cadangan-reject.json' }).click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
              setRm('Cadangan diunduh.');
            } catch (x) { setRm('Gagal: ' + (x as Error).message); }
          }}>Unduh cadangan</button>
          <p>Pulihkan dari file cadangan:</p>
          {ONLINE_MODE && <p>Bisa pilih beberapa file sekaligus. Isinya langsung diunggah ke server.</p>}
          <input type="file" multiple accept="application/json,.json" aria-label="File cadangan" onChange={async e => {
            const input = e.target, files = [...(input.files || [])];
            if (!files.length) return;
            let n = 0;
            const gagal: string[] = [];
            setRm('Memulihkan…');
            for (const file of files) {
              try { n += await restore(await file.text()); }
              catch (x) { gagal.push(`${file.name}: ${(x as Error).message}`); }
            }
            let pesan = `${n} temuan dipulihkan.`;
            if (ONLINE_MODE && gagal.length < files.length) {
              try { pesan += ` ${await importLocal()} diunggah ke server.`; }
              catch (x) { pesan += ` Belum terunggah: ${(x as Error).message}. Tekan "Unggah data lama di HP ini" untuk mencoba lagi.`; }
            }
            setRm(gagal.length ? `${pesan} Gagal: ${gagal.join('; ')}` : pesan);
            input.value = '';
            onChanged();
          }} />
          <p role="status">{rm}</p>
        </details>
      ) : null}
    </section>
  );
}

/** Foto baru dimuat saat kartunya mendekati layar (hemat memori dan kuota). */
export function usePhoto(r: LocalRec) {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!r.hasFoto || !ref.current) return;
    let made = '', gone = false;
    const io = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      let blob = await getPhoto(r.uid);
      if (!blob && ONLINE_MODE) {
        blob = await api(`/records/${r.uid}/photo`).then(x => x.blob()).catch(() => undefined);
        if (blob) await (await db).put('photos', blob, r.uid);
      }
      if (blob && !gone) setUrl((made = URL.createObjectURL(blob)));
    }, { root: ref.current.closest('dialog'), rootMargin: '200px' }); // rootMargin hanya berlaku pada wadah gulirnya sendiri
    io.observe(ref.current);
    return () => { gone = true; io.disconnect(); if (made) URL.revokeObjectURL(made); };
  }, [r.uid, r.hasFoto]);
  return [ref, url] as const;
}

/** Rincian satu baris: semua kolom sheet, foto, dan tindakan sesuai peran. */
/** Nama kolom di rincian: istilah sheet diganti bahasa sehari-hari; kosong = sudah tampil di atas. */
const LABEL: Record<string, string> = { Timestamp: 'Dicatat', Week: 'Minggu', Uom: 'Satuan', 'category defect': 'Handling', 'Jenis defect': 'Jenis defect', 'Asal reject': 'Asal reject', 'Box Id': 'Box ID', Article: 'Nomor article', ID_Temuan: 'ID temuan', 'Nomor Tumpak': 'Nomor tumpak', 'Gambar Pipa Reject': '', 'Nama Item': '', Area: '' };

function Rincian({ r, user, onChanged, tutup }: { r: LocalRec; user: User; onChanged: () => void; tutup: () => void }) {
  const [ref, foto] = usePhoto(r);
  return (
    <dialog className="edit detail" ref={d => { if (d && !d.open) d.showModal(); }} onClose={e => { if (e.target === e.currentTarget) tutup(); }}>
      <div className="hd"><h3>{r.item}</h3><button type="button" onClick={tutup}>Tutup</button></div>
      {r.status === 'Ditolak' && <p className="why">Ditolak sebelumnya{r.alasan ? `: ${r.alasan}` : ''}. Tidak dihitung di dashboard.</p>}
      {(user.peran === 'SPV' || kelola(user) || (user.peran === 'PIC' && r.oleh === user.nama && Date.now() - r.id < 864e5)) && <Aksi r={r} user={user} onChanged={onChanged} />}
      <div className="ringkas"><div><small>Qty</small><b>{fmt(+r.qty)} {uomRec(r)}</b></div><div><small>Tanggal</small><b>{new Date(r.tgl + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</b></div><div><small>{areaRak(r.rak) ? 'Area' : 'Asal'}</small><b>{areaRak(r.rak) || r.asal}</b></div></div>
      <div ref={ref}>{foto ? <img src={foto} alt="Bukti temuan" /> : <p>{r.hasFoto ? 'Foto belum termuat.' : 'Tidak ada foto.'}</p>}</div>
      <dl>{nilaiBaris(r).map((v, i) => { const k = KOLOM[i], nama = LABEL[k.id] ?? k.judul; return v && v !== '0' && nama ? <div key={k.id}><dt>{nama}</dt><dd>{tampil(k, v)}</dd></div> : null; })}</dl>
      {(r.log || []).map((x, i) => <p key={i}>{x}</p>)}
    </dialog>
  );
}
