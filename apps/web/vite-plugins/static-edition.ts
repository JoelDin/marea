import { readdirSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { type Plugin, type UserConfig } from 'vite';
import { OPEN_HOSTS } from '../../edge/src/hosts.ts';

const ROOT = resolve(import.meta.dirname, '../../..');
const TILES = 'https://tiles.openfreemap.org https://www.ign.es';
/** The policy the server sends as a header (apps/server/src/http/respond.ts), plus the sources asked from here. */
const POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "worker-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  `connect-src 'self' ${TILES} ${OPEN_HOSTS.map((h) => `https://${h}`).join(' ')}`,
  `img-src 'self' data: blob: ${TILES}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

const siteFiles = (): string[] =>
  (['tiles', 'v1'] as const).flatMap((dir) =>
    readdirSync(join(ROOT, 'data', dir), { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => relative(join(ROOT, 'data'), join(f.parentPath, f.name)).split(sep).join('/'))
      .map((name) => (dir === 'v1' ? `data/${name}` : name)),
  );

/** Settings of the edition without a server. It lives in a folder of its site, GitHub Pages by default. */
export const staticConfig = (): UserConfig => {
  const node = resolve(ROOT, 'apps/edge/src/browser/node.ts');
  return {
    base: process.env['MAREA_BASE'] || '/marea/',
    build: { outDir: resolve(ROOT, 'apps/edge/dist'), emptyOutDir: true, sourcemap: false },
    define: { __SITE_FILES__: JSON.stringify(siteFiles()) },
    resolve: { alias: [{ find: /^node:(crypto|fs\/promises|path|zlib|net)$/, replacement: node }] },
  };
};

export function staticEdition(): Plugin {
  let out = '';
  let base = '/';
  return {
    name: 'marea-static-edition',
    apply: 'build',
    configResolved(c) {
      out = resolve(c.root, c.build.outDir);
      base = c.base;
    },
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY },
        injectTo: 'head-prepend',
      },
      { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
    ],
    // Before the service worker lists the files. The addresses of the manifest are the only ones Vite leaves.
    async writeBundle() {
      const file = join(out, 'marea.webmanifest');
      await writeFile(file, (await readFile(file, 'utf8')).replaceAll('": "/', `": "${base}`));
    },
  };
}
