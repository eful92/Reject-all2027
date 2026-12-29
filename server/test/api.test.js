import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, kelompok, kelompokSql, pgConfig } from '../src/app.js';
import { kirimSheet } from '../src/sheet.js';
import { bandingPlant, daftarJenis, gabungMaster, keTab, terapkanPlant } from '../src/master.js';

test('database kosong: schema terpasang dari awal', async () => {
  const pg = (await import('pg')).default;
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  await c.query('DROP VIEW IF EXISTS rekap_temuan; DROP TABLE IF EXISTS photos, records, counter, master, passwords, kv, config');
  await c.end();
  const app = await createApp({ databaseUrl: process.env.DATABASE_URL, adminPassword: 'rahasia-admin', migrate: 'sekali' });
  assert.equal((await app.pool.query('SELECT count(*)::int AS n FROM rekap_temuan')).rows[0].n, 0);
  await app.close();
});

test('API: hak akses, alur validasi, sinkron, foto', async t => {
  const app = await createApp({ databaseUrl: process.env.DATABASE_URL, redisUrl: process.env.REDIS_URL, adminPassword: 'rahasia-admin' });
  await app.pool.query('TRUNCATE photos, records, master, kv, config; DELETE FROM passwords WHERE nama<>\'Admin\'; UPDATE counter SET rev=0');
  await app.redis.flushDb?.();
  await new Promise(r => app.server.listen(0, r));
  t.after(() => app.close());
  const base = `http://localhost:${app.server.address().port}`;
  const call = async (token, method, path, body) => {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(base + path, { method, body: raw ? body : body && JSON.stringify(body), headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const type = res.headers.get('content-type') || '';
    return { status: res.status, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
  const login = async (nama, password) => (await call(null, 'POST', '/login', { nama, password })).body.token;

  assert.equal((await call(null, 'GET', '/records')).status, 401);
  const admin = await login('Admin', 'rahasia-admin');
  const users = 'Budi|PIC|Plant Cibitung\nSari|PIC|Plant Lemah Abang\nSpvC|SPV|Plant Cibitung\nSpvL|SPV|Plant Lemah Abang';
  const m = { plant: {}, defect: 'Produksi|Basah', users };
  assert.equal((await call(admin, 'PUT', '/master', { master: m, version: 0 })).body.version, 1);
  assert.equal((await call(admin, 'PUT', '/master', { master: m, version: 0 })).status, 409);
  for (const nama of ['Budi', 'Sari', 'SpvC', 'SpvL']) assert.equal((await call(admin, 'POST', '/password', { nama, password: 'sandi-' + nama + '-1' })).status, 200);
  const [budi, sari, spvC, spvL] = await Promise.all(['Budi', 'Sari', 'SpvC', 'SpvL'].map(n => login(n, `sandi-${n}-1`)));
  assert.equal((await call(budi, 'PUT', '/master', { master: m, version: 1 })).status, 403);

  const rec = { uid: 'uid-test-0001', id: 1, tgl: '2026-12-23', asal: 'Produksi', plant: 'Plant Lemah Abang', pic: 'x', jenis: 'Pipa Standart', item: 'A', defect: 'Basah', kategori: 'K', qty: '2', status: 'Tervalidasi' };
  assert.equal((await call(budi, 'POST', '/records', { ...rec, qty: '1.5' })).status, 400);
  assert.equal((await call(budi, 'POST', '/records', rec)).status, 200);
  assert.equal((await call(budi, 'POST', '/records', rec)).status, 200); // kirim ulang tidak menggandakan
  let got = (await call(budi, 'GET', '/records?since=0')).body;
  assert.equal(got.rows.length, 1);
  // server tidak percaya plant, pic, status dari klien
  assert.deepEqual([got.rows[0].plant, got.rows[0].pic, got.rows[0].status], ['Plant Cibitung', 'Budi', 'Tervalidasi']);
  assert.equal((await call(sari, 'GET', '/records?since=0')).body.rows.length, 0);
  assert.equal((await call(budi, 'GET', `/records?since=${got.rev}`)).body.rows.length, 0);

  const webp = Buffer.from('RIFF\x04\x00\x00\x00WEBPxxxx', 'latin1');
  assert.equal((await call(sari, 'PUT', `/records/${rec.uid}/photo`, webp)).status, 403);
  assert.equal((await call(budi, 'PUT', `/records/${rec.uid}/photo`, Buffer.from('<svg>'))).status, 415);
  assert.equal((await call(budi, 'PUT', `/records/${rec.uid}/photo`, webp)).status, 200);
  assert.deepEqual((await call(spvC, 'GET', `/records/${rec.uid}/photo`)).body, webp);
  assert.equal((await call(spvL, 'GET', `/records/${rec.uid}/photo`)).status, 404);
  got = (await call(spvC, 'GET', `/records?since=${got.rev}`)).body;
  assert.equal(got.rows[0].hasFoto, true);

  const st = `/records/${rec.uid}/status`;
  const ubah = `/records/${rec.uid}`;
  assert.equal((await call(spvL, 'PUT', ubah, { qty: '9' })).status, 403);
  // PIC boleh memperbaiki miliknya sendiri selama 24 jam
  assert.equal((await call(budi, 'PUT', ubah, { qty: '9' })).status, 200);
  assert.equal((await call(sari, 'PUT', ubah, { qty: '9' })).status, 403);
  await app.pool.query("UPDATE records SET created_at = now() - interval '25 hours'");
  assert.equal((await call(budi, 'PUT', ubah, { qty: '9' })).status, 403);
  assert.equal((await call(spvC, 'PUT', ubah, { qty: '5', plant: 'Plant Lemah Abang' })).status, 200);
  const sesudah = (await call(spvC, 'GET', '/records')).body.rows[0];
  assert.deepEqual([sesudah.qty, sesudah.plant, sesudah.status], ['5', 'Plant Cibitung', 'Tervalidasi']);
  assert.equal((await call(spvL, 'POST', st, { status: 'Dihapus' })).status, 403);
  assert.equal((await call(budi, 'POST', st, { status: 'Dihapus' })).status, 403);
  // validasi sudah tidak ada: 409 supaya aplikasi lama membuang antreannya
  for (const status of ['Ditolak', 'Tervalidasi']) assert.equal((await call(admin, 'POST', st, { status, alasan: 'x' })).status, 409);

  assert.equal((await call(spvC, 'POST', st, { status: 'Dihapus' })).status, 200);
  assert.equal((await call(admin, 'PUT', ubah, { qty: '1' })).status, 409);
  assert.equal((await call(budi, 'GET', `/records?since=${got.rev}`)).body.rows[0].status, 'Dihapus');

  // SPV QA hanya melihat asal Produksi di plant-nya dan tidak bisa menghapus
  const m2 = (await call(admin, 'GET', '/master')).body;
  const putRes = await call(admin, 'PUT', '/master', { version: m2.version, master: { ...m2.master, users: m2.master.users + '\nQa|SPV QA|Plant Cibitung' } });
  assert.equal(putRes.status, 200);
  assert.equal((await call(admin, 'POST', '/password', { nama: 'Qa', password: 'sandi-Qa-123' })).status, 200);
  const qa = await login('Qa', 'sandi-Qa-123');
  for (const [t, p] of [[budi, 'cbt'], [sari, 'la']]) assert.equal((await call(t, 'POST', '/records', { uid: `uji-qa-${p}-1`, tgl: '2026-12-01', asal: 'Produksi', jenis: 'Pipa Standart', item: 'X', defect: 'Basah', kategori: 'Produksi', qty: '1' })).status, 200);
  const semua = (await call(admin, 'GET', '/records')).body.rows;
  const lihat = (await call(qa, 'GET', '/records')).body.rows;
  assert.equal(lihat.length, semua.filter(r => r.asal === 'Produksi' && r.plant === 'Plant Cibitung').length);
  const luar = semua.find(r => r.asal === 'Produksi' && r.plant !== 'Plant Cibitung');
  assert.ok(luar && lihat.length, 'contoh harus ada di kedua plant');
  assert.ok(lihat.every(r => r.asal === 'Produksi' && r.plant === 'Plant Cibitung'));
  if (semua.length) assert.equal((await call(qa, 'POST', `/records/${semua[0].uid}/status`, { status: 'Dihapus' })).status, 403);

  // ganti sandi mencabut sesi lama user itu saja
  const budi2 = await login('Budi', 'sandi-Budi-1');
  assert.equal((await call(admin, 'POST', '/password', { nama: 'Budi', password: 'sandi-Budi-1' })).status, 200);
  for (const t of [budi, budi2]) assert.equal((await call(t, 'GET', '/records')).status, 401);
  assert.equal((await call(spvC, 'GET', '/records')).status, 200);
  const own = 'rahasia-admin';
  assert.equal((await call(admin, 'POST', '/password', { nama: 'Admin', password: own })).status, 200);
  assert.equal((await call(admin, 'GET', '/records')).status, 200);

  // lupa password: kode = ADMIN_PASSWORD, sandi lama dan sesi lama tidak berlaku lagi
  const lama = await login('Sari', 'sandi-Sari-1');
  assert.equal((await call(null, 'POST', '/lupa', { nama: 'Sari', kode: 'salah', baru: 'sandi-lupa-99' })).status, 400);
  assert.equal((await call(null, 'POST', '/lupa', { nama: 'TidakAda', kode: 'rahasia-admin', baru: 'sandi-lupa-99' })).status, 400);
  assert.equal((await call(null, 'POST', '/lupa', { nama: 'Sari', kode: ' rahasia-admin ', baru: 'sandi-lupa-99' })).status, 200);
  assert.equal((await call(lama, 'GET', '/records')).status, 401);
  assert.ok(await login('Sari', 'sandi-lupa-99'));
  for (let i = 0; i < 10; i++) await call(null, 'POST', '/lupa', { nama: 'Sari', kode: 'salah', baru: 'sandi-lupa-99' });
  assert.equal((await call(null, 'POST', '/lupa', { nama: 'Sari', kode: 'rahasia-admin', baru: 'sandi-lupa-99' })).status, 429);

  // ganti sandi sendiri: perlu sandi lama, sesi lain dicabut, sesi ini tetap
  const [s1, s2] = [await login('SpvL', 'sandi-SpvL-1'), await login('SpvL', 'sandi-SpvL-1')];
  assert.equal((await call(s1, 'POST', '/password/saya', { lama: 'salah', baru: 'sandi-baru-99' })).status, 400);
  assert.equal((await call(s1, 'POST', '/password/saya', { lama: 'sandi-SpvL-1', baru: 'pendek' })).status, 400);
  assert.equal((await call(s1, 'POST', '/password/saya', { lama: 'sandi-SpvL-1', baru: 'sandi-baru-99' })).status, 200);
  assert.equal((await call(s1, 'GET', '/records')).status, 200);
  assert.equal((await call(s2, 'GET', '/records')).status, 401);
  assert.ok(await login('SpvL', 'sandi-baru-99'));
  assert.equal((await call(spvC, 'GET', '/akun')).status, 403);
  assert.ok((await call(admin, 'GET', '/akun')).body.nama.includes('Sari'));

  // user yang dihapus kehilangan akses; percobaan sandi dibatasi
  await call(admin, 'PUT', '/master', { master: { ...m, users: users.replace('Sari|PIC|Plant Lemah Abang\n', '') }, version: (await call(admin, 'GET', '/master')).body.version });
  assert.equal((await call(sari, 'GET', '/records')).status, 401);
  assert.ok(!(await call(admin, 'GET', '/akun')).body.nama.includes('Sari'));
  for (let i = 0; i < 10; i++) await login('Budi', 'salah');
  assert.equal((await call(null, 'POST', '/login', { nama: 'Budi', password: 'sandi-Budi-1' })).status, 429);
});

test('Supabase: TLS aktif dan tabel tertutup untuk peran lain', async () => {
  const c = pgConfig('postgres://u:p@aws-0-x.pooler.supabase.com:6543/postgres?sslmode=require', '');
  assert.deepEqual(c.ssl, { rejectUnauthorized: false });
  assert.ok(!c.connectionString.includes('sslmode'));
  assert.equal(pgConfig('postgres://u:p@localhost/db').ssl, undefined);
  const pg = (await import('pg')).default;
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const q = await db.query("SELECT relname FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND NOT relrowsecurity");
  await db.end();
  assert.deepEqual(q.rows, []);
});

test('foto di Google Drive lewat Apps Script', async t => {
  const http = await import('node:http');
  const vm = await import('node:vm');
  const { readFile } = await import('node:fs/promises');
  // Code.gs asli dijalankan dengan DriveApp tiruan
  const files = new Map();
  const iter = a => ({ i: 0, hasNext() { return this.i < a.length; }, next() { return a[this.i++]; } });
  const folder = { getId: () => 'F', getName: () => 'Foto Reject', getFilesByName: n => iter([...files.values()].filter(f => f.name === n)),
    createFile: blob => { const id = 'd' + (files.size + 1); const f = { ...blob, getId: () => id, getParents: () => iter([folder]), getBlob: () => ({ getBytes: () => blob.bytes }) }; files.set(id, f); return f; } };
  const luar = { getParents: () => iter([]) };
  // SpreadsheetApp tiruan: tiap sheet adalah larik dua dimensi
  const sheets = new Map();
  const sheet = d => ({
    getLastRow: () => d.length, getLastColumn: () => d[0]?.length || 0, deleteRow: n => d.splice(n - 1, 1),
    getDataRange: () => ({ getValues: () => d }), setFrozenRows() {}, getMaxRows: () => 1000,
    getRange: (r, c, nr, nc) => ({
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => d[r - 1 + i]?.[c - 1 + j] ?? '')),
      getFormulas: () => Array.from({ length: nr }, () => Array(nc).fill('')),
      setFontWeight() { return this; }, setBackground() { return this; }, setFontColor() { return this; }, setDataValidation() {},
      setValues: v => v.forEach((baris, i) => { d[r - 1 + i] ??= []; baris.forEach((x, j) => { d[r - 1 + i][c - 1 + j] = x; }); }),
    }),
  });
  const buku = { getName: () => 'Rekap', getUrl: () => 'https://docs.google.com/spreadsheets/d/x/edit', getSheetByName: n => sheets.has(n) ? sheet(sheets.get(n)) : null, insertSheet: n => { sheets.set(n, []); return sheet(sheets.get(n)); } };
  const gs = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => buku, newDataValidation: () => { const o = { requireValueInRange: () => o, setAllowInvalid: () => o, build: () => o }; return o; } },
    DriveApp: { getFoldersByName: () => iter([folder]), createFolder: () => folder, getFileById: id => files.get(id) || luar },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { base64Decode: s => Buffer.from(s, 'base64'), base64Encode: b => Buffer.from(b).toString('base64'), newBlob: (bytes, mime, name) => ({ bytes, mime, name }) },
    ContentService: { MimeType: {}, createTextOutput: s => ({ s, setMimeType() { return this; } }) },
  });
  const kunci = 'kunci-uji-1234567890';
  vm.runInContext((await readFile(new URL('../../apps-script/Code.gs', import.meta.url), 'utf8')).replace('GANTI-DENGAN-KUNCI-ACAK', kunci), gs);
  let mati = false;
  const script = http.createServer(async (req, res) => {
    let isi = '';
    for await (const c of req) isi += c;
    if (mati) return res.writeHead(500).end('<html>error</html>');
    res.end(gs.doPost({ postData: { contents: isi } }).s);
  });
  await new Promise(r => script.listen(0, r));
  const app = await createApp({ databaseUrl: process.env.DATABASE_URL, redisUrl: process.env.REDIS_URL, adminPassword: 'rahasia-admin', driveUrl: `http://localhost:${script.address().port}`, driveKey: kunci });
  await app.pool.query('TRUNCATE photos, records, master, kv, config; DELETE FROM passwords WHERE nama<>\'Admin\'');
  await app.redis.flushDb?.();
  await new Promise(r => app.server.listen(0, r));
  t.after(async () => { script.close(); await app.close(); });
  const base = `http://localhost:${app.server.address().port}`;
  const token = (await (await fetch(base + '/login', { method: 'POST', body: JSON.stringify({ nama: 'Admin', password: 'rahasia-admin' }) })).json()).token;
  const call = (method, path, body) => fetch(base + path, { method, body, headers: { Authorization: `Bearer ${token}` } });
  await call('POST', '/import', JSON.stringify({ uid: 'uid-drive-001', tgl: '2026-12-25', asal: 'Produksi', plant: 'Plant Cibitung', pic: 'x', jenis: 'Pipa Standart', item: 'A', defect: 'Basah', kategori: 'K', qty: '1', status: 'Menunggu Admin' }));
  const webp = Buffer.from('RIFF\x04\x00\x00\x00WEBPxxxx', 'latin1');

  assert.deepEqual(await (await call('GET', '/health?cek=drive')).json(), { ok: true, foto: 'google-drive' });
  mati = true;
  assert.equal((await call('PUT', '/records/uid-drive-001/photo', webp)).status, 424);
  mati = false;
  assert.equal((await call('PUT', '/records/uid-drive-001/photo', webp)).status, 200);
  assert.equal((await call('PUT', '/records/uid-drive-001/photo', webp)).status, 200); // kirim ulang
  assert.equal(files.size, 1);
  const row = (await app.pool.query('SELECT bytes, drive_id FROM photos')).rows[0];
  assert.deepEqual([row.bytes, row.drive_id], [null, 'd1']);
  assert.deepEqual(Buffer.from(await (await call('GET', '/records/uid-drive-001/photo')).arrayBuffer()), webp);
  assert.equal((await app.pool.query('SELECT "Gambar Pipa Reject" AS g FROM rekap_temuan')).rows[0].g, 'https://drive.google.com/file/d/d1/view');
  // inputan tertulis satu baris di sheet Data, link foto ikut diperbarui
  const data = sheets.get('Data');
  const sel = k => data[1][data[0].indexOf(k)];
  assert.deepEqual([data.length, data[0].length, sel('Nama Item'), sel('Gambar Pipa Reject')], [2, 28, 'A', 'https://drive.google.com/file/d/d1/view']);
  assert.equal(sel('Tanggal temuan').getFullYear(), 2026);
  const tanya = o => JSON.parse(gs.doPost({ postData: { contents: JSON.stringify(o) } }).s);
  const tulis = (baris, hapus) => tanya({ kunci, aksi: 'tulis', kepala: ['ID_Temuan', 'Nama Item', 'Scan'], baris, hapus });
  // kolom tambahan milik pengguna tidak tersentuh, teks tidak menjadi rumus
  data[0].push('Catatan'); data[1][28] = 'punya saya';
  tulis([[sel('ID_Temuan'), '=1+1', '00012'], ['X-1', 'B', '']]);
  assert.deepEqual([data.length, sel('Nama Item'), sel('Scan'), data[1][28]], [3, "'=1+1", "'00012", 'punya saya']);
  tulis([], ['X-1']);
  assert.equal(data.length, 2);
  // tab master dibuat dari aplikasi; yang sudah berisi tidak disentuh; isinya terbaca utuh kembali
  sheets.set('Rak', [['Plant', 'Kode rak'], ['Cibitung', 'Z9']]);
  const m = { plant: { 'Plant Cibitung': { pic: 'x', item: 'Fitting|Elbow|0012|2500|0.5|Fittng Lokal\nPipa Standart|=Pipa||1000|5', warna: 'Merah', rak: 'A1-B1' }, 'Plant Lemah Abang': { pic: '', item: 'Pipa Standart|=Pipa||1000|5', warna: '', rak: '' } }, defect: 'Produksi|Basah|Pipa', kategori: 'Handling Muat|HDPE' };
  const buat = tanya({ kunci, aksi: 'siapkan', tab: keTab(m) });
  assert.deepEqual([buat.ada, buat.dibuat.length], [['Rak'], 5]);
  assert.equal(tanya({ kunci, aksi: 'siapkan', tab: keTab(m) }).dibuat.length, 0); // diulang: tidak ada yang tertimpa
  const { tab } = tanya({ kunci, aksi: 'master' });
  const polos = Object.fromEntries(Object.entries(tab).map(([k, v]) => [k, v.map(r => r.map(x => (typeof x === 'string' ? x.replace(/^'/, '') : x)))])); // Sheets asli menyembunyikan tanda petik
  const h = gabungMaster(m, polos);
  assert.deepEqual(h.master.plant['Plant Cibitung'].item.split('\n').sort(), m.plant['Plant Cibitung'].item.split('\n').sort());
  assert.deepEqual([h.master.plant['Plant Lemah Abang'].item, h.master.plant['Plant Cibitung'].rak, h.master.defect, h.master.kategori, h.salah], ['Fitting|Elbow|0012|2500|0.5|Fittng Lokal\nPipa Standart|=Pipa||1000|5', 'Z9', m.defect, m.kategori, []]);
  const cek = tanya({ kunci, aksi: 'cek' });
  assert.deepEqual([cek.versi, cek.url.startsWith('https://docs.google.com/')], [2, true]);
  // file di luar folder foto dan kunci salah ditolak
  assert.ok(tanya({ kunci, aksi: 'ambil', id: 'lain' }).error);
  assert.equal(tanya({ kunci: 'salah', aksi: 'cek' }).error, 'Kunci salah');
});

test('pesan kesalahan menunjuk setelan yang salah', async () => {
  const { petunjuk } = await import('../../api/index.js');
  const env = { DATABASE_URL: 'x', ADMIN_PASSWORD: 'rahasia-admin' };
  assert.match(petunjuk({}, {}), /DATABASE_URL belum/);
  assert.match(petunjuk({}, { DATABASE_URL: 'x' }), /ADMIN_PASSWORD/);
  assert.match(petunjuk({ code: '28P01' }, env), /Kata sandi database/);
  assert.match(petunjuk({ code: 'ETIMEDOUT' }, env), /6543/);
  assert.doesNotMatch(petunjuk(new Error('bocor-rahasia'), env), /bocor/);
});

test('SPV per bagian hanya melihat dan mengubah bagiannya', async t => {
  const pg = (await import('pg')).default;
  const app = await createApp({ databaseUrl: process.env.DATABASE_URL, redisUrl: process.env.REDIS_URL, adminPassword: 'rahasia-admin' });
  await app.pool.query('TRUNCATE photos, records, master, kv, config; DELETE FROM passwords WHERE nama<>\'Admin\'');
  await app.redis.flushDb?.();
  await new Promise(r => app.server.listen(0, r));
  t.after(() => app.close());
  const base = `http://localhost:${app.server.address().port}`;
  const call = async (token, method, path, body) => {
    const res = await fetch(base + path, { method, body: body && JSON.stringify(body), headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: res.status, body: await res.json() };
  };
  const login = async (nama, password) => (await call(null, 'POST', '/login', { nama, password })).body;
  const admin = (await login('Admin', 'rahasia-admin')).token;
  const users = 'SpvPipa|SPV|Plant Cibitung|Pipa Standart, Pipa Project\nSpvFit|SPV|Plant Cibitung|Fitting\nSpvSemua|SPV|Plant Cibitung';
  await call(admin, 'PUT', '/master', { master: { plant: {}, defect: 'Produksi|Basah', users }, version: 0 });
  const contoh = [['Pipa Standart', 'A'], ['HDPE', 'B'], ['Kelox', 'PIPE MULTILAYER 16mm'], ['Kelox', 'KELOX PROTEC UNION'], ['Fitting PPR', 'C'], ['PPSU', 'SOCKET PPSU']];
  for (const [i, [jenis, item]] of contoh.entries())
    await call(admin, 'POST', '/import', { uid: 'uid-bagian-' + i, tgl: '2026-12-25', asal: 'Produksi', plant: 'Plant Cibitung', pic: 'x', jenis, item, defect: 'Basah', kategori: 'K', qty: '1', status: 'Menunggu Admin' });
  const masuk = {};
  for (const n of ['SpvPipa', 'SpvFit', 'SpvSemua']) { await call(admin, 'POST', '/password', { nama: n, password: 'sandi-uji-123' }); masuk[n] = await login(n, 'sandi-uji-123'); }
  assert.deepEqual(masuk.SpvFit.bagian, ['Fitting']);
  assert.deepEqual((await call(null, 'GET', '/pengguna')).body.user.find(u => u.nama === 'SpvPipa').bagian, ['Pipa Standart', 'Pipa Project']);
  const lihat = async n => (await call(masuk[n].token, 'GET', '/records')).body.rows.map(r => r.uid.slice(-1)).sort().join('');
  assert.equal(await lihat('SpvPipa'), '012');
  assert.equal(await lihat('SpvFit'), '345');
  assert.equal(await lihat('SpvSemua'), '012345');
  assert.equal((await call(masuk.SpvPipa.token, 'PUT', '/records/uid-bagian-3', { qty: '2' })).status, 403);
  assert.equal((await call(masuk.SpvFit.token, 'PUT', '/records/uid-bagian-3', { qty: '2' })).status, 200);
  assert.equal((await call(masuk.SpvFit.token, 'POST', '/records/uid-bagian-0/status', { status: 'Dihapus' })).status, 403);
  // aturan di SQL sama dengan di JavaScript
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const katalog = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../../tests/katalog.uji.json', import.meta.url), 'utf8'));
  const semua = katalog.item.map(r => [r[0], r[2]]);
  const q = await db.query(`SELECT ${kelompokSql('j', 'i')} AS k FROM unnest($1::text[], $2::text[]) WITH ORDINALITY AS t(j, i, n) ORDER BY n`, [semua.map(x => x[0]), semua.map(x => x[1])]);
  await db.end();
  assert.deepEqual(q.rows.map(r => r.k), semua.map(x => kelompok(...x)));
});

test('view rekap_temuan sama dengan kolom sheet', async () => {
  const pg = (await import('pg')).default;
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../../web/src/domain.ts', import.meta.url), 'utf8');
  const sheet = [...src.match(/export const SHEET = \[(.*)\];/)[1].matchAll(/'([^']*)'/g)].map(x => x[1]);
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query(`INSERT INTO records VALUES ('abcd1234-ef', 'Plant Cibitung', 'x', 'Menunggu SPV', 0, $1)`,
      [{ tgl: '2026-12-23', jenis: 'Pipa Standart', qty: '2', tonase: '0,00632', harga: '10.000', total: '20.000' }]);
    const q = await c.query(`SELECT * FROM rekap_temuan WHERE "ID_Temuan" = 'Pipa Standart-abcd1234'`);
    assert.deepEqual(q.fields.map(f => f.name), sheet);
    const r = q.rows[0];
    assert.deepEqual([r.Week, r['Tanggal temuan'], r.Uom, +r.Berat, +r['Total Berat'], +r['Total Harga']], ['Minggu Keempat (Week 4)', '12/23/2026', 'BTG', 3.16, 6.32, 20000]);
    // week Senin-Sabtu: 1 November 2026 hari Minggu, Senin 2 November tetap Week 1
    for (const [tgl, n] of [['2026-11-01', 1], ['2026-11-02', 1], ['2026-11-07', 1], ['2026-11-09', 2]]) {
      await c.query(`UPDATE records SET data = jsonb_set(data, '{tgl}', to_jsonb($1::text)) WHERE uid = 'abcd1234-ef'`, [tgl]);
      assert.match((await c.query(`SELECT "Week" FROM rekap_temuan WHERE "ID_Temuan" = 'Pipa Standart-abcd1234'`)).rows[0].Week, new RegExp(`Week ${n}`), tgl);
    }
  } finally {
    await c.query('ROLLBACK');
    await c.end();
  }
});

test('Teknisi: link Apps Script disimpan di database, inputan tertulis ke sheet', async t => {
  const http = await import('node:http');
  const terima = [];
  let mati = false;
  const gs = http.createServer(async (req, res) => {
    let s = ''; for await (const c of req) s += c;
    const b = JSON.parse(s); terima.push(b);
    const out = mati ? { error: 'mati' }
      : b.aksi === 'cek' ? { ok: true, sheet: 'Rekap' }
        : b.aksi === 'master' ? { tab: {} }
          : b.aksi === 'simpan' ? { id: 'file-1' } : { ok: true };
    res.end(JSON.stringify(out));
  });
  await new Promise(r => gs.listen(0, r));
  const gsUrl = `http://localhost:${gs.address().port}/exec`;
  const app = await createApp({ databaseUrl: process.env.DATABASE_URL, adminPassword: 'rahasia-admin', polaScript: /^http:\/\/localhost:\d+\/exec$/ });
  await app.pool.query("TRUNCATE photos, records, master, kv, config; DELETE FROM passwords WHERE nama<>'Admin'");
  await new Promise(r => app.server.listen(0, r));
  t.after(async () => { await app.close(); gs.close(); });
  const base = `http://localhost:${app.server.address().port}`;
  const call = async (token, method, path, body) => {
    const res = await fetch(base + path, { method, body: body && JSON.stringify(body), headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: res.status, body: await res.json() };
  };
  const login = async (nama, password) => (await call(null, 'POST', '/login', { nama, password })).body.token;

  const admin = await login('Admin', 'rahasia-admin');
  const master = { plant: {}, defect: 'Produksi|Basah', users: 'Budi|PIC|Plant Cibitung' };
  await call(admin, 'PUT', '/master', { master, version: 0 });
  for (const nama of ['Budi', 'Teknisi']) assert.equal((await call(admin, 'POST', '/password', { nama, password: 'sandi-' + nama + '-1' })).status, 200);
  const [budi, tek] = await Promise.all(['Budi', 'Teknisi'].map(n => login(n, `sandi-${n}-1`)));
  // menyimpan master tidak membuang sandi Teknisi
  await call(admin, 'PUT', '/master', { master, version: 1 });
  assert.equal((await call(tek, 'GET', '/akun')).body.nama.includes('Teknisi'), true);
  assert.equal((await call(admin, 'GET', '/teknis')).status, 403);
  assert.equal((await call(budi, 'PUT', '/teknis', { url: gsUrl })).status, 403);

  const rec = { uid: 'abcd1234-0000-0001', id: Date.now(), tgl: '2026-12-26', asal: 'Produksi', jenis: 'Pipa Standart', item: '=1+1', defect: 'Basah', kategori: 'K', qty: '2', harga: '1.500', total: '3.000', tonase: '0,01' };
  assert.equal((await call(budi, 'POST', '/records', rec)).status, 200); // belum ada link: tetap tersimpan
  let info = (await call(tek, 'GET', '/teknis')).body;
  assert.deepEqual([info.url, info.menunggu, info.kunci.length >= 16], ['', 1, true]);
  assert.equal((await call(tek, 'PUT', '/teknis', { url: 'http://jahat.example/exec' })).status, 400);
  assert.equal((await call(tek, 'PUT', '/teknis', { url: gsUrl })).body.sheet, 'Rekap');
  assert.equal(terima.at(-1).kunci, info.kunci);
  assert.deepEqual((await call(tek, 'POST', '/teknis/kirim')).body, { terkirim: 1, sisa: 0 });
  const tulis = terima.at(-1);
  const sel = k => tulis.baris[0][tulis.kepala.indexOf(k)];
  assert.deepEqual([tulis.kepala.length, sel('Nama Item'), sel('Harga'), sel('Total Harga'), sel('ID_Temuan')], [28, '=1+1', 1500, 3000, 'Pipa Standart-abcd1234']);

  // script mati: input tetap diterima, menunggu, lalu terkirim saat hidup lagi
  mati = true;
  assert.equal((await call(budi, 'POST', '/records', { ...rec, uid: 'efgh5678-0000-0002' })).status, 200);
  assert.equal((await call(tek, 'GET', '/teknis')).body.menunggu, 1);
  mati = false;
  assert.equal((await call(tek, 'POST', '/records/abcd1234-0000-0001/status', { status: 'Dihapus' })).status, 200);
  assert.deepEqual(terima.at(-1).hapus, ['Pipa Standart-abcd1234']);
  assert.equal(terima.at(-1).baris.length, 1);
  assert.equal((await call(tek, 'GET', '/teknis')).body.menunggu, 0);
});

test('data lama punya ID sheet sendiri, view lama diperbarui, qty edit diperiksa', async t => {
  const opsi = { databaseUrl: process.env.DATABASE_URL, adminPassword: 'rahasia-admin', migrate: 'sekali' };
  let app = await createApp(opsi);
  await app.pool.query("TRUNCATE photos, records, master, kv, config; DELETE FROM passwords WHERE nama<>'Admin'");
  // tiru database yang terpasang sebelum perbaikan ini
  const def = (await app.pool.query("SELECT pg_get_viewdef('rekap_temuan'::regclass) AS d")).rows[0].d;
  await app.pool.query(`CREATE OR REPLACE VIEW rekap_temuan WITH (security_invoker = true) AS ${def.replaceAll('legacy-', 'lama-')}`);
  const uid = ['legacy-1764550000000-Budi', 'legacy-1766990000000-Sari'];
  for (const [i, u] of uid.entries())
    await app.pool.query("INSERT INTO records (uid, plant, oleh, status, rev, data, sheet_rev) VALUES ($1,'P','x','Tervalidasi',$2,$3,$2)", [u, i + 1, { jenis: 'Pipa Standart', qty: '1', tgl: '2026-12-01', id: 1 }]);
  await app.close();

  app = await createApp(opsi);
  t.after(() => app.close());
  const kiriman = [];
  assert.deepEqual(await kirimSheet(app.pool, async b => { kiriman.push(b); }), { terkirim: 2, sisa: 0 });
  const k = kiriman[0].kepala.indexOf('ID_Temuan');
  assert.deepEqual(kiriman[0].baris.map(b => b[k]).sort(), ['Pipa Standart-legacy1764550000000Budi', 'Pipa Standart-legacy1766990000000Sari']);

  await new Promise(r => app.server.listen(0, r));
  const base = `http://localhost:${app.server.address().port}`;
  const call = async (token, method, path, body) => {
    const res = await fetch(base + path, { method, body, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: res.status, body: await res.json() };
  };
  const admin = (await call(null, 'POST', '/login', JSON.stringify({ nama: 'Admin', password: 'rahasia-admin' }))).body.token;
  for (const qty of ['-5', '1.5', 'abc', '0']) assert.equal((await call(admin, 'PUT', '/records/' + uid[0], JSON.stringify({ qty }))).status, 400, qty);
  assert.equal((await app.pool.query('SELECT data FROM records WHERE uid=$1', [uid[0]])).rows[0].data.qty, '1');
  assert.equal((await call(null, 'POST', '/login', 'null')).status, 401);
  assert.equal((await call(admin, 'GET', '/records/%E0%A4%A/photo')).status, 400);
  assert.equal((await call(admin, 'GET', '/records?since=1.5')).status, 200);
});

test('gabungMaster: tab menang, plant, jenis baru, sel dan tab kosong', () => {
  const kepala = ['Jenis item', 'Category', 'Article', 'Nama Item', 'BERAT', 'HARGA', 'Plant'];
  const m = { plant: { 'Plant A': { item: 'Pipa Standart|Pipa X||1000|5\nFitting|Hanya di aplikasi|Z|1|1\nPipa Standart|CONTOH Pipa||1|1', rak: 'lama', warna: 'w' }, 'Plant B': { item: '', warna: '', jenis: ['Fitting'] } }, defect: 'Produksi|Basah' };
  const h = gabungMaster(m, {
    Jenis_item: [['Jenis item', 'Kelompok', 'Satuan'], ['Pipa Standart', 'Pipa Standart', 'BTG'], ['Fitting', 'Fitting', 'BX'], ['Conduit', 'Pipa Project', 'btg'], ['Valve', '', 'box']],
    Master: [kepala, ['Pipa Retail', '', '', 'Pipa X', 6.5, '', ''], ['Fitting', 'Fittng Lokal', '0012', 'Elbow', '', 2500, 'B'], ['conduit', '', '', 'C1', '', '', 'Plant A, plant b'], ['Ngawur', '', '', 'Y', '', '', ''], ['Fitting', '', '', 'Z1', '', '', 'Plant Q']],
    Jenis_defect: [['Jenis_cacat', 'Asal Reject', 'jenis_Fisik'], ['Retak', 'Produksi', 'Pipa']],
    Rak: [['Plant', 'Kode rak'], ['A', 'A1-B1'], ['A', 'A1-B1'], ['Entah', 'X']], Coretan: [['Plant', 'Warna'], ['', 'Merah']],
  });
  const a = h.master.plant['Plant A'], b = h.master.plant['Plant B'];
  assert.deepEqual(a.item.split('\n'), ['Fitting|Hanya di aplikasi|Z|1|1', 'Pipa Standart|Pipa X||1000|6.5', 'Fitting|Elbow|0012|2500||Fittng Lokal', 'Conduit|C1|||', 'Fitting|Z1|||']);
  assert.deepEqual(b.item.split('\n'), ['Pipa Standart|Pipa X|||6.5', 'Fitting|Elbow|0012|2500||Fittng Lokal', 'Conduit|C1|||', 'Fitting|Z1|||']);
  assert.deepEqual([h.master.jenisItem.split('\n').slice(2), b.jenis, a.rak, b.rak, a.warna, b.warna], [['Conduit|Pipa Project|BTG', 'Valve||BX'], ['Fitting', 'Conduit', 'Valve'], 'A1-B1', undefined, 'Merah', 'Merah']);
  assert.deepEqual([h.master.defect, h.salah.length, h.berubah, h.jumlah.Master], ['Produksi|Retak|Pipa', 2, true, 4]);
  const lagi = gabungMaster(h.master, { Master: [kepala, ['Pipa Standart', '', '', 'Pipa X', 6.5, '', '']] }, h.nama);
  assert.deepEqual(lagi.master.plant['Plant B'].item, 'Pipa Standart|Pipa X|||6.5'); // Elbow dan C1 dihapus dari sheet
  const kosong = gabungMaster(lagi.master, {}, lagi.nama);
  assert.deepEqual([kosong.berubah, kosong.nama, kosong.dipakai], [false, lagi.nama, []]);
  const ulang = gabungMaster(h.master, keTab(h.master), h.nama); // unduh lalu import tanpa perubahan
  assert.deepEqual([ulang.salah, ulang.jumlah.Jenis_item, new Set(ulang.master.plant['Plant A'].item.split('\n'))], [[], 4, new Set(a.item.split('\n'))]);
});

test('master diambil otomatis dari Sheet saat aplikasi sinkron', async t => {
  const http = await import('node:http');
  let mati = false, ambil = 0;
  let item = [['Jenis item', 'Nama Item', 'HARGA'], ['Pipa Standart', 'Pipa A', 1000]];
  const gs = http.createServer(async (req, res) => {
    let s = ''; for await (const c of req) s += c;
    const { aksi } = JSON.parse(s);
    if (aksi === 'master') ambil++;
    res.end(JSON.stringify(mati ? { error: 'mati' } : aksi === 'cek' ? { ok: true, sheet: 'Rekap' } : aksi === 'master' ? { tab: { Master: item } } : { ok: true }));
  });
  await new Promise(r => gs.listen(0, r));
  const app = await createApp({ databaseUrl: process.env.DATABASE_URL, adminPassword: 'rahasia-admin', polaScript: /^http:\/\/localhost:\d+\/exec$/ });
  await app.pool.query("TRUNCATE photos, records, master, kv, config; DELETE FROM passwords WHERE nama<>'Admin'");
  await new Promise(r => app.server.listen(0, r));
  t.after(async () => { await app.close(); gs.close(); });
  const call = async (token, method, path, body) => {
    const res = await fetch(`http://localhost:${app.server.address().port}${path}`, { method, body: body && JSON.stringify(body), headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: res.status, body: await res.json() };
  };
  const admin = (await call(null, 'POST', '/login', { nama: 'Admin', password: 'rahasia-admin' })).body.token;
  await call(admin, 'PUT', '/master', { master: { plant: { P: { item: '', pic: 'x' } }, defect: 'Produksi|Basah', users: 'Budi|PIC|P' }, version: 0 });
  await call(admin, 'POST', '/password', { nama: 'Teknisi', password: 'sandi-teknisi' });
  const tek = (await call(null, 'POST', '/login', { nama: 'Teknisi', password: 'sandi-teknisi' })).body.token;
  assert.equal((await call(tek, 'PUT', '/teknis', { url: `http://localhost:${gs.address().port}/exec` })).status, 200);

  assert.equal((await call(admin, 'GET', '/master?have=1&segera=1')).body.version, 1); // login tidak menunggu Sheet
  const banyak = await Promise.all([1, 2, 3].map(() => call(admin, 'GET', '/master?have=1')));
  assert.ok(banyak.some(x => x.body.master?.plant.P.item === 'Pipa Standart|Pipa A||1000|'));
  assert.equal(ambil, 1); // bersamaan: hanya satu yang mengambil
  const m = (await call(admin, 'GET', '/master?have=0')).body;
  assert.deepEqual([m.version, m.master.plant.P.pic, m.master.users, m.master.defect], [2, 'x', 'Budi|PIC|P', 'Produksi|Basah']); // user dan setelan lain tidak tersentuh

  const lewat = () => app.pool.query("UPDATE config SET v='0' WHERE k='masterCek'");
  await lewat();
  assert.equal((await call(admin, 'GET', '/master?have=2')).body.version, 2); // isi sama: versi tetap
  assert.equal(ambil, 2);
  await lewat(); mati = true;
  assert.deepEqual([(await call(admin, 'GET', '/master?have=2')).status, ambil], [200, 3]); // Sheet mati: aplikasi tetap jalan
  mati = false; item = [item[0], ['Pipa Standart', 'Pipa B', 5]];
  assert.equal((await call(admin, 'POST', '/teknis/master')).status, 403);
  assert.equal((await call(tek, 'POST', '/teknis/master')).body.berubah, true);
  assert.equal((await call(admin, 'GET', '/master?have=0')).body.master.plant.P.item, 'Pipa Standart|Pipa B||5|');
});

test('schema: temuan yang masih menunggu validasi menjadi sah dan terkirim ke HP', async () => {
  const opsi = { databaseUrl: process.env.DATABASE_URL, adminPassword: 'rahasia-admin' };
  let app = await createApp(opsi);
  await app.pool.query('TRUNCATE photos, records, kv, config; UPDATE counter SET rev=10');
  for (const [uid, status, rev] of [['a', 'Menunggu Admin', 3], ['b', 'Menunggu SPV', 2], ['c', 'Ditolak', 4], ['d', 'Tervalidasi', 5]])
    await app.pool.query("INSERT INTO records (uid, plant, oleh, status, rev, data) VALUES ($1,'P','x',$2,$3,'{}')", [uid, status, rev]);
  await app.close();
  for (let i = 0; i < 2; i++) { // aman diulang
    app = await createApp(opsi);
    const r = (await app.pool.query('SELECT uid, status, rev::int FROM records ORDER BY uid')).rows.map(x => [x.uid, x.status, x.rev]);
    assert.deepEqual(r, [['a', 'Tervalidasi', 12], ['b', 'Tervalidasi', 11], ['c', 'Ditolak', 4], ['d', 'Tervalidasi', 5]]);
    assert.equal((await app.pool.query('SELECT rev::int FROM counter')).rows[0].rev, 12);
    await app.close();
  }
});

test('PIN: daftar nama, PIN massal, aturan, dan batas percobaan', async t => {
  const app = await createApp({ databaseUrl: process.env.DATABASE_URL, adminPassword: 'rahasia-admin' });
  await app.pool.query("TRUNCATE photos, records, master, kv, config; DELETE FROM passwords WHERE nama<>'Admin'");
  await new Promise(r => app.server.listen(0, r));
  t.after(() => app.close());
  const call = async (token, method, path, body) => {
    const res = await fetch(`http://localhost:${app.server.address().port}${path}`, { method, body: body && JSON.stringify(body), headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: res.status, body: await res.json() };
  };
  const masuk = (nama, password) => call(null, 'POST', '/login', { nama, password });
  assert.deepEqual((await call(null, 'GET', '/pengguna')).body, { plant: [], user: [] });
  const admin = (await masuk('Admin', 'rahasia-admin')).body.token;
  const plant = Object.fromEntries(['P1', 'P2', 'P3', 'P4', 'P5'].map(p => ['Plant ' + p, { item: '' }]));
  const users = 'Budi|PIC|Plant P1\nSari|PIC|Plant P5\nSpv|SPV|Plant P1\nQa|SPV QA|Plant P2\nBos|Manager|Plant P1\nAdmin|Admin|Plant P1';
  await call(admin, 'PUT', '/master', { master: { plant, defect: '', users }, version: 0 });
  await call(admin, 'POST', '/password', { nama: 'Sari', password: 'sandi-panjang' });
  // publik: hanya nama dan plant peran ber-PIN; Admin dan Manager tidak ikut
  let d = (await call(null, 'GET', '/pengguna')).body;
  assert.equal(d.plant.length, 5);
  assert.deepEqual(d.user.map(u => [u.nama, u.siap, u.pin]), [['Budi', false, false], ['Sari', true, false], ['Spv', false, false], ['Qa', false, false]]);
  assert.equal((await call(null, 'POST', '/pin/massal')).status, 401);
  const pin = (await call(admin, 'POST', '/pin/massal')).body.user;
  assert.deepEqual(pin.map(u => u.nama), ['Budi', 'Spv', 'Qa']);
  assert.ok(pin.every(u => /^\d{3}$/.test(u.pin)));
  assert.equal((await call(admin, 'POST', '/pin/massal')).body.user.length, 0);
  d = (await call(null, 'GET', '/pengguna')).body;
  assert.ok(d.user.every(u => u.siap && !('hash' in u)));
  const budi = await masuk('Budi', pin[0].pin);
  assert.deepEqual([budi.status, budi.body.pin, budi.body.plant], [200, true, 'Plant P1']);
  assert.equal((await call(budi.body.token, 'POST', '/pin/massal')).status, 403);
  // aturan PIN
  const ganti = (nama, password) => call(admin, 'POST', '/password', { nama, password });
  for (const [nama, p, st] of [['Budi', '12', 400], ['Budi', '1234', 400], ['Budi', '111', 200], ['Budi', '482', 200], ['Bos', '482', 400], ['Bos', 'sandi-bos-1', 200]]) assert.equal((await ganti(nama, p)).status, st, nama + p);
  assert.equal((await call(budi.body.token, 'GET', '/records')).status, 401); // PIN diganti Admin: sesi lama putus
  // PIN lama 6 angka tetap bisa masuk, dan bisa diganti sekaligus jadi 3 angka
  const { randomBytes, scryptSync } = await import('node:crypto'), garam = randomBytes(16);
  await app.pool.query("UPDATE passwords SET hash=$1 WHERE nama='Qa'", [garam.toString('hex') + ':' + scryptSync('480213', garam, 32).toString('hex')]);
  const digit = async n => (await call(null, 'GET', '/pengguna')).body.user.find(u => u.nama === n).digit;
  assert.deepEqual([(await masuk('Qa', '480213')).status, await digit('Qa'), await digit('Budi'), (await call(admin, 'GET', '/akun')).body.pinLama], [200, 6, 3, ['Qa']]);
  const hari = async nama => +(await app.pool.query("SELECT extract(epoch FROM max(expires_at) - now()) / 86400 AS n FROM kv WHERE k LIKE 'session:%' AND v=$1", [nama])).rows[0].n;
  if (!process.env.REDIS_URL) assert.deepEqual([await hari('Qa') > 3000, await hari('Admin') < 31], [true, true], 'PIN cukup sekali, Admin tetap 30 hari');
  const diganti = (await call(admin, 'POST', '/pin/massal?lama=1')).body.user;
  assert.deepEqual([diganti.map(u => u.nama), await digit('Qa'), (await masuk('Qa', '480213')).status, (await masuk('Qa', diganti[0].pin)).status], [['Qa'], 3, 401, 200]);
  // serentak pun hanya 10 yang sempat diperiksa
  const banyak = await Promise.all(Array.from({ length: 30 }, () => masuk('Budi', '001')));
  assert.equal(banyak.filter(x => x.status === 401).length, 10);
  assert.equal((await masuk('Budi', '482')).status, 429);

  // jenis buatan Admin: masuk kelompoknya, satuannya tersimpan
  const v = (await call(admin, 'GET', '/master')).body;
  await call(admin, 'PUT', '/master', { version: v.version, master: { ...v.master, jenisItem: "Pipa Standart|Pipa Standart|BTG\nVal've|Fitting|BX", users: users.replace('Spv|SPV|Plant P1', 'Spv|SPV|Plant P1|Fitting') } });
  const rec = { uid: 'uid-jenis-01', tgl: '2026-12-26', asal: 'Warehouse', plant: 'Plant P1', pic: 'x', jenis: "Val've", item: 'V', defect: 'B', kategori: 'K', qty: '2', status: 'Tervalidasi', uom: 'BX' };
  assert.equal((await call(admin, 'POST', '/import', rec)).status, 200);
  await call(admin, 'POST', '/import', { ...rec, uid: 'uid-jenis-02', jenis: 'Pipa Standart', uom: 'BTG' });
  const spv = (await masuk('Spv', pin[1].pin)).body.token;
  assert.deepEqual((await call(spv, 'GET', '/records')).body.rows.map(r => r.uid), ['uid-jenis-01']);
  assert.equal((await call(spv, 'PUT', '/records/uid-jenis-01', { qty: '3' })).status, 200);
  assert.equal((await call(spv, 'PUT', '/records/uid-jenis-02', { qty: '3' })).status, 403);
  assert.deepEqual((await app.pool.query('SELECT "Uom" AS u FROM rekap_temuan ORDER BY "Nama Item", "Uom"')).rows.map(r => r.u), ['BTG', 'BX']);
});

test('tautan sekali pakai membuat sandi Admin di server tanpa ADMIN_PASSWORD', async t => {
  const { createHash } = await import('node:crypto');
  const app = await createApp({ databaseUrl: process.env.DATABASE_URL });
  await app.pool.query('TRUNCATE photos, records, master, passwords, kv, config');
  await new Promise(r => app.server.listen(0, r));
  t.after(() => app.close());
  const kirim = async (path, body) => (await fetch(`http://localhost:${app.server.address().port}${path}`, { method: 'POST', body: JSON.stringify(body) })).status;
  const pasang = sampai => app.pool.query("INSERT INTO config VALUES ('kodeAwal',$1) ON CONFLICT (k) DO UPDATE SET v=$1", [JSON.stringify({ sidik: createHash('sha256').update('kode-panjang').digest('hex'), sampai })]);
  assert.equal(await kirim('/mulai', { kode: 'kode-panjang', baru: 'sandi-admin-1' }), 400); // belum ada kode
  await pasang(Date.now() - 1);
  assert.equal(await kirim('/mulai', { kode: 'kode-panjang', baru: 'sandi-admin-1' }), 400); // kedaluwarsa
  await pasang(Date.now() + 60000);
  assert.equal(await kirim('/mulai', { kode: 'salah', baru: 'sandi-admin-1' }), 400);
  assert.equal(await kirim('/mulai', { kode: 'kode-panjang', baru: 'pendek' }), 400); // kode tidak hangus
  assert.equal(await kirim('/mulai', { kode: 'kode-panjang', baru: 'sandi-admin-1' }), 200);
  assert.equal(await kirim('/login', { nama: 'Admin', password: 'sandi-admin-1' }), 200);
  assert.equal(await kirim('/mulai', { kode: 'kode-panjang', baru: 'sandi-admin-2' }), 400); // hanya sekali
  assert.equal(await kirim('/lupa', { nama: 'Admin', kode: '', baru: 'sandi-admin-2' }), 400);
});

test('gabungMaster: perubahan di aplikasi tidak ditimpa Sheet yang belum berubah', () => {
  const J = r => [['Jenis item', 'Kelompok', 'Satuan'], ...r], M = r => [['Jenis item', 'Nama Item', 'HARGA', 'Plant'], ...r];
  const tab = { Jenis_item: J([['Pipa Standart', 'Pipa Standart', 'BTG'], ['Fitting', 'Fitting', 'BX']]), Master: M([['Pipa Standart', 'Pipa A', 1000, ''], ['Fitting', 'Elbow', 5, '']]), Rak: [['Plant', 'Kode rak'], ['A', 'A1'], ['A', 'B1']], Jenis_defect: [['Jenis_cacat', 'Asal Reject'], ['Retak', 'Produksi']], Kategori_defect: [['Category'], ['Storage']] };
  const awal = { plant: { 'Plant A': { item: '', warna: '', rak: 'lama', jenis: ['Pipa Standart', 'Fitting'] } }, defect: 'x|y' };
  const a = gabungMaster(awal, tab, []); // pertama tersambung: Sheet menang
  assert.deepEqual([a.master.plant['Plant A'].rak, a.master.jenisItem.split('\n').length], ['A1\nB1', 2]);
  // tambah, ganti nama, hapus, dan ubah di aplikasi
  const m = structuredClone({ ...a.master, sheet: a.dipakai });
  m.jenisItem = 'Pipa Standart|Pipa Standart|BTG\nSambungan|Fitting|BX\nConduit|Pipa Project|BTG';
  Object.assign(m.plant['Plant A'], { jenis: ['Pipa Standart', 'Sambungan', 'Conduit'], item: 'Pipa Standart|Pipa A||2000|\nSambungan|Elbow||5|', rak: 'A1\nC1' });
  m.defect = 'Produksi|Retak|Semua\nProduksi|Basah|Semua'; m.kategori = 'Storage|Semua\nMuat|Semua';
  const b = gabungMaster(m, tab, a.nama);
  assert.equal(b.berubah, false);
  assert.deepEqual(b.master.plant, m.plant);
  // tetap bertahan setelah diingat dan disimpan sebagai JSON
  assert.equal(gabungMaster(b.master, tab, JSON.parse(JSON.stringify(b.nama))).berubah, false);
  // perubahan di Sheet masuk, perubahan aplikasi tidak hilang
  const c = gabungMaster(b.master, { ...tab, Jenis_item: J([...tab.Jenis_item.slice(1), ['Valve', '', 'BX']]), Rak: [...tab.Rak, ['A', 'D1']], Master: M([['Pipa Standart', 'Pipa A', 3000, '']]) }, b.nama);
  assert.deepEqual(new Set(c.master.jenisItem.split('\n').map(x => x.split('|')[0])), new Set(['Pipa Standart', 'Sambungan', 'Conduit', 'Valve']));
  assert.deepEqual([new Set(c.master.plant['Plant A'].rak.split('\n')), c.master.plant['Plant A'].item], [new Set(['A1', 'C1', 'D1']), 'Pipa Standart|Pipa A||3000|']);
  assert.ok(c.master.plant['Plant A'].jenis.includes('Valve'));
  // sudah tersambung sebelum ada ingatan (bentuk lama): isi aplikasi dipertahankan
  assert.equal(gabungMaster({ ...m, sheet: ['Jenis_item', 'Rak', 'Jenis_defect', 'Kategori_defect'] }, { ...tab, Master: [] }, []).berubah, false);
  // import Excel (tanpa ingatan): isi file menang
  assert.equal(gabungMaster({ ...m, sheet: a.dipakai }, tab).master.jenisItem.includes('Conduit'), false);
});

test('sub kategori: dibaca dari tab, tersimpan di item, dan bertahan saat import lama', () => {
  const m = { plant: { 'Plant A': { item: '', warna: '', jenis: ['Pipa Standart', 'Fitting'] } }, defect: 'x|y' };
  const J = [['Jenis item', 'Kelompok', 'Satuan', 'Sub kategori'], ['Pipa Standart', 'Pipa Standart', 'BTG', 'AW, D , aw'], ['Fitting', 'Fitting', 'BX', '']];
  const M = [['Jenis item', 'Category', 'Nama Item'], ['Pipa Standart', 'd', 'Pipa D4'], ['Pipa Standart', 'ngawur', 'Pipa Z'], ['Fitting', 'Fitting Lokal', 'Elbow']];
  const h = gabungMaster(m, { Jenis_item: J, Master: M });
  assert.equal(h.master.jenisItem, 'Pipa Standart|Pipa Standart|BTG|aw, D\nFitting|Fitting|BX');
  assert.deepEqual(h.master.plant['Plant A'].item.split('\n'), ['Pipa Standart|Pipa D4||||D', 'Pipa Standart|Pipa Z|||', 'Fitting|Elbow||||Fittng Lokal']);
  const lama = gabungMaster(h.master, { Jenis_item: J.map(r => r.slice(0, 3)) }); // file tanpa kolom Sub kategori
  assert.equal(lama.berubah, false);
  // Sheet tanpa kolom Sub kategori: sub yang diatur di aplikasi tidak hilang
  const tab = { Jenis_item: J.map(r => r.slice(0, 3)) }, a = gabungMaster(m, tab, []);
  const b = gabungMaster({ ...a.master, sheet: ['Jenis_item'], jenisItem: h.master.jenisItem }, tab, a.nama);
  assert.equal(b.master.jenisItem, h.master.jenisItem);
});

test('ejaan Pipa Standar tetap masuk kelompok Pipa Standart', () => {
  const m = { plant: { 'Plant A': { item: '', warna: '', jenis: ['Pipa Standart'] } }, defect: 'x|y' };
  const h = gabungMaster(m, { Jenis_item: [['Jenis item', 'Kelompok', 'Satuan'], ['Pipa Standar', 'Pipa Standar', 'BTG'], ['Fitting', '', 'BX'], ['Lok', '', 'BTG']], Master: [['Jenis item', 'Nama Item'], ['Pipa Retail', 'Pipa A'], ['pipa standart', 'Pipa B']] });
  assert.equal(h.master.jenisItem, 'Pipa Standar|Pipa Standart|BTG\nFitting|Fitting|BX\nLok||BTG');
  assert.deepEqual(h.master.plant['Plant A'].item.split('\n').map(x => x.split('|')[0]), ['Pipa Standar', 'Pipa Standar']);
});

test('kelompok boleh huruf besar semua dan Sheet mengikutinya', () => {
  const m = { plant: { 'Plant A': { item: '', warna: '', jenis: ['PIPA PROJECT'] } }, defect: 'x|y', jenisItem: 'PIPA PROJECT|PIPA PROJECT|BTG|PE' };
  assert.deepEqual(daftarJenis(m)[0], ['PIPA PROJECT', 'PIPA PROJECT', 'BTG', 'PE']);
  const h = gabungMaster(m, { Jenis_item: [['Jenis item', 'Kelompok', 'Satuan', 'Sub kategori'], ['PIPA PROJECT', 'Pipa Project', 'BTG', 'PE']] });
  assert.deepEqual([h.master.jenisItem, h.berubah], ['PIPA PROJECT|PIPA PROJECT|BTG|PE', false]);
});

test('SPV mengubah rak, coretan, dan item bagiannya di plant sendiri', async t => {
  const bersih = await createApp({ databaseUrl: process.env.DATABASE_URL, redisUrl: process.env.REDIS_URL, adminPassword: 'rahasia-admin' });
  await bersih.pool.query('TRUNCATE photos, records, master, kv, config, passwords'); // tes sebelumnya mengganti sandi Admin
  await bersih.close();
  const app = await createApp({ databaseUrl: process.env.DATABASE_URL, redisUrl: process.env.REDIS_URL, adminPassword: 'rahasia-admin' });
  await new Promise(r => app.server.listen(0, r));
  t.after(() => app.close());
  const call = async (token, method, path, body) => {
    const res = await fetch(`http://localhost:${app.server.address().port}${path}`, { method, body: body && JSON.stringify(body), headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: res.status, body: await res.json() };
  };
  const masuk = async (nama, password) => (await call(null, 'POST', '/login', { nama, password })).body.token;
  const admin = await masuk('Admin', 'rahasia-admin');
  const item = 'PIPA A|Pipa 1|P1|1000|1,5\nFITTING|Elbow|F1|8075|3|LOKAL';
  const p = jenis => ({ pic: '', warna: 'Merah', rak: 'A1\nB1', item, jenis });
  const master = { plant: { 'Plant X': p(['PIPA A', 'FITTING']), 'Plant Y': p(['PIPA A', 'FITTING']) }, defect: 'Produksi|Basah', kategori: 'Produksi', jenisItem: 'PIPA A||BTG\nFITTING|FITTING|BX|LOKAL, IMPORT',
    users: 'Bos|SPV|Plant X|FITTING\nPic|PIC|Plant X|FITTING\nQa|SPV QA|Plant X' };
  await call(admin, 'PUT', '/master', { master, version: 0 });
  const token = {};
  for (const n of ['Bos', 'Pic', 'Qa']) { assert.equal((await call(admin, 'POST', '/password', { nama: n, password: '123' })).status, 200); token[n] = await masuk(n, '123'); }
  const kini = async () => (await call(admin, 'GET', '/master?segera=1')).body.master;

  const baru = structuredClone(master), x = baru.plant['Plant X'];
  x.rak = 'A1\nC1'; x.warna = 'Merah\nBiru';
  x.item = 'PIPA A|Pipa 1|P1|1000|1,5\nFITTING|Elbow 1|F1|9000|3|LOKAL\nFITTING|Tee|F2|5000|2|LOKAL';
  const ubah = bandingPlant(master, baru, 'Plant X');
  assert.deepEqual(ubah, { rak: { tambah: ['C1'], hapus: ['B1'] }, warna: { tambah: ['Biru'], hapus: [] }, item: [{ lama: 'elbow', isi: 'FITTING|Elbow 1|F1|9000|3|LOKAL' }, { isi: 'FITTING|Tee|F2|5000|2|LOKAL' }] });

  for (const n of ['Pic', 'Qa']) assert.equal((await call(token[n], 'PUT', '/master/plant', ubah)).status, 403);
  assert.equal((await call(admin, 'PUT', '/master/plant', ubah)).status, 403);
  assert.equal((await call(token.Bos, 'PUT', '/master', { master, version: 1 })).status, 403);
  // perubahan Admin di antaranya tidak tertimpa
  const a = await kini(); a.plant['Plant X'].rak += '\nZ9';
  await call(admin, 'PUT', '/master', { master: a, version: (await call(admin, 'GET', '/master?segera=1')).body.version });
  assert.deepEqual((await call(token.Bos, 'PUT', '/master/plant', ubah)).body.salah, []);
  let m = await kini();
  assert.equal(m.plant['Plant X'].rak, 'A1\nZ9\nC1');
  assert.equal(m.plant['Plant X'].warna, 'Merah\nBiru');
  assert.equal(m.plant['Plant Y'].rak, 'A1\nB1'); // plant lain tidak berubah
  for (const q of ['Plant X', 'Plant Y']) assert.equal(m.plant[q].item, x.item); // item satu daftar untuk semua plant
  assert.equal(m.users, master.users);
  // di luar bagian, angka salah, nama bentrok: dilewati
  const h = await call(token.Bos, 'PUT', '/master/plant', { item: [{ lama: 'Pipa 1', isi: 'PIPA A|Pipa 1|P1|1|1' }, { lama: 'pipa 1', isi: 'FITTING|Curi|F9|1|1' }, { isi: 'FITTING|Cap|F3|abc|1' }, { lama: 'tee', isi: 'FITTING|Elbow 1|F2|1|1' }, { isi: 'LAIN|Baru||1|1' }] });
  assert.equal(h.body.salah.length, 5);
  assert.deepEqual((await kini()).plant, m.plant);
  assert.equal((await call(token.Bos, 'PUT', '/master/plant', { item: 'x' })).status, 400);
  assert.equal(terapkanPlant(m, 'Plant X', bandingPlant(m, m, 'Plant X'), () => true).master.plant['Plant X'].item, m.plant['Plant X'].item);
});
