import { defineConfig, devices } from '@playwright/test';

// Live data: one attempt per run (a retry would register a second patient), no traces, video or screenshots.
export default defineConfig({
  testDir: './tests',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  fullyParallel: false,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [['list'], ['github'], ['json', { outputFile: 'playwright-report/results.json' }], ['./reporters/cleanup.mjs']],
  use: { baseURL: process.env.E2E_BASE_URL, trace: 'off', video: 'off', screenshot: 'off' },
  // 1280 px wide: shows the patients table (hidden md:block), not the mobile cards.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
