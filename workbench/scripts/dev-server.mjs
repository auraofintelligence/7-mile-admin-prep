// Local preview: the real Worker, the real migration, SQLite on disk. Not for production.
// Usage: AUTH_PEPPER=... BOOTSTRAP_KEY=... node scripts/dev-server.mjs [port]
import { createServer } from 'node:http';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createSqliteD1 } from '../tests/helpers/sqlite-d1.mjs';
import worker from '../worker/index.mjs';

const root = new URL('..', import.meta.url).pathname;
const file = process.env.DB_FILE || join(root, '.dev.sqlite');
const fresh = !existsSync(file);
const raw = new DatabaseSync(file);
if (fresh) for (const f of readdirSync(join(root, 'migrations')).filter(f => f.endsWith('.sql')).sort()) raw.exec(readFileSync(join(root, 'migrations', f), 'utf8'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };
const ASSETS = { fetch(req) {
  const p = normalize(decodeURIComponent(new URL(req.url).pathname)).replace(/^\/+/, '') || 'index.html';
  let f = join(root, 'public', p);
  if (!f.startsWith(join(root, 'public')) || !existsSync(f) || p.endsWith('/')) f = join(root, 'public', 'index.html');
  return new Response(readFileSync(f), { headers: { 'content-type': types[extname(f)] || 'application/octet-stream' } });
} };
const env = { DB: createSqliteD1(raw), ASSETS, AUTH_PEPPER: process.env.AUTH_PEPPER, BOOTSTRAP_KEY: process.env.BOOTSTRAP_KEY };
const port = Number(process.argv[2] || 8787);
createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const r = await worker.fetch(new Request('http://localhost:' + port + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }), env);
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, () => console.log('7 Mile Workbench on http://localhost:' + port));
