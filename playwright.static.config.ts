import { defineConfig, devices } from '@playwright/test';

/** The edition without a server, in its folder of a site of plain files: `npm run test:e2e:static`. */
const PORT = 8798;
export default defineConfig({
  testDir: 'e2e/static',
  workers: 2,
  fullyParallel: true,
  retries: 0,
  forbidOnly: Boolean(process.env['CI']),
  timeout: 45_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    ...devices['Pixel 7'],
    viewport: { width: 390, height: 844 },
    baseURL: `http://127.0.0.1:${PORT}/marea/`,
    trace: 'retain-on-failure',
    timezoneId: 'America/New_York',
    locale: 'es-ES',
  },
  webServer: {
    command: `npm run build:static && npx vite preview apps/web --mode static --port ${PORT} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/marea/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
