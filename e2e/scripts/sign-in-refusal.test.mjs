import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeRefusal } from './sign-in-refusal.mjs';

const json = { 'content-type': 'application/problem+json' };

test('a wrong password or a Google-only account says so, and how to fix it', () => {
  const text = describeRefusal({ status: 400, headers: json, body: JSON.stringify({ detail: 'Invalid email or password' }) });
  assert.match(text, /^HTTP 400: "Invalid email or password"/);
  assert.match(text, /Forgot password/);
});

test('a switched-off account says so', () => {
  assert.match(describeRefusal({ status: 400, headers: json, body: '{"detail":"Account is deactivated"}' }), /reactivate/);
});

test('a Cloudflare challenge is named, not taken for the app', () => {
  const text = describeRefusal({ status: 403, headers: { 'cf-mitigated': 'challenge', 'content-type': 'text/html' }, body: '<html>' });
  assert.match(text, /Cloudflare answered with a challenge page/);
});

test('an HTML page from Cloudflare without the challenge header is still named', () => {
  assert.match(describeRefusal({ status: 403, headers: { server: 'cloudflare', 'content-type': 'text/html; charset=UTF-8' }, body: '<html>' }), /Cloudflare/);
});

test('the rate limit is named', () => {
  assert.match(describeRefusal({ status: 429, headers: json, body: '{"detail":"Too many requests"}' }), /rate limit/);
});

test('any other non-app answer is called out', () => {
  assert.match(describeRefusal({ status: 502, headers: { 'content-type': 'text/html' }, body: '<html>Bad gateway</html>' }), /not the app's own error/);
});

test('another app message is passed on, cut to length', () => {
  const text = describeRefusal({ status: 401, headers: json, body: JSON.stringify({ detail: 'x'.repeat(500) }) });
  assert.equal(text, `HTTP 401: "${'x'.repeat(200)}"`);
});

import { describeFailedResponse, explainBounce } from './sign-in-refusal.mjs';

test('a failed answer is named by method, path and status, never the query', () => {
  const text = describeFailedResponse({ method: 'GET', url: 'https://app.example/cph/api/v1/auth/me?token=secret', status: 401 });
  assert.equal(text, 'GET /cph/api/v1/auth/me → 401');
});

test('a Cloudflare answer is marked', () => {
  assert.match(describeFailedResponse({ method: 'GET', url: 'https://app.example/cph/api/v1/x', status: 403,
    headers: { 'cf-mitigated': 'challenge' } }), /Cloudflare challenge/);
});

test('a bounce back to /login lists the pages and refused calls, and names lost cookies', () => {
  const text = explainBounce({ visited: ['/login', '/', '/login'], failed: ['GET /cph/api/v1/auth/me → 401'], shown: [] });
  assert.match(text, /Pages: \/login → \/ → \/login\./);
  assert.match(text, /did not keep the sign-in cookies/);
});

test('a page that never moved says so, with its message', () => {
  const text = explainBounce({ visited: ['/login'], failed: [], shown: ['Something went wrong '] });
  assert.match(text, /never left \/login/);
  assert.match(text, /No request was refused/);
  assert.match(text, /The page says: "Something went wrong"/);
});
