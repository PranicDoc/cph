// After a fully passing run, erases the patient the run registered (docs/adr/0002-e2e-test-data-delete-endpoint.md);
// after anything else, keeps it for investigation. Never prints or writes a token, a credential or an endpoint.
import { writeFileSync } from 'node:fs';

const REQUEST_TIMEOUT_MS = 20_000;

const label = (p) => (p.id ? `${p.name} (${p.id})` : p.name);

export default class CleanupReporter {
  constructor({ fetch = globalThis.fetch, log = console.log, env = process.env } = {}) {
    this.fetch = fetch;
    this.log = log;
    this.env = env;
    this.patients = new Map(); // name -> id, once registered
    this.testsRun = 0;
  }

  printsToStdio() {
    return false;
  }

  // The test attaches the planned name, then the id the app gave back.
  onTestEnd(test, result) {
    this.testsRun += 1;
    for (const attachment of result.attachments) {
      if (attachment.name !== 'e2e-patient') continue;
      const { name, id } = JSON.parse(attachment.body.toString('utf8'));
      this.patients.set(name, id ?? this.patients.get(name));
    }
  }

  async onEnd(result) {
    if (this.testsRun === 0) return undefined;
    const patients = [...this.patients].map(([name, id]) => ({ name, id }));
    if (result.status !== 'passed') {
      for (const patient of patients) this.log(`Test data kept for investigation: ${label(patient)}`);
      this.save({ patients, cleanup: 'kept' });
      return undefined;
    }
    try {
      await this.erase(patients);
    } catch (error) {
      const detail = error.detail ?? 'unexpected error';
      this.log(`::error::Deleting this run's test data failed (${detail}): ${patients.map((p) => p.name).join(', ')}`);
      this.save({ patients, cleanup: 'failed', detail });
      return { status: 'failed' };
    }
    this.save({ patients, cleanup: 'deleted' });
    return undefined;
  }

  async erase(patients) {
    if (patients.length === 0 || patients.some((p) => !p.id)) throw failure('no patient id was recorded');
    const signedIn = await this.call('sign in', '/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: this.env.E2E_USERNAME, password: this.env.E2E_PASSWORD }),
    });
    const cookie = signedIn.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => c.startsWith('accessToken='));
    if (!cookie) throw failure('sign in: no session');
    const issued = await this.call('token request', '/api/v1/internal/e2e/token',
      { method: 'POST', headers: { Cookie: cookie } });
    const { token } = await issued.json();
    for (const patient of patients) {
      await this.call('delete', `/api/v1/internal/e2e/patients/${patient.id}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      this.log(`Deleted this run's test data: ${label(patient)}`);
    }
  }

  // Only the step and the status or error class leave here: a fetch error's message can hold the address.
  async call(step, path, init) {
    let response;
    try {
      response = await this.fetch(`${this.env.E2E_BASE_URL}/cph${path}`,
        { ...init, redirect: 'error', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (error) {
      throw failure(`${step}: ${error.name}`);
    }
    if (!response.ok) throw failure(`${step}: ${response.status}`);
    return response;
  }

  save(state) {
    if (this.env.E2E_STATE_FILE) writeFileSync(this.env.E2E_STATE_FILE, JSON.stringify(state));
  }
}

const failure = (detail) => Object.assign(new Error(detail), { detail });
