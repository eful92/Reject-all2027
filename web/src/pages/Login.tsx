import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, belumTerkirim, login } from '../sync';

type Orang = { bagian?: string[]; nama: string; plant: string; peran: string; siap: boolean; pin: boolean; digit?: number };
type Daftar = { plant: string[]; user: Orang[] };
const ingat = (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const simpan = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* tidak diingat */ } };
const terakhir = (): string[] => { try { const v = JSON.parse(ingat('login.nama') || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; } };
const inisial = (n: string) => n.trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();

const kodeMulai = () => /^#mulai=([\w-]{20,})$/.exec(location.hash)?.[1] || '';

/** Masuk: pilih plant, pilih nama, lalu PIN. Plant dan nama terakhir diingat di HP ini. */
export default function Login({ onDone }: { onDone: () => void }) {
  const data = useQuery({ queryKey: ['pengguna'], queryFn: async () => (await (await api('/pengguna')).json()) as Daftar, networkMode: 'always', staleTime: 0, retry: 1, refetchOnReconnect: 'always' });
  const [plant, setPlant] = useState(() => ingat('login.plant'));
  const [orang, setOrang] = useState<Orang | null>(null);
  const [sandi, setSandi] = useState<'' | 'masuk' | 'lupa'>('');
  const [cari, setCari] = useState('');
  const [mulai, setMulai] = useState(kodeMulai);
  useEffect(() => { const f = () => setMulai(kodeMulai()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const sisa = useQuery({ queryKey: ['sisa'], queryFn: belumTerkirim, networkMode: 'always', staleTime: 0 }).data;
  const d = data.data;
  const pilihPlant = (p: string) => { setPlant(p); setCari(''); simpan('login.plant', p); };
  const selesai = (nama: string) => { simpan('login.nama', JSON.stringify([nama, ...terakhir().filter(x => x !== nama)].slice(0, 5))); onDone(); };

  if (mulai) return <Mulai kode={mulai} onSelesai={() => { history.replaceState(null, '', location.pathname + location.search); setMulai(''); }} onDone={onDone} />;
  if (sandi) return <Sandi lupa={sandi === 'lupa'} onLupa={() => setSandi(sandi === 'lupa' ? 'masuk' : 'lupa')} onKembali={() => setSandi('')} onDone={onDone} />;
  if (orang) return <Pin key={orang.nama} orang={orang} onKembali={() => setOrang(null)} onDone={() => selesai(orang.nama)} />;

  const adaPlant = !!d && d.plant.includes(plant);
  const diPlant = d ? d.user.filter(u => u.plant === plant) : [];
  const baru = terakhir();
  const urut = [...diPlant].sort((a, b) => (baru.includes(b.nama) ? 1 : 0) - (baru.includes(a.nama) ? 1 : 0) || a.nama.localeCompare(b.nama, 'id'));
  const kata = cari.trim().toLowerCase();
  const grup = (['PIC', 'SPV', 'SPV QA'] as const).map(p => [p, urut.filter(u => u.peran === p && u.nama.toLowerCase().includes(kata))] as const).filter(x => x[1].length);
  return (
    <div className="masuk">
      <div className="merek"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" /><div><b>Temuan Reject</b><small>{adaPlant ? plant : 'Pilih plant Anda'}</small></div>{adaPlant && <button type="button" onClick={() => setPlant('')}>Ganti plant</button>}</div>
      {!!sisa?.length && <p className="sisa" role="status">Belum terkirim di HP ini: {sisa.map(x => `${x.nama} (${x.n})`).join(', ')}. Masuk dengan nama itu supaya datanya terkirim.</p>}
      {!d && (data.isError
        ? <div className="gagalmuat" role="alert"><p>{data.error.message}</p><button type="button" className="go" disabled={data.isFetching} onClick={() => data.refetch()}>{data.isFetching ? 'Mencoba…' : 'Coba lagi'}</button></div>
        : <p className="muat" role="status">Memuat daftar nama…</p>)}
      {d && !adaPlant && <>
        <h2>Anda di plant mana?</h2>
        <div className="pilihan1">
          {d.plant.filter(p => d.user.some(u => u.plant === p)).map(p => <button type="button" key={p} onClick={() => pilihPlant(p)}><b>{p.replace(/^Plant /, '')}</b><small>{d.user.filter(u => u.plant === p).length} orang</small></button>)}
        </div>
        {!d.user.length && <p className="muat">Belum ada PIC atau SPV. Masuk sebagai Admin untuk menambahkan.</p>}
      </>}
      {adaPlant && <>
        <h2>Siapa Anda?</h2>
        {diPlant.length > 8 && <input type="search" aria-label="Cari nama" placeholder={`Cari dari ${diPlant.length} nama`} value={cari} onChange={e => setCari(e.target.value)} />}
        {grup.map(([p, isi]) => (
          <div key={p}>{grup.length > 1 && <h3>{p}</h3>}
            <div className="orang">
              {isi.map(u => (
                <button type="button" key={u.nama} disabled={!u.siap} onClick={() => setOrang(u)}>
                  <i aria-hidden="true">{inisial(u.nama)}</i><span><b>{u.nama}</b>{(!!u.bagian?.length || !u.siap || baru.includes(u.nama)) && <small>{[u.bagian?.join(' dan '), !u.siap ? 'PIN belum dibuat, hubungi Admin' : baru.includes(u.nama) && 'terakhir di HP ini'].filter(Boolean).join(', ')}</small>}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        {!grup.length && <p className="muat">{kata ? 'Nama tidak ditemukan.' : 'Belum ada nama di plant ini.'}</p>}
      </>}
      <button type="button" className="tautan" onClick={() => setSandi('masuk')}>Masuk sebagai Admin, Manager, atau Teknisi</button>
    </div>
  );
}

function Pin({ orang, onKembali, onDone }: { orang: Orang; onKembali: () => void; onDone: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const digit = orang.digit || 6; // PIN lama masih 6 angka sampai diganti
  const jalan = useRef(false);
  const angka = useRef(''); // ketukan cepat tidak boleh menunggu render
  const isi = (v: string) => { angka.current = v; setPin(v); };
  const kirim = async (v: string) => {
    if (jalan.current) return;
    jalan.current = true; setBusy(true); setErr('');
    try { await login(orang.nama, v); onDone(); }
    catch (x) { setErr((x as Error).message.replace('Nama atau kata sandi salah', orang.pin ? 'PIN salah. Coba lagi.' : 'Kata sandi salah. Coba lagi.')); isi(''); }
    finally { jalan.current = false; setBusy(false); }
  };
  const tekan = (k: string) => {
    if (jalan.current) return;
    setErr('');
    const v = k === '←' ? angka.current.slice(0, -1) : (angka.current + k).slice(0, digit);
    isi(v);
    if (v.length === digit && k !== '←') kirim(v);
  };
  // papan ketik komputer juga bisa dipakai
  useEffect(() => {
    if (!orang.pin) return;
    const f = (e: KeyboardEvent) => { if (/^\d$/.test(e.key)) tekan(e.key); else if (e.key === 'Backspace') tekan('←'); };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  });
  return (
    <div className="masuk pin">
      <button type="button" className="kembali" onClick={onKembali}>‹ Ganti nama</button>
      <div className="siapa"><i aria-hidden="true">{inisial(orang.nama)}</i><b>{orang.nama}</b><small>{orang.peran}, {orang.plant}{orang.bagian?.length ? `, ${orang.bagian.join(' dan ')}` : ''}</small></div>
      {orang.pin ? <>
        <p className="tanya">Masukkan PIN {digit} angka</p>
        <div className={'titik' + (err ? ' salah' : '')} role="status" aria-label={`${pin.length} dari ${digit} angka terisi`}>{Array.from({ length: digit }, (_, i) => <span key={i} className={i < pin.length ? 'isi' : ''} />)}</div>
        <p className="err" role="alert">{busy ? '' : err}</p>
        <div className="tombolpin">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '←'].map((k, i) => (k ? <button type="button" key={k} disabled={busy} aria-label={k === '←' ? 'Hapus satu angka' : k} onClick={e => { e.currentTarget.blur(); tekan(k); }}>{k === '←' ? '⌫' : k}</button> : <span key={i} />))}
        </div>
      </> : (
        <form onSubmit={e => { e.preventDefault(); kirim(String(new FormData(e.currentTarget).get('password'))); }}>
          <label>Kata sandi<input name="password" type="password" autoComplete="current-password" autoFocus required /></label>
          {err && <p className="err" role="alert">{err}</p>}
          <button className="go" disabled={busy}>{busy ? 'Memeriksa…' : 'Masuk'}</button>
        </form>
      )}
      <p className="muat">{busy ? 'Memeriksa…' : `${orang.pin ? 'Cukup sekali di HP ini. ' : ''}Lupa ${orang.pin ? 'PIN' : 'sandi'}? Minta Admin membuatkan yang baru.`}</p>
    </div>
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
      <button type="button" className="kembali" onClick={onKembali}>‹ Pilih nama</button>
      <h2>{lupa ? 'Lupa password' : 'Masuk dengan sandi'}</h2>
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
