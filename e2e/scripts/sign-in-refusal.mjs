// Says why the app refused the test's sign-in, from the answer to POST /api/v1/auth/login.
// Prints only the status and the app's own message (or the kind of page that answered), never a credential.

const MAX_DETAIL = 200;

/**
 * @param {{ status: number, headers: Record<string, string>, body: string }} answer
 * @returns {string}
 */
export function describeRefusal({ status, headers = {}, body = '' }) {
  const header = (name) => headers[name] ?? headers[name.toLowerCase()] ?? '';
  const type = header('content-type');

  if (header('cf-mitigated') === 'challenge' || /cloudflare/i.test(header('server')) && /text\/html/i.test(type)) {
    return `HTTP ${status}: Cloudflare answered with a challenge page, so the request never reached the app. `
      + 'Allow GitHub-hosted runners (or this job) through Cloudflare\'s bot protection.';
  }
  if (status === 429) {
    return `HTTP ${status}: the app's sign-in rate limit refused the runner. Wait a minute and run the job again.`;
  }

  let detail = '';
  if (/json/i.test(type)) {
    try {
      const data = JSON.parse(body);
      detail = [data?.detail, data?.message, data?.error].find((v) => typeof v === 'string' && v.trim()) ?? '';
    } catch {
      // not JSON after all: fall through
    }
  }
  if (!detail) {
    return `HTTP ${status}: the answer (${type || 'no content type'}) was not the app's own error, `
      + 'so something in front of the app refused it.';
  }
  detail = detail.trim().slice(0, MAX_DETAIL);
  if (/invalid email or password/i.test(detail)) {
    return `HTTP ${status}: "${detail}". E2E_USERNAME and E2E_PASSWORD don't match an account that has a password. `
      + 'An account that only signs in with Google has none: set one with "Forgot password" on the sign-in page, '
      + 'then put that password in E2E_PASSWORD. The email is matched exactly, capitals included.';
  }
  if (/deactivated/i.test(detail)) {
    return `HTTP ${status}: "${detail}". The test account is switched off: reactivate it in the admin app.`;
  }
  return `HTTP ${status}: "${detail}"`;
}
