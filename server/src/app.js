import http from 'node:http';
import { createHash, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { promisify } from 'node:util';
import pg from 'pg';
import { createClient } from 'redis';
import { pgStore } from './store.js';
import { kirimSheet } from './sheet.js';
import { daftarJenis, gabungMaster, keTab, terapkanPlant } from './master.js';

const scrypt = promisify(scryptCb);
const PAGE = 500;
/** Satu akun tetap untuk perbaikan, pemeliharaan, dan pengaturan teknis. Sandinya diatur Admin. */
const TEKNISI = 'Teknisi';
const kelola = u => u.peran === 'Admin' || u.peran === TEKNISI;
const SCRIPT_URL = /^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/;
/** Jeda pengambilan master dari Sheet. */
const JEDA_MASTER = 5 * 60_000;
const TTL = 60 * 60 * 24 * 30;
const TTL_PIN = TTL * 120; // sekitar 10 tahun: di HP yang sama PIN cukup sekali, sampai Keluar atau PIN diganti Admin
/** Peran yang masuk dengan memilih nama lalu PIN. Peran dengan akses lebih luas memakai kata sandi. */
const PERAN_PIN = ['PIC', 'SPV', 'SPV QA'];
const PIN = /^\d{3}$/; // sengaja pendek supaya mudah diingat; penebak ditahan oleh batasi()
const FIELDS = ['tgl', 'asal', 'plant', 'pic', 'jenis', 'scan', 'boxid', 'artikel', 'item', 'defect', 'kategori', 'qty', 'harga', 'total', 'tonase', 'rak', 'tumpak', 'warna', 'asalplant', 'nosj', 'tglkirim', 'tglsampai', 'uom'];
const STATUS = ['Menunggu SPV', 'Menunggu Admin', 'Tervalidasi', 'Ditolak', 'Dihapus'];

class Fail extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const need = (ok, status, msg) => { if (!ok) throw new Fail(status, msg); };
const text = (v, max = 300) => String(v ?? '').slice(0, max);

async function hash(password, salt = randomBytes(16)) {
  return salt.toString('hex') + ':' + (await scrypt(password, salt, 32)).toString('hex');
}
async function verify(password, stored) {
  const [salt, key] = stored.split(':');
  return timingSafeEqual(Buffer.from(key, 'hex'), await scrypt(password, Buffer.from(salt, 'hex'), 32));
}
async function body(req, max) {
  const chunks = [];
  let n = 0;
  for await (const c of req) { n += c.length; need(n <= max, 413, 'Data terlalu besar'); chunks.push(c); }
  return Buffer.concat(chunks);
}
const json = async (req, max = 200_000) => {
  try { return JSON.parse((await body(req, max)).toString() || '{}') ?? {}; }
  catch (e) { throw e instanceof Fail ? e : new Fail(400, 'JSON tidak valid'); }
};
const imageType = b =>
  b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg'
    : b.toString('hex', 0, 4) === '89504e47' ? 'image/png'
    : b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp'
      : b.toString('ascii', 4, 12) === 'ftypavif' ? 'image/avif' : null;

/** Supabase hanya menerima koneksi TLS. Isi DATABASE_CA (sertifikat dari dashboard Supabase) agar sertifikatnya juga diperiksa. */
export function pgConfig(databaseUrl, ca = process.env.DATABASE_CA) {
  const url = new URL(databaseUrl);
  if (!/\.supabase\.(co|com)$/.test(url.hostname)) return { connectionString: databaseUrl };
  url.searchParams.delete('sslmode'); // parameter di URL akan menimpa setelan ssl di bawah
  return { connectionString: url.href, ssl: ca ? { ca } : { rejectUnauthorized: false } };
}

/* Kelompok temuan untuk membatasi SPV (sama dengan kelompokDari di web/src/domain.ts). */
const PROJECT = ['Pipa Project', 'HDPE', 'Pipa PPR', 'SAFE', 'JACKING', 'Kelox'];
export function kelompok(jenis, item, sendiri = {}) {
  if (Object.hasOwn(sendiri, jenis)) return sendiri[jenis];
  if (jenis === 'Pipa Standart' || jenis === 'Pipa Retail') return 'Pipa Standart';
  if (jenis === 'Fitting' || jenis === 'Fitting PPR' || jenis === 'PPSU' || (jenis === 'Kelox' && !/PIP[AE]/i.test(item))) return 'Fitting';
  return PROJECT.includes(jenis) ? 'Pipa Project' : jenis;
}
/** Jenis yang kelompoknya diatur Admin, berbeda dari bawaan: { nama: kelompok }. */
export const jenisSendiri = master => Object.fromEntries(daftarJenis(master).filter(([n, k]) => k && n !== 'Kelox' && kelompok(n, '') !== k).map(([n, k]) => [n, k]));
const teksSql = v => `'${v.replace(/'/g, "''")}'`;
export const kelompokSql = (j, i, sendiri = {}) => `CASE ${Object.entries(sendiri).map(([n, k]) => `WHEN ${j} = ${teksSql(n)} THEN ${teksSql(k)} `).join('')}WHEN ${j} IN ('Pipa Standart','Pipa Retail') THEN 'Pipa Standart'
  WHEN ${j} IN ('Fitting','Fitting PPR','PPSU') OR (${j} = 'Kelox' AND ${i} !~* 'PIP[AE]') THEN 'Fitting'
  WHEN ${j} IN (${PROJECT.map(x => `'${x}'`).join(',')}) THEN 'Pipa Project' ELSE ${j} END`;

/** Foto di Google Drive lewat web app Apps Script (apps-script/Code.gs). */
export function driveClient(url, kunci) {
  if (!url && !kunci) return null;
  need(url && kunci, 500, 'DRIVE_SCRIPT_URL dan DRIVE_SECRET harus diisi berdua');
  return async (body, ms = 15000) => {
    let out;
    try { out = await (await fetch(url, { method: 'POST', body: JSON.stringify({ kunci, ...body }), signal: AbortSignal.timeout(ms) })).json(); }
    catch { out = { error: 'tidak menjawab. Periksa link Apps Script dan akses "Anyone" pada deployment.' }; }
    // 424: foto tetap di antrian HP untuk dicoba lagi, tanpa menahan kiriman data lain
    need(!out.error, 424, 'Google Drive: ' + out.error);
    return out;
  };
}

/** migrate: true = jalankan schema.sql tiap start; 'sekali' = hanya bila database kosong atau schema.sql berubah (serverless). */
export async function createApp({ databaseUrl, redisUrl, adminUser = 'Admin', adminPassword, allowOrigin, migrate = true, poolSize = 10, driveUrl, driveKey, polaScript = SCRIPT_URL, schema }) {
  const driveEnv = driveClient(driveUrl, driveKey);
  // query_timeout (sisi klien) dipakai karena pooler Supabase tidak meneruskan statement_timeout
  const pool = new pg.Pool({ ...pgConfig(databaseUrl), max: poolSize, query_timeout: 10000, idleTimeoutMillis: 5000, connectionTimeoutMillis: 8000 });
  pool.on('error', e => console.error('pg', e.message));
  let redis;
  if (redisUrl) {
    redis = createClient({ url: redisUrl });
    redis.on('error', e => console.error('redis', e.message));
    await redis.connect();
  } else redis = pgStore(pool);
  schema ??= await readFile(new URL('../schema.sql', import.meta.url), 'utf8');
  const versi = createHash('sha256').update(schema).digest('hex');
  const terpasang = async () => (await pool.query("SELECT to_regclass('public.config') AS t")).rows[0].t
    && (await pool.query("SELECT v FROM config WHERE k='skema'")).rows[0]?.v === versi;
  if (migrate === true || !(await terpasang())) {
    // satu transaksi + kunci: dua instance yang start bersamaan tidak saling tabrak
    await pool.query(`BEGIN; SELECT pg_advisory_xact_lock(727274); ${schema}; INSERT INTO config VALUES ('skema', '"${versi}"') ON CONFLICT (k) DO UPDATE SET v=excluded.v; COMMIT;`);
  }
  if (adminPassword) {
    need(adminPassword.length >= 8, 500, 'ADMIN_PASSWORD minimal 8 karakter');
    if (!(await pool.query('SELECT 1 FROM passwords WHERE nama=$1', [adminUser])).rowCount)
      await pool.query('INSERT INTO passwords VALUES ($1,$2) ON CONFLICT DO NOTHING', [adminUser, await hash(adminPassword)]);
  }

  const config = async k => (await pool.query('SELECT v FROM config WHERE k=$1', [k])).rows[0]?.v;
  const simpanConfig = (k, v) => pool.query('INSERT INTO config VALUES ($1,$2) ON CONFLICT (k) DO UPDATE SET v=$2', [k, JSON.stringify(v)]);
  /** Kunci bersama server dan Code.gs, dibuat sekali oleh server. */
  async function kunciScript() {
    await pool.query("INSERT INTO config VALUES ('kunci',$1) ON CONFLICT DO NOTHING", [JSON.stringify(randomBytes(24).toString('hex'))]);
    return config('kunci');
  }
  /** Link yang disimpan Teknisi lebih diutamakan daripada env. */
  async function script() {
    const url = await config('url');
    return url ? driveClient(url, await kunciScript()) : driveEnv;
  }
  /** Kirim setelah menulis. Gagal tidak membatalkan simpan: baris tetap menunggu dan ikut kiriman berikutnya. */
  async function susul(ms) {
    try { const s = await script(); if (s) await kirimSheet(pool, s, ms); }
    catch (e) { console.error('sheet', e.message); }
  }
  async function master() {
    const cached = await redis.get('master');
    if (cached) return JSON.parse(cached);
    const row = (await pool.query('SELECT version, data FROM master WHERE id=1')).rows[0] || { version: 0, data: null };
    await redis.set('master', JSON.stringify(row), { EX: 30 });
    return row;
  }
  /** Bagian master yang dibaca di setiap permintaan. Daftar item bisa ribuan baris, jadi tidak ikut diambil. */
  async function ringkas() {
    const cached = await redis.get('master:ringkas');
    if (cached) return JSON.parse(cached);
    const row = (await pool.query(`SELECT version, data->>'users' AS users, data->>'jenisItem' AS "jenisItem", ARRAY(SELECT jsonb_object_keys(data->'plant')) AS plant FROM master WHERE id=1`)).rows[0] || { version: 0, plant: [] };
    await redis.set('master:ringkas', JSON.stringify(row), { EX: 30 });
    return row;
  }
  /** Item dan jenis defect dari Sheet masuk ke master. Versi hanya naik bila isinya berubah. */
  async function ambilMaster(s, ms) {
    const { tab } = await s({ aksi: 'master' }, ms);
    need(tab, 424, 'Script di Google Sheet versi lama. Salin script terbaru, tempel, lalu Deploy → Manage deployments → Edit → New version.');
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const row = (await c.query('SELECT data FROM master WHERE id=1 FOR UPDATE')).rows[0];
      need(row, 400, 'Setting belum pernah disimpan. Admin perlu menekan Simpan perubahan di Setting dulu.');
      const lama = (await c.query("SELECT v FROM config WHERE k='itemSheet'")).rows[0]?.v;
      const h = gabungMaster(row.data, tab, lama || []);
      const sheet = h.dipakai; // aplikasi menandai tab yang diatur di Sheet
      const berubah = h.berubah || JSON.stringify(row.data.sheet) !== JSON.stringify(sheet);
      if (berubah) await c.query('UPDATE master SET version=version+1, data=$1 WHERE id=1', [{ ...h.master, sheet }]);
      await c.query("INSERT INTO config VALUES ('itemSheet',$1) ON CONFLICT (k) DO UPDATE SET v=$1", [JSON.stringify(h.nama)]);
      await c.query('COMMIT');
      if (berubah) await redis.del(['master', 'master:ringkas']);
      await simpanConfig('masterInfo', { waktu: Date.now(), jumlah: h.jumlah, salah: h.salah.slice(0, 20), lebih: Math.max(0, h.salah.length - 20) });
      return { jumlah: h.jumlah, dipakai: h.dipakai, salah: h.salah.slice(0, 20), berubah: h.berubah };
    } catch (e) { await c.query('ROLLBACK'); throw e; }
    finally { c.release(); }
  }
  /** Dipicu sinkron rutin aplikasi: tiap 5 menit satu permintaan mengambil master dan menyusulkan inputan. Gagal = pakai yang ada. */
  async function segarkan() {
    try {
      const s = await script();
      if (!s) return;
      const giliran = await pool.query(`INSERT INTO config VALUES ('masterCek', to_jsonb($1::bigint)) ON CONFLICT (k) DO UPDATE SET v=excluded.v
        WHERE (config.v #>> '{}')::bigint <= $1::bigint - ${JEDA_MASTER} RETURNING k`, [Date.now()]);
      if (!giliran.rowCount) return;
      await ambilMaster(s, 8000);
      await susul(5000);
    } catch (e) { console.error('master sheet', e.message); }
  }
  /** Peran selalu diambil dari master terbaru, jadi user yang dihapus langsung kehilangan akses. */
  async function findUser(nama) {
    if (nama === adminUser) return { nama, peran: 'Admin', plant: 'Plant Cibitung' };
    if (nama === TEKNISI) return { nama, peran: TEKNISI, plant: 'Plant Cibitung' };
    const line = String((await ringkas()).users || '').split('\n').map(l => l.split('|').map(x => x.trim())).find(u => u[0] === nama);
    return line && ['PIC', 'SPV', 'SPV QA', 'Admin', 'Manager'].includes(line[1])
      ? { nama, peran: line[1], plant: line[2], bagian: ['PIC', 'SPV'].includes(line[1]) ? (line[3] || '').split(',').map(x => x.trim()).filter(Boolean) : [] } : null;
  }
  async function auth(req) {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    const nama = token && (await redis.get('session:' + token));
    const user = nama && (await findUser(nama));
    need(user, 401, 'Silakan masuk lagi');
    return { ...user, token, sendiri: user.bagian?.length ? jenisSendiri(await ringkas()) : {} };
  }
  /** Hitung percobaan sebelum sandi diperiksa, jadi kiriman serentak pun tidak bisa melewati batas. */
  async function batasi(k) {
    const n = +(await redis.incr(k));
    if (n <= 10) await redis.expire(k, 900);
    need(n <= 10, 429, 'Terlalu banyak percobaan. Coba lagi 15 menit.');
  }
  /** Cabut semua sesi satu user, kecuali sesi yang sedang dipakai. */
  async function cabut(nama, kecuali) {
    const lama = (await redis.sMembers('sessions:' + nama)).filter(t => t !== kecuali);
    if (lama.length) await redis.multi().del(lama.map(t => 'session:' + t)).sRem('sessions:' + nama, lama).exec();
  }
  async function simpanSandi(u, password) {
    const isi = String(password || '');
    const pin = PERAN_PIN.includes(u.peran) && PIN.test(isi);
    need(pin || isi.length >= 8, 400, PERAN_PIN.includes(u.peran) ? 'PIN harus 3 angka' : 'Kata sandi minimal 8 karakter');
    await pool.query('INSERT INTO passwords (nama, hash, pin) VALUES ($1,$2,$3) ON CONFLICT (nama) DO UPDATE SET hash=$2, pin=$3', [u.nama, (await hash(isi)) + (pin ? ':3' : ''), pin]); // ":3" = jumlah angka; PIN lama 6 angka tidak punya tanda
  }
  /** Semua user di master, terurai. */
  const daftarUser = async () => String((await ringkas()).users || '').split('\n').map(l => l.split('|').map(x => x.trim())).filter(u => u[0]).map(([nama, peran, plant, bagian = '']) => ({ nama, peran, plant, bagian: ['PIC', 'SPV'].includes(peran) ? bagian.split(',').map(x => x.trim()).filter(Boolean) : [] }));
  const scope = u => (u.peran === 'PIC' ? ['oleh', u.nama] : u.peran === 'SPV' || u.peran === 'SPV QA' ? ['plant', u.plant] : null); // SPV QA: plant-nya, asal Produksi saja
  const soalQA = u => u.peran === 'SPV QA';
  // asal ada di dalam data (JSON), oleh dan plant adalah kolom tabel
  const bagianSpv = u => (u.peran === 'SPV' && u.bagian?.length ? u.bagian : null);
  const visible = (u, r) => (!scope(u) || r[scope(u)[0]] === scope(u)[1]) && (!soalQA(u) || r.data.asal === 'Produksi')
    && (!bagianSpv(u) || bagianSpv(u).includes(kelompok(r.data.jenis, r.data.item, u.sendiri)));

  /** PIC boleh memperbaiki temuannya sendiri selama 24 jam sejak diterima server. */
  const milikBaru = (u, r) => u.peran === 'PIC' && r.oleh === u.nama && Date.now() - new Date(r.created_at) < 864e5;
  /** Semua penulisan lewat sini: baris counter terkunci sampai commit, jadi urutan rev tidak bisa terlewat. */
  async function write(fn) {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const rev = (await c.query('UPDATE counter SET rev = rev + 1 WHERE id=1 RETURNING rev')).rows[0].rev;
      const out = await fn(c, rev);
      await c.query('COMMIT');
      return out;
    } catch (e) { await c.query('ROLLBACK'); throw e; }
    finally { c.release(); }
  }
  async function insert(rec, { plant, oleh, status, log, alasan }) {
    need(/^[\w.:\- ]{8,200}$/.test(rec.uid || ''), 400, 'uid tidak valid');
    need(Number.isInteger(+rec.qty) && +rec.qty > 0, 400, 'Qty harus bilangan bulat');
    const data = Object.fromEntries(FIELDS.map(k => [k, text(rec[k])]));
    Object.assign(data, { id: +rec.id || Date.now(), plant, log, alasan });
    for (const k of ['tgl', 'asal', 'plant', 'pic', 'jenis', 'item', 'defect', 'kategori']) need(data[k], 400, `Isian ${k} kosong`);
    await write((c, rev) => c.query('INSERT INTO records (uid, plant, oleh, status, rev, data) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (uid) DO NOTHING', [rec.uid, plant, oleh, status, rev, data]));
  }

  const routes = [
    ['GET', /^\/health$/, async (req, _, url) => {
      await pool.query('SELECT 1');
      await redis.ping();
      const drive = await script();
      // ?cek=drive ikut menguji sambungan ke Apps Script
      if (drive && url.searchParams.get('cek') === 'drive') await drive({ aksi: 'cek' });
      return { ok: true, foto: drive ? 'google-drive' : 'database' };
    }],
    ['POST', /^\/login$/, async req => {
      const { nama, password } = await json(req, 2000);
      const key = `fail:${text(nama, 100)}`;
      await batasi(key);
      const row = (await pool.query('SELECT hash, pin FROM passwords WHERE nama=$1', [text(nama, 100)])).rows[0];
      const user = row && (await verify(String(password), row.hash)) && (await findUser(nama));
      need(user, 401, 'Nama atau kata sandi salah');
      await redis.del(key);
      const token = randomBytes(32).toString('hex');
      const umur = PERAN_PIN.includes(user.peran) ? TTL_PIN : TTL;
      await redis.multi().set('session:' + token, user.nama, { EX: umur }).sAdd('sessions:' + user.nama, token).expire('sessions:' + user.nama, umur).exec();
      return { ...user, token, pin: row.pin };
    }],
    // layar masuk: plant dan nama saja, hanya peran yang memakai PIN
    ['GET', /^\/pengguna$/, async () => {
      const ada = new Map((await pool.query("SELECT nama, pin, hash LIKE '%:3' AS pendek FROM passwords")).rows.map(r => [r.nama, r]));
      return {
        plant: (await ringkas()).plant.sort((a, b) => a.localeCompare(b, 'id')), // jsonb tidak menyimpan urutan
        user: (await daftarUser()).filter(u => PERAN_PIN.includes(u.peran) && u.nama !== adminUser && u.nama !== TEKNISI).map(u => ({ ...u, siap: ada.has(u.nama), pin: !!ada.get(u.nama)?.pin, digit: ada.get(u.nama)?.pendek ? 3 : 6 })),
      };
    }],
    // Server tanpa ADMIN_PASSWORD (Supabase Edge): pemilik membuat sandi Admin lewat tautan sekali pakai.
    // Yang tersimpan di config 'kodeAwal' hanya { sidik: sha256, sampai: waktu habis }.
    ['POST', /^\/mulai$/, async req => {
      const { kode, baru } = await json(req, 2000);
      await batasi('mulai');
      need(String(baru || '').length >= 8, 400, 'Kata sandi minimal 8 karakter');
      const sidik = createHash('sha256').update(String(kode ?? '')).digest('hex');
      const pakai = await pool.query("DELETE FROM config WHERE k='kodeAwal' AND v->>'sidik'=$1 AND (v->>'sampai')::bigint > $2 RETURNING k", [sidik, Date.now()]);
      need(pakai.rowCount, 400, 'Tautan ini sudah dipakai atau kedaluwarsa. Minta tautan baru.');
      await simpanSandi({ nama: adminUser, peran: 'Admin' }, baru);
      await cabut(adminUser);
      await redis.del(['mulai', 'fail:' + adminUser]);
      return { nama: adminUser };
    }],
    // Lupa password: kodenya ADMIN_PASSWORD di server, jadi hanya pemilik deployment yang bisa memakainya
    ['POST', /^\/lupa$/, async req => {
      const { nama, kode, baru } = await json(req, 2000);
      need(adminPassword, 400, 'Minta Admin membuat sandi baru di Setting → User. Bila sandi Admin yang lupa, minta tautan baru ke pengelola aplikasi.');
      // satu penghitung untuk semua nama: kode yang sama tidak bisa ditebak lewat banyak nama
      await batasi('lupa');
      const sidik = v => createHash('sha256').update(String(v ?? '').trim()).digest();
      need(timingSafeEqual(sidik(kode), sidik(adminPassword)), 400, 'Kode pemulihan salah');
      await redis.del('lupa');
      const user = await findUser(text(nama, 100));
      need(user, 400, 'Nama user tidak ditemukan');
      await simpanSandi(user, baru);
      await cabut(user.nama);
      await redis.del('fail:' + user.nama);
      return {};
    }],
    ['POST', /^\/logout$/, async req => { await redis.del('session:' + (await auth(req)).token); return {}; }],
    ['POST', /^\/password$/, async req => {
      const admin = await auth(req);
      need(kelola(admin), 403, 'Khusus Admin');
      const { nama, password } = await json(req, 2000);
      const u = await findUser(nama);
      need(u, 400, 'User belum ada di server. Simpan daftar user dulu.');
      await simpanSandi(u, password);
      // sandi diganti: semua sesi lama user itu dicabut
      await cabut(nama, admin.token);
      return {};
    }],
    // PIN acak untuk semua yang belum punya; ?lama=1 juga mengganti PIN lama yang 6 angka. Hanya tampil sekali: yang tersimpan hash-nya.
    ['POST', /^\/pin\/massal$/, async (req, _, url) => {
      need(kelola(await auth(req)), 403, 'Khusus Admin');
      const ada = new Set((await pool.query(`SELECT nama FROM passwords ${url.searchParams.get('lama') ? "WHERE NOT pin OR hash LIKE '%:3'" : ''}`)).rows.map(r => r.nama));
      const belum = (await daftarUser()).filter(u => PERAN_PIN.includes(u.peran) && !ada.has(u.nama));
      const baru = belum.slice(0, 10); // bertahap: menghitung hash berat, waktu CPU per permintaan terbatas
      const user = [];
      for (const u of baru) {
        const pin = String(randomInt(0, 1000)).padStart(3, '0');
        await simpanSandi(u, pin);
        user.push({ ...u, pin });
      }
      return { user, sisa: belum.length - baru.length };
    }],
    ['POST', /^\/password\/saya$/, async req => {
      const u = await auth(req);
      const { lama, baru } = await json(req, 2000);
      const key = `fail:${u.nama}`;
      await batasi(key);
      const row = (await pool.query('SELECT hash FROM passwords WHERE nama=$1', [u.nama])).rows[0];
      need(row && (await verify(String(lama), row.hash)), 400, 'PIN atau kata sandi lama salah'); // bukan 401: sesi tidak ikut diputus
      await redis.del(key);
      await simpanSandi(u, baru);
      await cabut(u.nama, u.token);
      return {};
    }],
    ['GET', /^\/akun$/, async req => {
      need(kelola(await auth(req)), 403, 'Khusus Admin');
      const x = (await pool.query("SELECT nama, pin AND hash NOT LIKE '%:3' AS lama FROM passwords")).rows;
      return { nama: x.map(r => r.nama), pinLama: x.filter(r => r.lama).map(r => r.nama) };
    }],
    ['GET', /^\/master$/, async (req, _, url) => {
      await auth(req);
      if (!url.searchParams.has('segera')) await segarkan(); // login tidak menunggu Sheet
      const { version } = await ringkas();
      if (+url.searchParams.get('have') === version) return { version, master: null };
      const m = await master();
      return { version: m.version, master: m.data };
    }],
    ['PUT', /^\/master$/, async req => {
      need(kelola(await auth(req)), 403, 'Khusus Admin');
      const { master: m, version } = await json(req, 10_000_000);
      need(m && typeof m.plant === 'object' && typeof m.defect === 'string', 400, 'Master tidak valid');
      const res = version
        ? await pool.query('UPDATE master SET version=version+1, data=$1 WHERE id=1 AND version=$2 RETURNING version', [m, version])
        : await pool.query('INSERT INTO master VALUES (1,1,$1) ON CONFLICT DO NOTHING RETURNING version', [m]);
      need(res.rowCount, 409, 'Master sudah diubah dari perangkat lain. Ulangi perubahan Anda.');
      await redis.del(['master', 'master:ringkas']);
      // user yang dihapus: sandinya ikut dibuang, jadi nama yang sama tidak mewarisi sandi lama
      if (typeof m.users === 'string') {
        const nama = m.users.split('\n').map(l => l.split('|')[0].trim()).filter(Boolean);
        const buang = await pool.query('DELETE FROM passwords WHERE nama <> $1 AND nama <> $3 AND NOT (nama = ANY($2)) RETURNING nama', [adminUser, nama, TEKNISI]);
        for (const r of buang.rows) await cabut(r.nama);
      }
      return { version: res.rows[0].version };
    }],
    // SPV: rak, coretan, dan item di plant-nya. Hanya perubahannya yang dikirim, jadi tidak menimpa perubahan orang lain.
    ['PUT', /^\/master\/plant$/, async req => {
      const u = await auth(req);
      need(u.peran === 'SPV', 403, 'Khusus SPV');
      const ubah = await json(req, 5_000_000);
      const daftar = x => x === undefined || (Array.isArray(x) && x.length <= 20_000);
      need([ubah.item, ubah.rak?.tambah, ubah.rak?.hapus, ubah.warna?.tambah, ubah.warna?.hapus].every(daftar), 400, 'Perubahan tidak valid');
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        const m = (await c.query('SELECT data FROM master WHERE id=1 FOR UPDATE')).rows[0]?.data;
        need(m?.plant[u.plant], 403, 'Plant Anda belum ada di Setting. Hubungi Admin.');
        const aktif = m.plant[u.plant].jenis || daftarJenis(m).map(r => r[0]), sendiri = jenisSendiri(m);
        const h = terapkanPlant(m, u.plant, ubah, (j, n) => aktif.includes(j) && (!u.bagian.length || u.bagian.includes(kelompok(j, n, sendiri))));
        const version = (await c.query('UPDATE master SET version=version+1, data=$1 WHERE id=1 RETURNING version', [h.master])).rows[0].version;
        await c.query('COMMIT');
        await redis.del(['master', 'master:ringkas']);
        return { version, salah: h.salah.slice(0, 20) };
      } catch (e) { await c.query('ROLLBACK'); throw e; }
      finally { c.release(); }
    }],
    ['GET', /^\/records$/, async (req, _, url) => {
      const u = await auth(req);
      const since = Math.max(0, Math.trunc(+url.searchParams.get('since')) || 0);
      const rev = +(await pool.query('SELECT rev FROM counter WHERE id=1')).rows[0].rev;
      if (since >= rev) return { rows: [], rev, more: false };
      const s = scope(u);
      const b = bagianSpv(u);
      const key = `records:${s ? s.join('=') : 'all'}${soalQA(u) ? ':qa' : ''}:${b ? b.join(',') + JSON.stringify(u.sendiri) : ''}:${since}:${rev}`; // rev di kunci: cache tidak pernah basi
      const cached = await redis.get(key);
      if (cached) return JSON.parse(cached);
      const q = await pool.query(
        `SELECT r.uid, r.oleh, r.status, r.rev, r.data, (p.uid IS NOT NULL) AS foto FROM records r LEFT JOIN photos p USING (uid)
         WHERE r.rev > $1 AND r.rev <= $2 ${s ? `AND r.${s[0]} = $3` : ''} ${soalQA(u) ? "AND r.data->>'asal' = 'Produksi'" : ''} ${b ? `AND (${kelompokSql("r.data->>'jenis'", "r.data->>'item'", u.sendiri)}) = ANY($4)` : ''} ORDER BY r.rev LIMIT ${PAGE}`,
        [since, rev, ...(s ? [s[1]] : []), ...(b ? [b] : [])]);
      const more = q.rows.length === PAGE;
      const out = { rows: q.rows.map(r => ({ ...r.data, uid: r.uid, oleh: r.oleh, status: r.status, hasFoto: r.foto })), rev: more ? +q.rows.at(-1).rev : rev, more };
      await redis.set(key, JSON.stringify(out), { EX: 60 });
      return out;
    }],
    ['POST', /^\/records$/, async req => {
      const u = await auth(req);
      need(u.peran === 'PIC', 403, 'Hanya PIC yang menginput temuan');
      const rec = await json(req);
      await insert({ ...rec, pic: u.nama }, { plant: u.plant, oleh: u.nama, status: 'Tervalidasi', log: [], alasan: '' }); // tanpa validasi: langsung sah
      await susul();
      return {};
    }],
    ['POST', /^\/import$/, async req => {
      need(kelola(await auth(req)), 403, 'Khusus Admin');
      const rec = await json(req);
      need(STATUS.includes(rec.status), 400, 'Status tidak valid');
      await insert(rec, { plant: text(rec.plant), oleh: text(rec.oleh || rec.pic), status: rec.status.startsWith('Menunggu') ? 'Tervalidasi' : rec.status, log: Array.isArray(rec.log) ? rec.log.slice(0, 50).map(x => text(x)) : [], alasan: text(rec.alasan, 500) });
      await susul();
      return {};
    }],
    ['POST', /^\/records\/([^/]+)\/status$/, async (req, [, uid]) => {
      const u = await auth(req);
      const { status } = await json(req, 2000);
      need(kelola(u) || ['SPV', 'PIC'].includes(u.peran), 403, 'Peran ini tidak bisa menghapus');
      // 409: aplikasi versi lama membuang antrean validasinya, bukan mencoba terus
      need(status === 'Dihapus', 409, 'Validasi sudah tidak dipakai. Perbarui aplikasi.');
      await write(async (c, rev) => {
        const r = (await c.query('SELECT plant, oleh, status, data, created_at FROM records WHERE uid=$1 FOR UPDATE', [uid])).rows[0];
        need(r && visible(u, r), 403, 'Temuan tidak ditemukan');
        need(u.peran !== 'PIC' || milikBaru(u, r), 403, 'Temuan hanya bisa diubah PIC dalam 24 jam. Hubungi SPV.');
        if (r.status === status) return; // kiriman ulang setelah koneksi putus
        const log = [...(r.data.log || []), `${u.nama}: ${status} (${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })})`];
        await c.query('UPDATE records SET status=$2, rev=$3, data=$4 WHERE uid=$1', [uid, status, rev, { ...r.data, log }]);
      });
      await susul();
      return {};
    }],
    ['PUT', /^\/records\/([^/]+)$/, async (req, [, uid]) => {
      const u = await auth(req);
      need(kelola(u) || ['SPV', 'PIC'].includes(u.peran), 403, 'Peran ini tidak bisa mengedit');
      const rec = await json(req);
      await write(async (c, rev) => {
        const r = (await c.query('SELECT plant, oleh, status, data, created_at FROM records WHERE uid=$1 FOR UPDATE', [uid])).rows[0];
        need(r && visible(u, r), 403, 'Temuan tidak ditemukan');
        need(u.peran !== 'PIC' || milikBaru(u, r), 403, 'Temuan hanya bisa diubah PIC dalam 24 jam. Hubungi SPV.');
        need(r.status !== 'Dihapus', 409, 'Temuan sudah dihapus');
        need(!('qty' in rec) || (Number.isInteger(+rec.qty) && +rec.qty > 0), 400, 'Qty harus bilangan bulat');
        const data = { ...r.data };
        // plant, asal, jenis, dan pembuat tidak bisa diubah
        for (const k of ['tgl', 'item', 'defect', 'kategori', 'qty', 'harga', 'total', 'tonase', 'rak', 'tumpak', 'warna']) if (k in rec) data[k] = text(rec[k]);
        for (const k of ['tgl', 'item', 'defect', 'kategori', 'qty']) need(data[k], 400, `Isian ${k} kosong`);
        data.log = [...(r.data.log || []), `${u.nama}: Diedit (${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })})`];
        await c.query('UPDATE records SET rev=$2, data=$3 WHERE uid=$1', [uid, rev, data]);
      });
      await susul();
      return {};
    }],
    ['PUT', /^\/records\/([^/]+)\/photo$/, async (req, [, uid]) => {
      const u = await auth(req);
      const bytes = await body(req, 500_000);
      const mime = imageType(bytes);
      need(mime, 415, 'Foto harus JPEG, PNG, WebP, atau AVIF');
      const boleh = r => need(r && (kelola(u) || r.oleh === u.nama), 403, 'Tidak boleh mengubah foto ini');
      let driveId = null;
      const drive = await script();
      if (drive) {
        // unggah di luar transaksi: Drive butuh beberapa detik dan tidak boleh menahan kunci counter
        const r = (await pool.query('SELECT r.oleh, p.uid AS foto FROM records r LEFT JOIN photos p USING (uid) WHERE uid=$1', [uid])).rows[0];
        boleh(r);
        if (!r.foto) driveId = (await drive({ aksi: 'simpan', nama: `${uid}.${mime.split('/')[1]}`, mime, isi: bytes.toString('base64') })).id;
      }
      await write(async (c, rev) => {
        boleh((await c.query('SELECT oleh FROM records WHERE uid=$1', [uid])).rows[0]);
        // foto bukti tidak bisa diganti setelah tersimpan
        await c.query('INSERT INTO photos (uid, mime, bytes, drive_id) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [uid, mime, driveId ? null : bytes, driveId]);
        await c.query('UPDATE records SET rev=$2 WHERE uid=$1', [uid, rev]);
      });
      await susul(3000); // unggah foto sudah memakan waktu; sisanya menyusul
      return {};
    }],
    ['GET', /^\/records\/([^/]+)\/photo$/, async (req, [, uid]) => {
      const u = await auth(req);
      const r = (await pool.query('SELECT r.plant, r.oleh, r.data, p.mime, p.bytes, p.drive_id FROM records r JOIN photos p USING (uid) WHERE uid=$1', [uid])).rows[0];
      need(r && visible(u, r), 404, 'Foto tidak ada');
      if (r.drive_id) {
        const drive = await script();
        need(drive, 424, 'Foto ada di Google Drive, tetapi link Apps Script belum diisi');
        r.bytes = Buffer.from((await drive({ aksi: 'ambil', id: r.drive_id })).isi, 'base64');
      }
      return r;
    }],
    ['GET', /^\/teknis$/, async req => {
      need((await auth(req)).peran === TEKNISI, 403, 'Khusus Teknisi');
      const url = await config('url');
      return {
        url: url || '', sheet: (await config('sheetInfo')) || null, master: (await config('masterInfo')) || null, kunci: await kunciScript(), sumber: url ? 'aplikasi' : driveEnv ? 'env' : '',
        menunggu: +(await pool.query('SELECT count(*) FROM records WHERE rev > sheet_rev')).rows[0].count,
      };
    }],
    ['PUT', /^\/teknis$/, async req => {
      need((await auth(req)).peran === TEKNISI, 403, 'Khusus Teknisi');
      const url = String((await json(req, 2000)).url || '').trim();
      // hanya alamat Apps Script: server tidak boleh disuruh memanggil alamat lain
      need(polaScript.test(url), 400, 'Link harus https://script.google.com/…/exec');
      const cek = await driveClient(url, await kunciScript())({ aksi: 'cek' });
      need(cek.sheet, 400, 'Script tidak tersambung ke Google Sheet. Buka lewat Sheet: Ekstensi → Apps Script, tempel script terbaru, lalu Deploy.');
      const lama = await config('url');
      await simpanConfig('url', url);
      await simpanConfig('sheetInfo', { nama: cek.sheet, url: /^https:\/\/docs\.google\.com\//.test(cek.url || '') ? cek.url : '', versi: +cek.versi || 1 });
      if (lama !== url) await pool.query('UPDATE records SET sheet_rev=0'); // sheet baru diisi dari awal
      await pool.query("DELETE FROM config WHERE k='masterCek'"); // master diambil pada sinkron berikutnya
      return { sheet: cek.sheet };
    }],
    // buat tab yang belum ada di Sheet, terisi master aplikasi; tab yang sudah ada isinya tidak disentuh
    ['POST', /^\/teknis\/siapkan$/, async req => {
      need((await auth(req)).peran === TEKNISI, 403, 'Khusus Teknisi');
      const s = await script();
      need(s, 400, 'Link Apps Script belum disimpan');
      const m = (await master()).data;
      need(m, 400, 'Setting belum pernah disimpan. Admin perlu menekan Simpan perubahan di Setting dulu.');
      const { dibuat, ada } = await s({ aksi: 'siapkan', tab: keTab(m) }, 25000);
      need(dibuat, 424, 'Script di Google Sheet versi lama. Salin script terbaru, tempel, lalu Deploy → Manage deployments → Edit → New version.');
      await pool.query("DELETE FROM config WHERE k='masterCek'");
      return { dibuat, ada };
    }],
    ['POST', /^\/teknis\/kirim$/, async req => {
      need((await auth(req)).peran === TEKNISI, 403, 'Khusus Teknisi');
      const s = await script();
      need(s, 400, 'Link Apps Script belum disimpan');
      return kirimSheet(pool, s, 15000);
    }],
    ['POST', /^\/teknis\/master$/, async req => {
      need((await auth(req)).peran === TEKNISI, 403, 'Khusus Teknisi');
      const s = await script();
      need(s, 400, 'Link Apps Script belum disimpan');
      return ambilMaster(s, 15000);
    }],
  ];

  const handle = async (req, res) => {
    const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    if (allowOrigin) Object.assign(headers, { 'Access-Control-Allow-Origin': allowOrigin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PUT', 'Access-Control-Max-Age': '86400', Vary: 'Origin' });
    const send = (status, data) => {
      let out = Buffer.from(JSON.stringify(data));
      if (out.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { out = gzipSync(out); headers['Content-Encoding'] = 'gzip'; }
      res.writeHead(status, { ...headers, 'Content-Type': 'application/json' }).end(out);
    };
    try {
      if (req.method === 'OPTIONS') return res.writeHead(204, headers).end();
      const url = new URL(req.url, 'http://x');
      const path = url.pathname.replace(/^\/api(?=\/)/, '');
      for (const [method, re, fn] of routes) {
        const m = req.method === method && path.match(re);
        if (!m) continue;
        const out = await fn(req, m.map((x, i) => (i ? decodeURIComponent(x) : x)), url);
        if (out.bytes) return res.writeHead(200, { ...headers, 'Content-Type': out.mime, 'Cache-Control': 'private, max-age=31536000, immutable' }).end(out.bytes);
        return send(200, out);
      }
      send(404, { error: 'Tidak ditemukan' });
    } catch (e) {
      if (e instanceof URIError) e = new Fail(400, 'Alamat tidak valid');
      if (!e.status) console.error(e);
      send(e.status || 500, { error: e.status ? e.message : 'Kesalahan server' });
    }
  };
  const server = http.createServer(handle);
  return { handle, server, pool, redis, close: async () => { server.closeAllConnections(); server.close(); await pool.end(); await redis.quit(); } };
}
