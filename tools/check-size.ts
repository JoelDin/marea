/** Fails when a built file group is over its budget (docs/ARCHITECTURE.md, section 12.1). Run after the build. */
import { readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = join(import.meta.dirname, '../apps/web/dist');
const KB = 1000;
let html: string;
try {
  html = readFileSync(join(root, 'index.html'), 'utf8');
} catch {
  console.error('No build found. Run "npm run build" first.');
  process.exit(1);
}
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && extname(f.name) !== '.map')
  .map((f) => relative(root, join(f.parentPath, f.name)));
/** Fonts are already compressed. */
const weight = (file: string): number => {
  const bytes = readFileSync(join(root, file));
  return extname(file) === '.woff2' ? bytes.length : gzipSync(bytes, { level: 9 }).length;
};
const sum = (list: readonly string[]): number => list.reduce((a, f) => a + weight(f), 0);

/** Scripts named in the page: the entry, theme.js and everything the entry imports statically. */
const named = new Set([...html.matchAll(/(?:src|href)="\/([^"]+\.m?js)"/g)].map((m) => m[1]!));
const scripts = files.filter((f) => /\.m?js$/.test(f) && f !== 'sw.js');
const later = scripts.filter((f) => !named.has(f));
const mapWorker = later.filter((f) => /maplibre-gl-worker/.test(f));
const others = later.filter((f) => !mapWorker.includes(f));

const checks: readonly (readonly [name: string, bytes: number, limitKB: number])[] = [
  ['Scripts before the first answer', sum(scripts.filter((f) => named.has(f))), 130],
  ['Styles', sum(files.filter((f) => f.endsWith('.css'))), 20],
  ['Fonts', sum(files.filter((f) => f.endsWith('.woff2'))), 60],
  ['Service worker', sum(files.filter((f) => f === 'sw.js')), 10],
  ['Scripts loaded later, all together', sum(others), 420],
  ["MapLibre's worker", sum(mapWorker), 160],
];
let failed = false;
for (const [name, bytes, limit] of checks) {
  const over = bytes > limit * KB;
  failed ||= over;
  console.log(`${over ? 'OVER' : 'ok  '}  ${(bytes / KB).toFixed(1).padStart(6)} of ${limit} KB  ${name}`);
}
if (failed) process.exitCode = 1;
