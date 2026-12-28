import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { type Plugin, type ResolvedConfig, build } from 'vite';

/** Files the service worker stores on install. MapLibre's worker is an .mjs: without it there is no offline map. Bigger or optional ones are cached when first used. */
const PRECACHE = /\.(html|js|mjs|css|woff2|svg|png|webmanifest)$/;

/**
 * Builds the service worker as one classic script at /sw.js after the app, and gives it the list of built
 * files with their content hashes as `__PRECACHE__`, and `__BUILD_ID__`, which changes with any of them.
 */
export function serviceWorker(options: { readonly entry: string }): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'marea-service-worker',
    apply: 'build',
    configResolved(c) {
      config = c;
    },
    async closeBundle(error?: Error) {
      if (error || config.build.ssr) return;
      const out = resolve(config.root, config.build.outDir);
      const files = (await readdir(out, { recursive: true, withFileTypes: true }))
        .filter((f) => f.isFile() && PRECACHE.test(f.name) && f.name !== 'sw.js')
        .map((f) => join(f.parentPath, f.name))
        .sort();
      const precache = await Promise.all(
        files.map(async (file) => ({
          url: `${config.base}${relative(out, file).split(sep).join('/')}`,
          revision: createHash('sha256')
            .update(await readFile(file))
            .digest('hex')
            .slice(0, 16),
        })),
      );
      const id = createHash('sha256').update(JSON.stringify(precache)).digest('hex').slice(0, 12);
      await build({
        configFile: false,
        base: config.base,
        root: config.root,
        logLevel: 'warn',
        publicDir: false,
        define: { __PRECACHE__: JSON.stringify(precache), __BUILD_ID__: JSON.stringify(id) },
        build: {
          outDir: out,
          emptyOutDir: false,
          target: 'es2023',
          lib: {
            entry: resolve(config.root, options.entry),
            formats: ['iife'],
            name: 'sw',
            fileName: () => 'sw.js',
          },
        },
      });
    },
  };
}
