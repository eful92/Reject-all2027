import { useState } from 'react';
import { TEKNISI, users, type Master, type User } from '../domain';
import { unduhTemplate } from '../excel';

const PIN = ['PIC', 'SPV', 'SPV QA'];
type Props = { master: Master; tanpaSandi: string[]; setPassword: (nama: string, password: string) => Promise<unknown>; buatPin: (lama?: boolean) => Promise<{ nama: string; plant: string; peran: string; pin: string }[]>; onSelesai: () => void; pinLama: string[] };

/** PIN untuk PIC, SPV, dan SPV QA; kata sandi untuk peran lain. */
export default function SandiUser({ master, tanpaSandi, setPassword, buatPin, onSelesai, pinLama }: Props) {
  const [nama, setNama] = useState('');
  const [isi, setIsi] = useState('');
  const [pesan, setPesan] = useState({ teks: '', salah: false });
  const [baru, setBaru] = useState<Awaited<ReturnType<Props['buatPin']>>>([]);
  const [sibuk, setSibuk] = useState(false);
  const [yakin, setYakin] = useState(false);
  const semua: User[] = [...users(master).filter(u => u.nama !== TEKNISI.nama), TEKNISI];
  const u = semua.find(x => x.nama === nama);
  const pin = !!u && PIN.includes(u.peran);
  const perlu = semua.filter(x => tanpaSandi.includes(x.nama) && PIN.includes(x.peran)).length;
  const jalan = async (f: () => Promise<string>) => {
    setSibuk(true);
    try { setPesan({ teks: await f(), salah: false }); onSelesai(); } catch (e) { setPesan({ teks: (e as Error).message, salah: true }); } finally { setSibuk(false); }
  };
  return (
    <div className="card sandi">
      <div className="ch"><b>PIN dan kata sandi</b><small>PIC, SPV, dan SPV QA masuk dengan memilih nama lalu PIN 3 angka. Admin, Manager, dan Teknisi memakai kata sandi minimal 8 karakter.</small></div>
      {tanpaSandi.length > 0 && <p className="err">Belum bisa masuk (belum ada sandi): {tanpaSandi.join(', ')}</p>}
      {perlu > 0 && <button type="button" className="go" disabled={sibuk} onClick={() => jalan(async () => { const r = await buatPin(); setBaru(r); return `${r.length} PIN dibuat. Catat atau unduh sekarang: PIN tidak bisa dilihat lagi.`; })}>Buat PIN untuk {perlu} orang yang belum punya</button>}
      {pinLama.length > 0 && <button type="button" className={yakin ? 'go' : 'add'} disabled={sibuk} onClick={() => { if (!yakin) return setYakin(true); setYakin(false); jalan(async () => { const r = await buatPin(true); setBaru(r); return `${r.length} PIN 3 angka dibuat. Catat atau unduh sekarang: PIN tidak bisa dilihat lagi.`; }); }}>{yakin ? `Ya, ganti ${pinLama.length} PIN (yang lama tidak berlaku lagi)` : `Ganti ${pinLama.length} PIN lama jadi 3 angka`}</button>}
      {baru.length > 0 && <div className="pinbaru">
        <table><thead><tr><th>Nama</th><th>Plant</th><th>PIN</th></tr></thead><tbody>{baru.map(x => <tr key={x.nama}><td>{x.nama}</td><td>{x.plant.replace(/^Plant /, '')}</td><td><b>{x.pin}</b></td></tr>)}</tbody></table>
        <div className="duatombol"><button type="button" onClick={() => unduhTemplate(['Nama', 'Peran', 'Plant', 'PIN'], baru.map(x => [x.nama, x.peran, x.plant, x.pin]), 'pin-user.xlsx')}>Unduh Excel</button><button type="button" onClick={() => setBaru([])}>Sudah dicatat</button></div>
      </div>}
      <select aria-label="User" value={nama} onChange={e => { setNama(e.target.value); setIsi(''); setPesan({ teks: '', salah: false }); }}><option value="">Ganti PIN atau sandi untuk…</option>{semua.map(x => <option key={x.nama} value={x.nama}>{x.nama} ({x.peran}){tanpaSandi.includes(x.nama) ? ' (belum ada sandi)' : ''}</option>)}</select>
      {u && <>
        <input type={pin ? 'text' : 'password'} aria-label={pin ? 'PIN baru' : 'Kata sandi baru'} placeholder={pin ? 'PIN baru, 3 angka' : 'Kata sandi baru, minimal 8 karakter'} inputMode={pin ? 'numeric' : undefined} maxLength={pin ? 3 : undefined} autoComplete="new-password" value={isi} onChange={e => setIsi(pin ? e.target.value.replace(/\D/g, '') : e.target.value)} />
        <button type="button" className="add" disabled={sibuk || isi.length < (pin ? 3 : 8)} onClick={() => jalan(async () => { await setPassword(nama, isi); setIsi(''); return `${pin ? 'PIN' : 'Kata sandi'} disimpan untuk ${nama}.`; })}>{pin ? 'Simpan PIN' : 'Simpan sandi'}</button>
      </>}
      {pesan.teks && <p role="status" id="pesansandi" className={pesan.salah ? 'err' : ''}>{pesan.teks}</p>}
    </div>
  );
}
