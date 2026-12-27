// Sambungan Google Sheet: tiga langkah, status tiap langkah terlihat. Khusus akun Teknisi.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, ONLINE_MODE } from '../sync';
import { ringkasJumlah } from './MasterExcel';

type Info = {
  url: string; kunci: string; sumber: '' | 'aplikasi' | 'env'; menunggu: number;
  sheet: { nama: string; url: string; versi: number } | null;
  master: { waktu: number; jumlah: Record<string, number>; salah: string[]; lebih: number } | null;
};
const VERSI = 2; // sama dengan VERSI di apps-script/Code.gs

export default function Teknis({ onMaster }: { onMaster: () => void }) {
  const info = useQuery({ queryKey: ['teknis'], enabled: ONLINE_MODE, staleTime: 0, retry: 1, queryFn: async () => (await (await api('/teknis')).json()) as Info });
  const [url, setUrl] = useState<string>();
  const [pesan, setPesan] = useState({ teks: '', salah: false });
  const [sibuk, setSibuk] = useState(false);

  if (!ONLINE_MODE) return (
    <div className="card teknis">
      <div className="ch"><b>Sambungan Google Sheet</b><small>Aktif setelah aplikasi dijalankan online (Vercel dan Supabase). Di mode lokal, data hanya tersimpan di perangkat ini.</small></div>
      <a className="add" href={`${import.meta.env.BASE_URL}siapkan.html`}>Buka panduan pemasangan</a>
    </div>
  );

  const jalan = async (kerja: () => Promise<string>) => {
    setSibuk(true); setPesan({ teks: 'Memproses…', salah: false });
    try { setPesan({ teks: await kerja(), salah: false }); }
    catch (e) { setPesan({ teks: (e as Error).message, salah: true }); }
    finally { setSibuk(false); info.refetch(); }
  };
  const kirimApi = async (path: string, init: RequestInit = { method: 'POST' }) => (await api(path, init)).json();
  const salin = () => jalan(async () => {
    const res = await fetch(`${import.meta.env.BASE_URL}Code.gs`);
    if (!res.ok) throw new Error('Script gagal dimuat. Coba lagi.');
    await navigator.clipboard.writeText((await res.text()).replace('GANTI-DENGAN-KUNCI-ACAK', info.data!.kunci));
    return 'Script tersalin, kuncinya sudah terisi. Tempel di Apps Script lalu Deploy.';
  });
  const siapkan = async () => {
    const { dibuat, ada } = await kirimApi('/teknis/siapkan') as { dibuat: string[]; ada: string[] };
    return [dibuat.length && `Tab dibuat: ${dibuat.join(', ')}.`, ada.length && `Sudah berisi, tidak diubah: ${ada.join(', ')}.`].filter(Boolean).join(' ');
  };
  const simpan = () => jalan(async () => {
    const out = await kirimApi('/teknis', { method: 'PUT', body: JSON.stringify({ url: (url ?? info.data?.url ?? '').trim() }) });
    return `Tersambung ke "${out.sheet}". ${await siapkan().catch(e => (e as Error).message)}`;
  });
  const kirim = () => jalan(async () => {
    let total = 0;
    for (;;) {
      const out = await kirimApi('/teknis/kirim');
      total += out.terkirim;
      if (!out.sisa || !out.terkirim) return `${total} data dikirim ke Sheet${out.sisa ? `, ${out.sisa} masih menunggu` : ''}.`;
      setPesan({ teks: `${total} terkirim, sisa ${out.sisa}…`, salah: false });
    }
  });
  const ambil = () => jalan(async () => {
    const h = await kirimApi('/teknis/master');
    onMaster();
    return h.dipakai.length ? `${h.berubah ? 'Master diperbarui' : 'Master sudah sama'}: ${ringkasJumlah(h.jumlah)}.` : 'Tab master di Sheet masih kosong. Master tidak diubah.';
  });

  const d = info.data;
  const lama = !!d?.sheet && d.sheet.versi < VERSI;
  const tersambung = !!d?.sumber;
  return (
    <div className="card teknis">
      <div className="ch">
        <b>Sambungan Google Sheet</b>
        <small>{!d ? (info.isError ? `Gagal memuat: ${info.error.message}` : 'Memuat…') : tersambung ? `Tersambung${d.sheet ? ` ke "${d.sheet.nama}"` : ''}. ${d.menunggu ? `${d.menunggu} data menunggu dikirim.` : 'Semua data sudah terkirim.'}` : 'Belum tersambung. Ikuti tiga langkah ini.'}</small>
      </div>
      {lama && <p className="err" role="alert">Script di Sheet versi lama. Salin script lagi, tempel, lalu Deploy → Manage deployments → Edit → New version. Link-nya tetap sama.</p>}
      <details open={!tersambung || lama}>
        <summary>{tersambung ? 'Pasang ulang atau perbarui script' : 'Langkah pemasangan'}</summary>
        <ol className="langkahsheet">
          <li><b>Salin script.</b> Kuncinya terisi otomatis.<button type="button" className="add" disabled={!d || sibuk} onClick={salin}>Salin script</button></li>
          <li><b>Pasang di Google Sheet.</b> Ekstensi → Apps Script → hapus isi lama → tempel → Save. Lalu Deploy → New deployment → Web app, Execute as <b>Me</b>, akses <b>Anyone</b>, izinkan.</li>
          <li><b>Tempel link Web app.</b> Tab master dibuat otomatis, terisi dari aplikasi.
            <input type="url" inputMode="url" aria-label="Link Web app" placeholder="https://script.google.com/macros/s/…/exec" value={url ?? d?.url ?? ''} onChange={e => setUrl(e.target.value)} />
            <button type="button" className="go" disabled={!d || sibuk || !(url ?? d.url)} onClick={simpan}>Tes dan simpan</button></li>
        </ol>
      </details>
      {tersambung && d && <>
        <p>Master diambil otomatis tiap 5 menit saat aplikasi dipakai{d.master ? `, terakhir ${new Date(d.master.waktu).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}: ${ringkasJumlah(d.master.jumlah) || 'tab masih kosong'}` : ''}. Inputan tertulis otomatis ke tab Data.</p>
        {!!d.master?.salah.length && <div className="laporan"><p>{d.master.salah.length + d.master.lebih} baris di Sheet dilewati</p>{d.master.salah.slice(0, 5).map(x => <small key={x}>{x}</small>)}</div>}
        <div className="duatombol">
          <button type="button" disabled={sibuk} onClick={ambil}>Ambil master sekarang</button>
          <button type="button" disabled={sibuk || !d.menunggu} onClick={kirim}>Kirim data sekarang</button>
          <button type="button" disabled={sibuk} onClick={() => jalan(siapkan)}>Buat tab yang belum ada</button>
          {d.sheet?.url && <a href={d.sheet.url} target="_blank" rel="noreferrer">Buka Google Sheet</a>}
        </div>
      </>}
      {pesan.teks && <p role="status" className={pesan.salah ? 'err' : 'laporan'}>{pesan.teks}</p>}
    </div>
  );
}
