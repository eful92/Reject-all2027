import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { allRecords, db, getKv, getMaster, putKv } from './db';
import { dalamBagian, kelola, TEKNISI, users, type Role, type User } from './domain';
import { api, buatSemuaPin, belumTerkirim, importLocal, logout, ONLINE_MODE, sync, type Session } from './sync';
import Input from './pages/Input';
import Login from './pages/Login';
import { useUpdate } from './update';
import { useHp } from './layar';

const Data = lazy(() => import('./pages/Data'));
const QA = lazy(() => import('./pages/QA'));
const Setting = lazy(() => import('./pages/Setting'));
const Dashboard = lazy(() => import('./pages/Dashboard'));

const BOLEH: Record<Role, number[]> = { PIC: [0, 1], SPV: [1, 2, 3], 'SPV QA': [1, 3], Admin: [1, 2, 3], Manager: [3, 1], Teknisi: [2, 1, 3] };
const TABS = [
  ['Input', 'Input temuan', 'M12 5v14M5 12h14'],
  ['Data', 'Data temuan', 'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5'],
  ['Setting', 'Setting', 'M4 7h10m4 0h2M4 17h2m4 0h10M14 4v6M6 14v6'],
  ['Dashboard', 'Dashboard', 'M4 20V11M12 20V4M20 20v-7'],
];
const ORANG = 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c1-3.6 4-5.5 7.5-5.5s6.5 1.9 7.5 5.5';

