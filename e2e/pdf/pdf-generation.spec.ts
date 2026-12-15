import { test, expect, type APIRequestContext, type APIResponse, type TestInfo } from '@playwright/test';
import { credentials } from '../fixtures/test-data';

// A healer asks for a case PDF and gets it: generate-PDF answers 202, the pdf-ready event reaches the
// browser's event stream, the PDF shows in the PDF list and downloads. Works on every PDF_JOB_TRANSPORT
// (db, kafka, rest), since it only uses the public API. Every call is timed; the timings are printed at the
// end and attached to the report as "timings".
//
// Credits: on a live site the test only uses E2E_PDF_CASE_ID, a case the test healer has already unlocked,
// whose PDFs are free. It creates and unlocks a case of its own (which spends one credit) only against a
// local cph (localhost or 127.0.0.1). See e2e/pdf/README.md.

const api = (path: string) => `/cph/api/v1${path}`;
const READY_TIMEOUT_MS = 60_000;

type Timing = { step: string; status: number | string; ms: number };
const timings: Timing[] = [];

async function timed(step: string, call: () => Promise<APIResponse>): Promise<APIResponse> {
  const started = performance.now();
  const response = await call();
  timings.push({ step, status: response.status(), ms: Math.round(performance.now() - started) });
  return response;
}

const isLocal = (base: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(base);

// The access cookie from the sign-in answer, for the event stream (opened with fetch, not Playwright).
function cookieHeader(response: APIResponse): string {
  return response.headersArray()
    .filter((h) => h.name.toLowerCase() === 'set-cookie')
    .map((h) => h.value.split(';')[0])
    .join('; ');
}

// Opens /events/stream and resolves with the first pdf-ready or pdf-failed event for this job.
function waitForPdfEvent(base: string, cookie: string, jobId: () => string | undefined, signal: AbortSignal) {
  return new Promise<{ event: string; data: { jobId?: string; caseId?: string } }>((resolve, reject) => {
    fetch(`${base}${api('/events/stream')}`, { headers: { Cookie: cookie, Accept: 'text/event-stream' }, signal })
      .then(async (res) => {
        if (!res.ok || !res.body) throw new Error(`event stream answered ${res.status}`);
        const decoder = new TextDecoder();
        let buffer = '';
        for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
          buffer += decoder.decode(chunk, { stream: true });
          let end;
          while ((end = buffer.indexOf('\n\n')) >= 0) {
            const block = buffer.slice(0, end);
            buffer = buffer.slice(end + 2);
            const event = /^event:\s*(.+)$/m.exec(block)?.[1]?.trim();
            const raw = /^data:\s*(.+)$/m.exec(block)?.[1];
            if (!event || !raw || !['pdf-ready', 'pdf-failed'].includes(event)) continue;
            const data = JSON.parse(raw);
            if (data.jobId && data.jobId === jobId()) return resolve({ event, data });
          }
        }
      })
      .catch((error) => { if (!signal.aborted) reject(error); });
  });
}

async function json(response: APIResponse) {
  return response.json().catch(() => ({}));
}

// A test case of the test healer's own: made-up patient, case, unlock. Local cph only.
async function createUnlockedCase(request: APIRequestContext): Promise<string> {
  const suffix = `local-${Date.now()}`;
  const lastName = `Patient-${suffix}`;
  const patient = await timed('create patient', () => request.post(api('/patients'), { data: {
    firstName: 'E2E', lastName, dob: '1990-01-01', gender: 'F', maritalStatus: 'SINGLE',
    email: 'e2e.patient@example.com', contact: '+910000000000',
  } }));
  expect(patient.status(), `create patient: ${JSON.stringify(await json(patient))}`).toBe(201);
  const patientId = (await patient.json()).id;

  const created = await timed('create case', () => request.post(api('/cases'), { data: {
    patientId,
    declaration: { patientConsent: true, healerDeclaration: true, patientSignature: `E2E ${lastName}`,
      healerSignature: 'E2E', signedAt: new Date().toISOString() },
  } }));
  expect(created.status(), `create case: ${JSON.stringify(await json(created))}`).toBe(201);
  const caseId = (await created.json()).id;

  const unlocked = await timed('unlock case (1 credit)', () => request.post(api(`/cases/${caseId}/unlock`)));
  expect(unlocked.status(), `unlock: ${JSON.stringify(await json(unlocked))}`).toBe(200);
  return caseId;
}

test.afterAll(async ({}, testInfo: TestInfo) => {
  if (timings.length === 0) return;
  const width = Math.max(...timings.map((t) => t.step.length));
  console.log('\nTimings\n' + timings
    .map((t) => `  ${t.step.padEnd(width)}  ${String(t.status).padEnd(9)} ${String(t.ms).padStart(6)} ms`).join('\n'));
  await testInfo.attach('timings', { body: JSON.stringify(timings, null, 2), contentType: 'application/json' });
});

