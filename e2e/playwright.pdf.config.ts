import { defineConfig } from '@playwright/test';

// The PDF generation journey (e2e/pdf). Kept out of the after-deploy suite (playwright.config.ts): on a live
// site it needs an existing unlocked case (E2E_PDF_CASE_ID), so that it never spends a credit.
// Run it with `npm run test:pdf`; see e2e/pdf/README.md.
export default defineConfig({
  testDir: './pdf',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  reporter: [['list'], ['json', { outputFile: 'playwright-report/pdf-results.json' }]],
  use: { baseURL: process.env.E2E_BASE_URL, trace: 'off', video: 'off', screenshot: 'off' },
});
