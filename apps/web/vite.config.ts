import react from '@vitejs/plugin-react';
import { defineConfig, mergeConfig } from 'vite';
import { serviceWorker } from './vite-plugins/service-worker.ts';
import { staticConfig, staticEdition } from './vite-plugins/static-edition.ts';

const withServer = defineConfig({
  plugins: [react(), serviceWorker({ entry: 'src/sw/sw.ts' })],
  worker: { format: 'es' },
  build: { target: 'es2023', sourcemap: 'hidden' },
  server: {
    port: 5173,
    strictPort: true,
    proxy: Object.fromEntries(
      ['/api', '/tiles', '/data', '/basemap'].map((path) => [path, 'http://127.0.0.1:8787']),
    ),
  },
});

/** `--mode static` builds the edition without a server. The usual one is not affected by anything in it. */
export default defineConfig(({ mode }) =>
  mode === 'static'
    ? mergeConfig({ ...withServer, plugins: [staticEdition(), ...withServer.plugins!] }, staticConfig())
    : withServer,
);
