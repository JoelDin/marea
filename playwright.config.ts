import { defineConfig, devices } from '@playwright/test';

const PORT = 8799;
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure', timezoneId: 'America/New_York' },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
    { name: 'tablet', use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 } } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: 'npm run build && node apps/server/src/main.ts',
    url: `http://127.0.0.1:${PORT}/api/v1/meta`,
    env: { PORT: String(PORT), MAREA_MODE: 'mock', MAREA_CACHE_DIR: '.cache/e2e' },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
