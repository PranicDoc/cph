import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import CleanupReporter from './cleanup.mjs';

const PATIENT = { name: 'E2E Patient-9-1', id: '11111111-2222-4333-8444-555555555555' };
const TOKEN = 'header.cleanup-token.signature';

// A stand-in for the target app: records each call and answers from `answers`.
function app(answers = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    const path = new URL(url).pathname;
    const step = path.endsWith('/auth/login') ? 'login' : path.endsWith('/e2e/token') ? 'token' : 'delete';
    calls.push({ step, method: init.method, path, headers: init.headers, body: init.body });
    const answer = answers[step] ?? { login: 200, token: 200, delete: 204 }[step];
    if (answer instanceof Error) throw answer;
    return {
      ok: answer < 300,
      status: answer,
      headers: { getSetCookie: () => ['refreshToken=r; HttpOnly', 'accessToken=sign-in; Path=/; HttpOnly'] },
      json: async () => ({ token: TOKEN, expiresInSeconds: 300 }),
    };
  };
  return { calls, fetch };
}

async function run({ status = 'passed', patients = [PATIENT], answers, tests = 1 } = {}) {
  const target = app(answers);
  const lines = [];
  const stateFile = join(mkdtempSync(join(tmpdir(), 'e2e-')), 'state.json');
  const reporter = new CleanupReporter({
    fetch: target.fetch,
    log: (line) => lines.push(line),
    env: { E2E_BASE_URL: 'https://app.example', E2E_USERNAME: 'healer@example.com', E2E_PASSWORD: 'pw-secret', E2E_STATE_FILE: stateFile },
  });
  for (let i = 0; i < tests; i++) {
    reporter.onTestEnd({}, {
      attachments: patients.flatMap((p) => [{ name: p.name }, p].map((body) => (
        { name: 'e2e-patient', body: Buffer.from(JSON.stringify(body.id ? body : { name: p.name })) }))),
    });
  }
  const result = await reporter.onEnd({ status });
  return { calls: target.calls, log: lines.join('\n'), result, state: () => readFileSync(stateFile, 'utf8') };
}

test('after a pass it signs in, asks for a token and deletes that patient by id', async () => {
  const { calls, log, result, state } = await run();

  assert.deepEqual(calls.map((c) => [c.method, c.path]), [
    ['POST', '/cph/api/v1/auth/login'],
    ['POST', '/cph/api/v1/internal/e2e/token'],
    ['DELETE', `/cph/api/v1/internal/e2e/patients/${PATIENT.id}`],
  ]);
  assert.deepEqual(JSON.parse(calls[0].body), { email: 'healer@example.com', password: 'pw-secret' });
  assert.equal(calls[1].headers.Cookie, 'accessToken=sign-in');
  assert.equal(calls[2].headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(log, `Deleted this run's test data: ${PATIENT.name} (${PATIENT.id})`);
  assert.equal(result, undefined);
  assert.equal(JSON.parse(state()).cleanup, 'deleted');
});

for (const status of ['failed', 'timedout', 'interrupted']) {
  test(`a run that ${status} makes no request and keeps the data`, async () => {
    const { calls, log, result, state } = await run({ status });

    assert.equal(calls.length, 0);
    assert.equal(log, `Test data kept for investigation: ${PATIENT.name} (${PATIENT.id})`);
    assert.equal(result, undefined);
    assert.equal(JSON.parse(state()).cleanup, 'kept');
  });
}

test('a failed run that never registered names the planned patient', async () => {
  const { log } = await run({ status: 'failed', patients: [{ name: PATIENT.name }] });

  assert.equal(log, `Test data kept for investigation: ${PATIENT.name}`);
});

test('a listing or an empty run does nothing', async () => {
  const { calls, log, result } = await run({ tests: 0, patients: [] });

  assert.equal(calls.length, 0);
  assert.equal(log, '');
  assert.equal(result, undefined);
});

for (const [name, answers, expected] of [
  ['the sign-in is refused', { login: 401 }, 'sign in: 401'],
  ['the token is refused', { token: 404 }, 'token request: 404'],
  ['the delete is refused', { delete: 404 }, 'delete: 404'],
  ['the app is unreachable', { delete: new TypeError('fetch failed https://app.example/secret') }, 'delete: TypeError'],
]) {
  test(`the run fails when ${name}`, async () => {
    const { log, result, state } = await run({ answers });

    assert.equal(log, `::error::Deleting this run's test data failed (${expected}): ${PATIENT.name}`);
    assert.deepEqual(result, { status: 'failed' });
    assert.deepEqual(JSON.parse(state()), { patients: [PATIENT], cleanup: 'failed', detail: expected });
  });
}

test('a pass with no recorded patient id fails', async () => {
  const { calls, result, log } = await run({ patients: [{ name: PATIENT.name }] });

  assert.equal(calls.length, 0);
  assert.deepEqual(result, { status: 'failed' });
  assert.match(log, /no patient id was recorded/);
});

test('no token, password or endpoint reaches the log or the state file', async () => {
  for (const answers of [{}, { delete: 500 }]) {
    const { log, state } = await run({ answers });

    for (const secret of [TOKEN, 'pw-secret', 'healer@example.com', 'sign-in;', '/internal/']) {
      assert.ok(!log.includes(secret), `log holds ${secret}`);
      assert.ok(!state().includes(secret), `state holds ${secret}`);
    }
  }
});
