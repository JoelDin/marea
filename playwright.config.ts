import { defineConfig, devices } from '@playwright/test';
import { type AppOptions } from './e2e/support/app.ts';

/** `E2E_BASE_URL` tests a server that is already running in mock mode, without building. */
const running = process.env['E2E_BASE_URL'];
const PORT = 8799;
const baseURL = running ?? `http://127.0.0.1:${PORT}`;

export default defineConfig<AppOptions>({
  testDir: 'e2e',
  // playwright.static.config.ts runs those.
  testIgnore: 'static/**',
  fullyParallel: true,
  // Each browser draws the map without a graphics card: more of them only wait for each other.
  workers: 2,
  // A test that passes the second time is a test that fails.
  retries: 0,
  forbidOnly: Boolean(process.env['CI']),
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL, trace: 'retain-on-failure', timezoneId: 'America/New_York', locale: 'es-ES' },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
    // The other two repeat only what depends on the size of the screen.
    {
      name: 'tablet',
      grep: /@layout/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 } },
    },
    {
      name: 'desktop',
      grep: /@layout/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  ...(running
    ? {}
    : {
        webServer: {
          command: 'npm run build && node apps/server/src/main.ts',
          url: `${baseURL}/api/v1/meta`,
          env: { PORT: String(PORT), MAREA_MODE: 'mock', MAREA_CACHE_DIR: '.cache/e2e' },
          reuseExistingServer: false,
          timeout: 120_000,
        },
      }),
});
