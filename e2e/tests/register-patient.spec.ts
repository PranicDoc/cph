import { test, expect, type Page } from '@playwright/test';
import { credentials, makePatient } from '../fixtures/test-data';
import { describeFailedResponse, describeRefusal, explainBounce } from '../scripts/sign-in-refusal.mjs';

// Radix selects and the multi-select trigger are both role combobox; the label sits in the same wrapper div.
const field = (page: Page, label: string) => page.locator('div')
  .filter({ has: page.locator('[data-slot="label"]', { hasText: label }) })
  .filter({ has: page.getByRole('combobox') }).last();

async function pick(page: Page, label: string, option: string) {
  await field(page, label).getByRole('combobox').click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  const path = testInfo.outputPath('failure.png');
  await page.screenshot({ path, fullPage: true, maskColor: '#000',
    mask: [page.getByPlaceholder('Enter your email'), page.getByText(process.env.E2E_USERNAME || '\u0000')] });
  await testInfo.attach('failure screenshot', { path, contentType: 'image/png' });
});

test('healer registers a patient and sees them in the list', async ({ page }, testInfo) => {
  const p = makePatient();
  // Read by reporters/cleanup.mjs: erased after a pass, named as kept after a failure.
  const record = (id?: string) => testInfo.attach('e2e-patient',
    { body: JSON.stringify({ name: `${p.firstName} ${p.lastName}`, id }), contentType: 'application/json' });
  await record();

  await test.step('sign in', async () => {
    const creds = credentials();
    // What the browser saw, so a failure says why without the screenshot. Paths and statuses only.
    const visited: string[] = [];
    const failed: string[] = [];
    const host = new URL(process.env.E2E_BASE_URL || 'http://localhost').host;
    page.on('framenavigated', f => { if (f === page.mainFrame()) visited.push(new URL(f.url()).pathname); });
    page.on('response', r => {
      if (r.status() >= 400 && new URL(r.url()).host === host) {
        failed.push(describeFailedResponse({ method: r.request().method(), url: r.url(), status: r.status(), headers: r.headers() }));
      }
    });
    await page.goto('/login');
    await page.getByPlaceholder('Enter your email').fill(creds.username);
    await page.getByPlaceholder('Enter your password').fill(creds.password);
    const consents = page.waitForResponse(r => r.url().includes('/api/v1/consents/outstanding'));
    const signIn = page.waitForResponse(r =>
      r.url().includes('/api/v1/auth/login') && r.request().method() === 'POST', { timeout: 20_000 }).catch(() => null);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const answer = await signIn;
    if (!answer) throw new Error('sign-in was refused: the page never sent the sign-in request');
    if (!answer.ok()) {
      // The log then says why (wrong account, Cloudflare, rate limit), without the screenshot.
      throw new Error(`sign-in was refused: ${describeRefusal({
        status: answer.status(), headers: answer.headers(), body: await answer.text().catch(() => '') })}`);
    }
    try {
      await expect(page).not.toHaveURL(/\/login/);
    } catch {
      const shown = await page.locator('form .text-danger, [role="alert"]').allInnerTexts().catch(() => []);
      throw new Error(`sign-in was refused: ${explainBounce({ visited, failed, shown })}`);
    }
    const res = await consents;
    expect(res.ok(), 'consent check failed: the healer is sent to /legal-center').toBe(true);
    expect(await res.json(), 'outstanding consents: the healer is sent to /legal-center').toEqual([]);
  });

  await test.step('open registration', async () => {
    await page.goto('/patients');
    await expect(page).toHaveURL(/\/patients$/);
    await page.getByRole('link', { name: 'New Patient' }).click();
    await expect(page).toHaveURL(/\/registration$/);
  });

  await test.step('submit registration', async () => {
    await page.getByPlaceholder('Enter first name').fill(p.firstName);
    await page.getByPlaceholder('Enter last name').fill(p.lastName);
    await page.getByPlaceholder('DD/MM/YYYY').fill(p.dob);
    await page.getByPlaceholder('+91 9876543210').fill(p.contact);
    await page.getByPlaceholder('patient@email.com').fill(p.email);
    await pick(page, 'Gender', p.gender);
    await page.getByRole('button', { name: 'Save & Next' }).click();

    await pick(page, 'General Health', p.generalHealth);
    await pick(page, 'Diet', p.diet);
    await pick(page, 'Exercise Frequency', p.exerciseFrequency);
    await field(page, 'Exercise Type').getByRole('combobox').click();
    await page.getByRole('option', { name: p.exercise, exact: true }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Save & Next' }).click();

    for (const name of [/got the consent from the patient/, /not meant to replace conventional medicine/,
      /release the person or organizations/, /testimonial/]) {
      await page.getByRole('checkbox', { name }).check();
    }
    const registered = page.waitForResponse(r =>
      r.url().includes('/api/v1/patients/register') && r.request().method() === 'POST');
    await page.getByRole('button', { name: /^(Complete Registration|Sign & continue)$/ }).click();
    const response = await registered;
    expect(response.ok(), 'registration was refused').toBe(true);
    await record((await response.json()).patientId);
  });

  await test.step('see patient in list', async () => {
    await expect(page).toHaveURL(/\/patients$/);
    await expect(page.getByRole('row').filter({ hasText: p.firstName }).filter({ hasText: p.lastName })).toBeVisible();
  });
});