export default function App() {
  const qc = useQueryClient();
  const master = useQuery({ queryKey: ['master'], queryFn: getMaster }).data;
  const records = useQuery({ queryKey: ['records'], queryFn: allRecords }).data;
  const session = useQuery({ queryKey: ['session'], queryFn: async () => (await getKv<Session>('session')) || null }).data;
  const localName = useQuery({ queryKey: ['user'], queryFn: async () => (await getKv<string>('user')) || '' }).data;
  const status = useQuery({
    queryKey: ['sync', session?.nama], enabled: ONLINE_MODE && !!session, networkMode: 'always', staleTime: 0,
    refetchInterval: () => (qc.getQueryData<unknown[]>(['antrean'])?.length ? 30000 : 60000), // lebih sering selama ada yang belum terkirim refetchOnReconnect: 'always', refetchOnWindowFocus: true,
    queryFn: async () => {
      try { await sync(); } finally { await qc.invalidateQueries({ predicate: q => q.queryKey[0] !== 'sync' }); }
      return true;
    },
  });
  // dibaca terpisah dari sinkron: jumlahnya tetap tampil saat server tidak bisa dihubungi
  const antrean = useQuery({ queryKey: ['antrean'], enabled: ONLINE_MODE, queryFn: async () => (await (await db).getAll('outbox')).map(o => ({ by: o.by, error: o.error || '' })) }).data?.filter(o => o.by === session?.nama);
  const notice = useQuery({ queryKey: ['notice'], queryFn: async () => (await getKv<string>('notice')) || '' }).data;
  const [tab, setTab] = useState<number | null>(null);
  const [toast, setToast] = useState('');
  const [gantiSandi, setGantiSandi] = useState(false);
  const update = useUpdate();
  const hp = useHp();
  const [akun, setAkun] = useState(false); // lembar akun di HP
  const dibuka = useRef(new Set<string>()); // halaman yang pernah dibuka, per user
  const posisi = useRef<Record<number, number>>({});
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); }, [toast]);

  if (!master || !records || session === undefined || localName === undefined) return null;
  if (ONLINE_MODE && !session) return <Login onDone={() => { setTab(null); qc.invalidateQueries(); }} />;

  const list = [...users(master).filter(u => u.nama !== TEKNISI.nama), TEKNISI];
  // peran, plant, dan bagian mengikuti master terbaru, bukan yang tersimpan saat login
  const user: User = session ? list.find(u => u.nama === session.nama) ?? session : list.find(u => u.nama === localName) ?? list[0];
  const boleh = BOLEH[user.peran] || [1];
  const aktif = tab !== null && boleh.includes(tab) ? tab : boleh[0];
  dibuka.current.add(`${user.nama}:${aktif}`);
  const pernah = (i: number) => dibuka.current.has(`${user.nama}:${i}`);
  const go = (i: number) => {
    posisi.current[aktif] = scrollY;
    setTab(i);
    requestAnimationFrame(() => scrollTo(0, i === aktif ? 0 : posisi.current[i] || 0));
  };
  const terlihat = records.filter(r => r.status !== 'Dihapus' && (user.peran === 'PIC' ? r.oleh === user.nama : user.peran === 'SPV' ? r.plant === user.plant && dalamBagian(user, r) : user.peran === 'SPV QA' ? r.plant === user.plant && r.asal === 'Produksi' : true));
  const changed = () => { qc.invalidateQueries({ predicate: q => q.queryKey[0] !== 'sync' }); if (ONLINE_MODE) status.refetch(); };
  const pending = antrean?.length ?? 0;
  const ditolak = antrean?.find(o => o.error)?.error;
  // HP: Input menjadi tombol utama di tengah dock
  const urutan = hp && boleh.includes(0) ? [1, 0] : [0, 1, 2, 3].filter(i => boleh.includes(i));
  const konteks = user.peran === 'PIC' || user.peran === 'SPV' ? `${user.peran}, ${user.plant}${user.bagian?.length ? ', ' + user.bagian.join(' dan ') : ''}` : user.peran === 'SPV QA' ? `${user.peran}, ${user.plant}, asal Produksi` : `${user.peran}, semua plant`;
  const kontrolAkun = session ? (
    <>
      <button type="button" id="sandi" aria-pressed={gantiSandi} onClick={() => { setGantiSandi(!gantiSandi); setAkun(false); if (hp) scrollTo(0, 0); }}>{session.pin ? 'Ganti PIN' : 'Ganti kata sandi'}</button>
      <button id="akun" onClick={async () => {
        // HP dipakai bergantian: coba kirim dulu, dan jangan sampai PIC keluar tanpa tahu masih ada yang tertinggal
        if (pending) await sync().catch(() => {});
        const sisa = (await belumTerkirim()).find(x => x.nama === user.nama)?.n;
        if (sisa && !confirm(`${sisa} data belum terkirim. Data tetap aman di HP ini, tetapi baru terkirim setelah ${user.nama} masuk lagi di HP ini. Tetap keluar?`)) return;
        await logout(); setTab(null); setGantiSandi(false); setAkun(false); qc.invalidateQueries(); }}>Keluar</button>
    </>
  ) : (
    <select id="akun" aria-label="Masuk sebagai" value={user.nama} onChange={async e => { await putKv('user', e.target.value); setTab(null); setAkun(false); qc.invalidateQueries({ queryKey: ['user'] }); }}>
      {[...new Set(list.map(u => u.plant))].map(p => (
        <optgroup key={p} label={p}>{list.filter(u => u.plant === p).map(u => <option key={u.nama} value={u.nama}>{u.nama} ({u.peran}{u.bagian?.length ? ', ' + u.bagian.join(' + ') : ''})</option>)}</optgroup>
      ))}
    </select>
  );

  return (
    <>
      <header>
        <div className="ttl">
          <h1>{TABS[aktif][1]}</h1>
          <small id="ctx">{konteks}</small>
        </div>
      </header>
      <main>
        {session && (pending > 0 || status.isError) && (
          <p className="sync" role="status">
            {ditolak ? `Server menolak: ${ditolak}` : pending ? `${pending} perubahan tersimpan di HP, menunggu dikirim. Terkirim otomatis saat tersambung.` : 'Belum tersambung ke server. Data tetap bisa dipakai.'}
            {' '}<button type="button" disabled={status.isFetching} onClick={() => status.refetch()}>{status.isFetching ? 'Mengirim…' : 'Coba sekarang'}</button>
          </p>
        )}
        {notice && <button className="sync" onClick={async () => { await putKv('notice', ''); qc.invalidateQueries({ queryKey: ['notice'] }); }}>{notice} (tutup)</button>}
        {session && kelola(session) && records.some(r => !r.remote && !r.uid.startsWith('dummy-')) && !pending && (
          <button className="go" onClick={async () => {
            try { setToast(`${await importLocal()} data lama diunggah.`); changed(); } catch (e) { setToast(`Unggah gagal: ${(e as Error).message}`); }
          }}>Unggah data lama di HP ini</button>
        )}
        {session && gantiSandi && <GantiSandi pin={!!session.pin} onDone={() => { setGantiSandi(false); setToast(session.pin ? 'PIN diganti.' : 'Kata sandi diganti.'); }} />}
        {/* Input tetap terpasang supaya isian tidak hilang saat pindah tab */}
        {boleh.includes(0) && <Input key={user.nama} hidden={aktif !== 0} master={master} user={user} onSaved={msg => { setToast(ONLINE_MODE && !navigator.onLine ? 'Temuan tersimpan di HP. Terkirim otomatis saat ada sinyal.' : msg); changed(); }} />}
        {[1, 2, 3].filter(pernah).map(i => (
          <div key={`${user.nama}:${i}`} className="halaman" hidden={aktif !== i}>
            <Suspense fallback={<p className="empty">Memuat…</p>}>
              {i === 1 && user.peran === 'SPV QA' && <QA records={terlihat} />}
              {i === 1 && user.peran !== 'SPV QA' && <Data records={terlihat} user={user} onChanged={changed} onInput={() => go(0)} />}
              {i === 2 && <Setting master={master} user={user} onSaved={changed}
                setPassword={session && kelola(user) ? (nama, password) => api('/password', { method: 'POST', body: JSON.stringify({ nama, password }) }) : undefined}
                buatPin={session && kelola(user) ? buatSemuaPin : undefined}
                akunAda={session && kelola(user) ? async () => (await api('/akun')).json() : undefined} />}
              {i === 3 && <Dashboard key={user.nama} records={records} user={user} plant={user.peran === 'SPV' ? user.plant : user.peran === 'SPV QA' ? '@qa' : user.peran === 'Manager' ? '@manager' : ''} aktif={aktif === 3} />}
            </Suspense>
          </div>
        ))}
      </main>
      <nav aria-label="Menu utama">
        {!hp && <div className="mereknav"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" /><b>Temuan Reject</b></div>}
        {urutan.map(i => (
          <button key={TABS[i][0]} type="button" aria-current={aktif === i ? 'page' : undefined} className={(aktif === i ? 'on' : '') + (hp && i === 0 ? ' utama' : '')} onClick={() => go(i)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={TABS[i][2]} /></svg><span>{TABS[i][0]}</span>
          </button>
        ))}
        {!hp && <div className="who"><div className="siapanav"><i aria-hidden="true">{user.nama.trim().charAt(0).toUpperCase()}</i><div><b>{user.nama}</b><small>{user.peran}</small></div></div>{kontrolAkun}</div>}
        {hp && (
          <button type="button" aria-haspopup="dialog" onClick={() => setAkun(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ORANG} /></svg><span>Akun</span>
          </button>
        )}
      </nav>
      {hp && akun && (
        <dialog className="akun" aria-label="Akun" ref={d => { if (d && !d.open) d.showModal(); }} onClose={() => setAkun(false)} onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
          <div className="lembarakun">
            <div className="profil"><i aria-hidden="true">{user.nama.trim().charAt(0).toUpperCase()}</i><div><b>{user.nama}</b><small>{konteks}</small></div></div>
            {session && <p>{ditolak ? `Server menolak: ${ditolak}` : pending ? `${pending} perubahan menunggu dikirim.` : status.isError ? 'Belum tersambung ke server.' : 'Semua data sudah terkirim.'}</p>}
            {!session && <span className="lb">Masuk sebagai</span>}
            {kontrolAkun}
            <button type="button" className="tutup" onClick={() => setAkun(false)}>Tutup</button>
          </div>
        </dialog>
      )}
      {update && <button type="button" className="update" onClick={update}>Versi baru tersedia. <b>Perbarui</b></button>}
      {toast && <div id="toast" role="status">{toast}</div>}
    </>
  );
}

function GantiSandi({ pin, onDone }: { pin: boolean; onDone: () => void }) {
  const [err, setErr] = useState('');
  const nama = pin ? 'PIN' : 'Kata sandi';
  const isian = pin ? { inputMode: 'numeric' as const, maxLength: 6 } : {};
  return (
    <form className="card" onSubmit={async e => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      try { await api('/password/saya', { method: 'POST', body: JSON.stringify({ lama: f.get('lama'), baru: f.get('baru') }) }); onDone(); }
      catch (x) { setErr((x as Error).message); }
    }}>
      <div className="ch"><b>Ganti {pin ? 'PIN' : 'kata sandi'}</b><small>{pin ? 'Cukup 3 angka.' : 'Minimal 8 karakter.'} Perangkat lain akan diminta masuk lagi.</small></div>
      <label>{nama} lama<input name="lama" type="password" autoComplete="current-password" required {...isian} /></label>
      <label>{nama} baru<input name="baru" type="password" autoComplete="new-password" minLength={pin ? 3 : 8} required {...isian} {...(pin && { pattern: '\\d{3}', maxLength: 3, title: '3 angka' })} /></label>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="go">Simpan {pin ? 'PIN' : 'sandi'} baru</button>
    </form>
  );
}
