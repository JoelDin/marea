/**
 * Asks for the official warnings, the tide tables and the satellite data with the services of the server, and
 * writes the copies that the edition without a server reads. Usage: node tools/publish-live.ts [folder]
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { utcMs } from '@marea/shared';
import { collectCopies } from '../apps/edge/src/collect.ts';
import { INDEX_NAME } from '../apps/edge/src/published.ts';

const root = resolve(import.meta.dirname, '..');
const out = resolve(process.argv[2] ?? join(root, 'apps/edge/dist/live'));
const { index, files } = await collectCopies({
  cacheDir: resolve(process.env['MAREA_CACHE_DIR'] || join(root, '.cache/live')),
  dataDir: join(root, 'data'),
  fetch: (url, init) => fetch(url, init),
  now: () => utcMs(Date.now()),
  log: (message) => console.warn(message),
});

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const [name, body] of files) await writeFile(join(out, name), body);
await writeFile(join(out, INDEX_NAME), JSON.stringify(index));

const warnings = index.copies['warnings/galicia'];
console.log(`${files.size} copies in ${out}`);
console.log(
  `warnings: ${warnings ? new Date(warnings.fetchedAt).toISOString() : 'none, and the app will say so'}`,
);
// A source that did not answer in time may still be holding a connection.
process.exit(0);
