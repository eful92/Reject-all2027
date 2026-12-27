// Membuat supabase/functions/api/index.js dari server/src. Redis tidak dipakai di Edge, jadi diganti kosong.
import { readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
const umum = { format: 'esm', target: 'es2022', charset: 'utf8', minifySyntax: true, minifyWhitespace: true, legalComments: 'none' };
await build({ ...umum, entryPoints: ['server/src/master.js', 'server/src/sheet.js', 'server/src/store.js'], outdir: 'supabase/functions/api' });
await writeFile('supabase/functions/api/schema.js', 'export default ' + JSON.stringify(await readFile('server/schema.sql', 'utf8')) + ';\n');
await build({
  ...umum, entryPoints: ['server/src/edge.js'], outfile: 'supabase/functions/api/index.js', bundle: true, platform: 'neutral', external: ['node:*', 'npm:*'],
  plugins: [{ name: 'edge', setup(b) {
    b.onResolve({ filter: /schema\.sql$/ }, () => ({ path: './schema.js', external: true }));
    b.onResolve({ filter: /^\.\/(master|sheet|store)\.js$/ }, a => ({ path: a.path, external: true }));
    b.onResolve({ filter: /^pg$/ }, () => ({ path: 'npm:pg@8.13.1', external: true }));
    b.onResolve({ filter: /^redis$/ }, () => ({ path: 'redis', namespace: 'kosong' }));
    b.onLoad({ filter: /.*/, namespace: 'kosong' }, () => ({ contents: 'export const createClient = () => { throw new Error("Redis tidak dipakai") };' }));
  } }],
  banner: { js: 'import { Buffer } from "node:buffer"; import process from "node:process";' },
});
