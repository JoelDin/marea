/** Builds the edition without a server in apps/edge/dist: `npm run build:static`. */
import { spawnSync } from 'node:child_process';
import { copyFile, cp, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'apps/edge/dist');
const built = spawnSync(
  process.execPath,
  [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--mode', 'static'],
  { cwd: join(root, 'apps/web'), stdio: 'inherit' },
);
if (built.status !== 0) process.exit(built.status ?? 1);

await cp(join(root, 'data/tiles'), join(out, 'tiles'), { recursive: true });
await cp(join(root, 'data/v1'), join(out, 'data/v1'), { recursive: true });
/** Every screen has an address, and a host of files needs a file for each. 404.html draws any other. */
for (const page of ['zonas', 'zonas/semana', 'comparar', 'capturas', 'ajustes', 'acerca', '404']) {
  const file = join(out, `${page}.html`);
  await mkdir(dirname(file), { recursive: true });
  await copyFile(join(out, 'index.html'), file);
}
console.log(`Built in ${out}`);
