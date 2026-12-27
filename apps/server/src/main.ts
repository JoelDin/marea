import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { type Meta, API, utcMs } from '@marea/shared';
import { readConfig } from './config.ts';

if (existsSync('.env')) process.loadEnvFile('.env');
const config = readConfig(process.env);

// Shell only: the data builder replaces this with the router in ./http/. See docs/ARCHITECTURE.md, section 3.
const server = createServer((req, res) => {
  if (req.method === 'GET' && req.url === API.meta()) {
    const meta: Meta = {
      version: '0.1.0',
      mode: config.MAREA_MODE,
      now: utcMs(Date.now()),
      fixedNow: null,
      budgetExhausted: false,
      basemapTiles: 'https://tiles.openfreemap.org/planet',
    };
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(meta));
    return;
  }
  void serveStatic(req.url ?? '/').then((file) => {
    if (req.method === 'GET' && file) {
      res.writeHead(200, { 'content-type': file.type }).end(file.body);
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: { code: 'notFound' } }));
  });
});

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};
async function serveStatic(url: string) {
  const root = resolve(import.meta.dirname, '../../web/dist');
  try {
    const path = decodeURIComponent(new URL(url, 'http://localhost').pathname);
    const file = resolve(root, `.${path === '/' ? '/index.html' : path}`);
    const type = TYPES[extname(file)];
    return file.startsWith(root + sep) && type ? { type, body: await readFile(file) } : null;
  } catch {
    return null;
  }
}

server.listen(config.PORT, config.HOST, () => {
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : config.PORT;
  console.log(`Marea on http://${config.HOST}:${port} (${config.MAREA_MODE})`);
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => server.close());
