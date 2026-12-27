// Server yang sama, dijalankan sebagai Supabase Edge Function bernama "api". Dibangun dengan: npm run edge
// Tidak ada sandi yang perlu diisi: SUPABASE_DB_URL disediakan Supabase, sandi Admin dibuat lewat tautan sekali pakai.
import schema from '../schema.sql';
import { createApp } from './app.js';

let app;
const siap = () => (app ??= createApp({
  databaseUrl: Deno.env.get('SUPABASE_DB_URL'), allowOrigin: Deno.env.get('ALLOW_ORIGIN') || 'https://eful92.github.io',
  migrate: 'sekali', poolSize: 2, schema,
}).catch(e => { app = null; throw e; }));

Deno.serve(async r => {
  const url = new URL(r.url);
  const isi = r.body ? Buffer.from(await r.arrayBuffer()) : null;
  const headers = Object.fromEntries(r.headers);
  delete headers['accept-encoding']; // kompresi diurus gateway
  const req = { method: r.method, url: url.pathname.replace(/^\/functions\/v1/, '') + url.search, headers, async *[Symbol.asyncIterator]() { if (isi?.length) yield isi; } };
  let status = 200, kepala = {}, keluar = null;
  const res = { writeHead(s, h) { status = s; kepala = h || {}; return res; }, end(b) { keluar = b ?? null; return res; } };
  try { await (await siap()).handle(req, res); }
  catch (e) {
    console.error(e);
    return Response.json({ error: 'Database belum siap. Coba lagi sebentar.' }, { status: 500, headers: { 'Access-Control-Allow-Origin': Deno.env.get('ALLOW_ORIGIN') || 'https://eful92.github.io' } });
  }
  return new Response(keluar, { status, headers: kepala });
});
