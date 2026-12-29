import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, belumTerkirim, login } from '../sync';

type Orang = { bagian?: string[]; nama: string; plant: string; peran: string; siap: boolean; pin: boolean; digit?: number };
type Daftar = { plant: string[]; user: Orang[] };
const ingat = (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const simpan = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* tidak diingat */ } };
const terakhir = (): string[] => { try { const v = JSON.parse(ingat('login.nama') || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; } };

const kodeMulai = () => /^#mulai=([\w-]{20,})$/.exec(location.hash)?.[1] || '';

/** Tumpukan ujung pipa, satu batang bertanda reject. Hiasan panel kiri di layar lebar. */
function Tumpukan() {
  const R = 46, pipa: [number, number, number][] = [];
  const BARIS = [9, 8, 8, 6, 5, 3, 1]; // isi tiap baris dari bawah: tumpukan bersandar ke kanan
  BARIS.forEach((n, b) => { for (let i = 0; i < n; i++) pipa.push([720 - R - i * R * 2 + (b % 2 ? R : 0), 900 - R - b * R * 1.74, (i * 7 + b * 5) % 4]); });
  const [x, y] = pipa[9 + 8 + 4];
  return (
    <svg viewBox="0 0 720 900" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      {pipa.map(([cx, cy, v]) => <g key={`${cx}-${cy}`}><circle cx={cx} cy={cy} r={R - 1.5} fill={['#2b4642', '#2f4c47', '#274039', '#34524d'][v]} /><circle cx={cx} cy={cy} r={R - 11} fill="#101f1d" /><path d={`M${cx - 26} ${cy - 24}a35 35 0 0 1 30-11`} fill="none" stroke="#ffffff" strokeOpacity=".13" strokeWidth="2.5" strokeLinecap="round" /></g>)}
      <circle cx={x} cy={y} r={R - 6.2} fill="none" stroke="#c89b5a" strokeWidth="9.5" />
      <path d={`M${x - 14} ${y - 14}l28 28m0-28l-28 28`} stroke="#c89b5a" strokeWidth="7" strokeLinecap="round" />
    </svg>
  );
}
function Gerbang({ children }: { children: ReactNode }) {
  return (
    <div className="gerbang">
      <div className="hiasan"><Tumpukan /><p><b>Temuan Reject</b>Pipa dan fitting, semua plant.</p></div>
      {children}
    </div>
  );
}
const Merek = () => <div className="merek"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" /><b>Temuan Reject</b></div>;

/** Masuk: plant, nama, PIN dalam satu form. Plant dan nama terakhir diingat di perangkat ini. */
export default function Login({ onDone }: { onDone: () => void }) {
  const data = useQuery({ queryKey: ['pengguna'], queryFn: async () => (await (await api('/pengguna')).json()) as Daftar, networkMode: 'always', staleTime: 0, retry: 1, refetchOnReconnect: 'always' });
  const [plant, setPlant] = useState(() => ingat('login.plant'));
  const [nama, setNama] = useState(() => terakhir()[0] || '');
  const [sandi, setSandi] = useState<'' | 'masuk' | 'lupa'>('');
  const [mulai, setMulai] = useState(kodeMulai);
  useEffect(() => { const f = () => setMulai(kodeMulai()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const sisa = useQuery({ queryKey: ['sisa'], queryFn: belumTerkirim, networkMode: 'always', staleTime: 0 }).data;
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [lihat, setLihat] = useState(false);
  const pin = useRef<HTMLInputElement>(null);
  const d = data.data;

  if (mulai) return <Gerbang><Mulai kode={mulai} onSelesai={() => { history.replaceState(null, '', location.pathname + location.search); setMulai(''); }} onDone={onDone} /></Gerbang>;
  if (sandi) return <Gerbang><Sandi lupa={sandi === 'lupa'} onLupa={() => setSandi(sandi === 'lupa' ? 'masuk' : 'lupa')} onKembali={() => setSandi('')} onDone={onDone} /></Gerbang>;

  const semuaPlant = d ? d.plant.filter(p => d.user.some(u => u.plant === p)) : [];
  const plantKini = semuaPlant.includes(plant) ? plant : semuaPlant.length === 1 ? semuaPlant[0] : '';
  const diPlant = d ? d.user.filter(u => u.plant === plantKini).sort((a, b) => a.nama.localeCompare(b.nama, 'id')) : [];
  const orang = diPlant.find(u => u.nama === nama);
  const digit = orang?.digit || 6; // PIN lama masih 6 angka sampai diganti
  const kirim = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const isi = String(new FormData(e.currentTarget).get('pin') || '');
    if (!plantKini) return setErr('Pilih plant dulu.');
    if (!orang) return setErr('Pilih nama Anda dulu.');
    if (!isi) { setErr('PIN belum diisi.'); return pin.current?.focus(); }
    setBusy(true); setErr('');
    try {
      await login(orang.nama, isi);
      simpan('login.plant', plantKini);
      simpan('login.nama', JSON.stringify([orang.nama, ...terakhir().filter(x => x !== orang.nama)].slice(0, 5)));
      onDone();
    } catch (x) {
      setErr((x as Error).message.replace('Nama atau kata sandi salah', 'PIN salah. Coba lagi.'));
      if (pin.current) { pin.current.value = ''; pin.current.focus(); }
    } finally { setBusy(false); }
  };
  return (
    <Gerbang>
      <form className="masuk login" onSubmit={kirim} noValidate>
        <Merek />
        <h2>Masuk</h2>
        {!!sisa?.length && <p className="sisa" role="status">Belum terkirim di perangkat ini: {sisa.map(x => `${x.nama} (${x.n})`).join(', ')}. Masuk dengan nama itu supaya datanya terkirim.</p>}
        {!d && (data.isError
          ? <div className="gagalmuat" role="alert"><p>{data.error.message}</p><button type="button" className="go" disabled={data.isFetching} onClick={() => data.refetch()}>{data.isFetching ? 'Mencoba…' : 'Coba lagi'}</button></div>
          : <p className="muat" role="status">Memuat daftar nama…</p>)}
        {d && !d.user.length && <p className="muat">Belum ada PIC atau SPV. Masuk sebagai Admin untuk menambahkan.</p>}
        {d && !!d.user.length && <>
          <label htmlFor="lplant">Plant</label>
          <select id="lplant" value={plantKini} onChange={e => { setPlant(e.target.value); setNama(''); setErr(''); }}>
            {!plantKini && <option value="">Pilih plant</option>}{semuaPlant.map(p => <option key={p} value={p}>{p.replace(/^Plant /, '')}</option>)}
          </select>
          <label htmlFor="lnama">Nama</label>
          <select id="lnama" value={orang?.nama || ''} disabled={!plantKini} onChange={e => { setNama(e.target.value); setErr(''); if (pin.current) { pin.current.value = ''; pin.current.focus(); } }}>
            {!orang && <option value="">{plantKini ? 'Pilih nama' : 'Pilih plant dulu'}</option>}
            {(['PIC', 'SPV', 'SPV QA'] as const).map(p => { const isi = diPlant.filter(u => u.peran === p); return !!isi.length && <optgroup key={p} label={p}>{isi.map(u => <option key={u.nama} value={u.nama} disabled={!u.siap}>{u.nama}{u.siap ? '' : ' (PIN belum dibuat)'}</option>)}</optgroup>; })}
          </select>
          <label htmlFor="lpin">PIN</label>
          <div className="isipin">
            <input ref={pin} id="lpin" name="pin" type={lihat ? 'text' : 'password'} inputMode={orang && !orang.pin ? undefined : 'numeric'} maxLength={orang?.pin ? digit : undefined} autoComplete="off" autoFocus={!!orang} placeholder={orang?.pin ? `${digit} angka` : ''} onChange={() => err && setErr('')} />
            <button type="button" aria-pressed={lihat} onClick={() => setLihat(!lihat)}>{lihat ? 'Sembunyikan' : 'Lihat'}</button>
          </div>
          <p className="err" role="alert">{err}</p>
          <button className="go" disabled={busy}>{busy ? 'Memeriksa…' : 'Masuk'}</button>
          <p className="muat">PIN cukup sekali di perangkat ini. Lupa PIN? Minta Admin membuatkan yang baru.</p>
        </>}
        <button type="button" className="tautan" onClick={() => setSandi('masuk')}>Masuk sebagai Admin, Manager, atau Teknisi</button>
      </form>
    </Gerbang>
  );
}

/** Tautan sekali pakai (#mulai=kode): pemilik membuat kata sandi Admin sendiri. */
function Mulai({ kode, onSelesai, onDone }: { kode: string; onSelesai: () => void; onDone: () => void }) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [lihat, setLihat] = useState(false);
  const kirim = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), baru = String(f.get('baru'));
    if (baru !== String(f.get('ulang'))) return setErr('Kedua isian belum sama.');
    setBusy(true); setErr('');
    try {
      const { nama } = await (await api('/mulai', { method: 'POST', body: JSON.stringify({ kode, baru }) })).json();
      await login(nama, baru); onSelesai(); onDone();
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const tipe = lihat ? 'text' : 'password';
  return (
    <form className="masuk login" onSubmit={kirim}>
      <h2>Buat kata sandi Admin</h2>
      <p className="hint">Hanya sekali. Minimal 8 karakter. Catat baik-baik dan jangan dibagikan.</p>
      <input type="hidden" name="username" autoComplete="username" value="Admin" readOnly />
      <label htmlFor="baru">Kata sandi baru</label><input id="baru" name="baru" type={tipe} minLength={8} autoComplete="new-password" autoCapitalize="none" required />
      <label htmlFor="ulang">Ketik sekali lagi</label><input id="ulang" name="ulang" type={tipe} minLength={8} autoComplete="new-password" autoCapitalize="none" required />
      <label className="lihat"><input type="checkbox" checked={lihat} onChange={e => setLihat(e.target.checked)} /> Tampilkan sandi</label>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="go" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan dan masuk'}</button>
      <button type="button" className="tautan" onClick={onSelesai}>Ke halaman masuk</button>
    </form>
  );
}

/** Masuk dengan mengetik nama dan sandi: Admin, Manager, Teknisi. */
function Sandi({ lupa, onLupa, onKembali, onDone }: { lupa: boolean; onLupa: () => void; onKembali: () => void; onDone: () => void }) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [lihat, setLihat] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setErr('');
    const nama = String(f.get('nama')).trim(), password = String(f.get('password'));
    try {
      if (lupa) await api('/lupa', { method: 'POST', body: JSON.stringify({ nama, kode: f.get('kode'), baru: password }) });
      await login(nama, password); onDone();
    } catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <form className="masuk login" onSubmit={submit}>
      <button type="button" className="kembali" onClick={onKembali}>‹ Kembali</button>
      <h2>{lupa ? 'Lupa password' : 'Admin, Manager, atau Teknisi'}</h2>
      <label htmlFor="nama">Nama</label><input id="nama" name="nama" autoComplete="username" autoCapitalize="words" required />
      {lupa && <>
        <label htmlFor="kode">Kode pemulihan</label><input id="kode" name="kode" type="password" autoComplete="off" required />
        <p className="hint">PIC, SPV, dan user lain: minta Admin membuatkan sandi atau PIN baru. Kode ini hanya dipegang pengelola aplikasi.</p>
      </>}
      <label htmlFor="password">{lupa ? 'Kata sandi baru' : 'Kata sandi'}</label><input id="password" name="password" type={lihat ? 'text' : 'password'} autoCapitalize="none" autoComplete={lupa ? 'new-password' : 'current-password'} minLength={lupa ? 8 : undefined} required />
      <label className="lihat"><input type="checkbox" checked={lihat} onChange={e => setLihat(e.target.checked)} /> Tampilkan sandi</label>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="go" disabled={busy}>{busy ? 'Memeriksa…' : lupa ? 'Simpan & masuk' : 'Masuk'}</button>
      <button type="button" className="tautan" onClick={onLupa}>{lupa ? 'Kembali ke login' : 'Lupa password?'}</button>
    </form>
  );
}