test('healer generates a case PDF and gets it', async ({ request, baseURL }) => {
  const base = (baseURL || '').replace(/\/$/, '');
  expect(base, 'E2E_BASE_URL is not set').not.toBe('');
  const givenCase = process.env.E2E_PDF_CASE_ID;
  expect(givenCase || isLocal(base),
    'E2E_PDF_CASE_ID is required on a live site (an unlocked case of the test healer), so that no credit is spent')
    .toBeTruthy();

  let cookie = '';
  await test.step('sign in', async () => {
    const creds = credentials();
    const res = await timed('sign in', () => request.post(api('/auth/login'),
      { data: { email: creds.username, password: creds.password } }));
    expect(res.ok(), 'sign-in was refused').toBe(true);
    cookie = cookieHeader(res);
    expect(cookie, 'sign-in set no session cookie').toContain('=');
  });

  const caseId = givenCase || await test.step('create and unlock a test case', () => createUnlockedCase(request));

  // Open the event stream first, as the browser does, so the pdf-ready event cannot be missed.
  let jobId: string | undefined;
  const stop = new AbortController();
  const eventArrived = waitForPdfEvent(base, cookie, () => jobId, stop.signal);
  eventArrived.catch(() => undefined);
  await new Promise((r) => setTimeout(r, 500));

  try {
    let requestedAt = 0;
    await test.step('request the PDF', async () => {
      requestedAt = performance.now();
      const res = await timed('generate PDF', () =>
        request.post(api(`/cases/generate-pdf?healingCaseId=${caseId}`)));
      const body = await json(res);
      expect(res.status(), `generate PDF: ${JSON.stringify(body)}`).toBe(202);
      jobId = body.data?.jobId;
      expect(jobId, 'generate PDF returned no job id').toBeTruthy();
    });

    await test.step('get the pdf-ready event', async () => {
      const outcome = await Promise.race([
        eventArrived,
        new Promise<null>((r) => setTimeout(() => r(null), READY_TIMEOUT_MS)),
      ]);
      const ms = Math.round(performance.now() - requestedAt);
      timings.push({ step: 'PDF request to pdf-ready event', status: outcome?.event ?? 'none', ms });
      expect(outcome, `no pdf-ready event within ${READY_TIMEOUT_MS / 1000}s`).not.toBeNull();
      expect(outcome!.event, 'the PDF job failed (pdf-failed event)').toBe('pdf-ready');
      expect(outcome!.data.caseId).toBe(caseId);
    });
  } finally {
    stop.abort();
  }

  let fileUrl = '';
  await test.step('see the PDF in the PDF list', async () => {
    const res = await timed('list PDFs', () => request.get(api('/cases/pdfs?limit=20')));
    expect(res.ok()).toBe(true);
    const items: { healingCaseId: string; fileUrl: string }[] = (await res.json()).data?.content ?? [];
    const item = items.find((i) => i.healingCaseId === caseId);
    expect(item, 'the case is not in the PDF list').toBeTruthy();
    fileUrl = item!.fileUrl;
    expect(fileUrl).toContain(jobId!);
  });

  await test.step('download the PDF', async () => {
    const file = encodeURIComponent(fileUrl);
    const streamed = await timed('download PDF (stream)', () =>
      request.get(api(`/cases/download?fileUrl=${file}&stream=true`)));
    expect(streamed.status()).toBe(200);
    const bytes = await streamed.body();
    expect(bytes.subarray(0, 5).toString('latin1'), 'the download is not a PDF').toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(1_000);

    const link = await timed('download link', () =>
      request.get(api(`/cases/download?fileUrl=${file}&stream=false`)));
    expect(link.status()).toBe(200);
    expect((await link.json()).data?.url, 'no download link').toMatch(/^https?:\/\//);
  });
});

test('the PDF report webhook refuses calls without the internal key', async ({ request }) => {
  // pdfWorker reports results here with X-Internal-Key. Without it (or with a wrong one) cph must refuse,
  // before reading the body. The job id is made up; nothing is changed.
  const path = api('/internal/pdf-jobs/H-E2E-NO-SUCH-JOB/completed');
  const missing = await timed('webhook without key', () => request.post(path, { data: {} }));
  expect([401, 403, 404]).toContain(missing.status());
  const wrong = await timed('webhook with wrong key', () =>
    request.post(path, { data: {}, headers: { 'X-Internal-Key': 'e2e-wrong-key' } }));
  expect([401, 403, 404]).toContain(wrong.status());
});
