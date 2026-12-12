import { defineConfig, devices } from '@playwright/test';

// Scenario tests drive the real application bundle in Chromium. The API is
// replaced by request routes in fake-api.ts: no backend, credentials or paid
// services are used. See e2e/README.md for ownership and how to run locally.
const port = Number(process.env.E2E_PORT ?? 5179);

export default defineConfig({
  testDir: '.',
  outputDir: '../test-results/e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['json', { outputFile: '../test-results/e2e/results.json' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    locale: 'ja-JP',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite --host 127.0.0.1 --port ${port} --strictPort`,
    cwd: '..',
    url: `http://127.0.0.1:${port}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { VITE_API_URL: '/api', VITE_USE_S3_STORAGE: 'false' },
  },
});
