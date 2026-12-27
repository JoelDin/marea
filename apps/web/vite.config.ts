import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { serviceWorker } from './vite-plugins/service-worker.ts';

export default defineConfig({
  plugins: [react(), serviceWorker({ entry: 'src/sw/sw.ts' })],
  worker: { format: 'es' },
  build: { target: 'es2023', sourcemap: true },
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:8787', '/tiles': 'http://127.0.0.1:8787' },
  },
});
