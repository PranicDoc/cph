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

const MAX_ITEMS = 8;

/** One failed answer the page got, as "METHOD /path → status", with who answered when it wasn't the app. */
export function describeFailedResponse({ method, url, status, headers = {} }) {
  const path = new URL(url).pathname; // never the query: it can hold tokens
  const from = headers['cf-mitigated'] === 'challenge' ? ' (Cloudflare challenge)'
    : /cloudflare/i.test(headers.server ?? '') && /text\/html/i.test(headers['content-type'] ?? '') ? ' (Cloudflare page)'
      : '';
  return `${method} ${path} → ${status}${from}`;
}

/**
 * Why the page is still on /login although the app accepted the sign-in.
 * @param {{ visited: string[], failed: string[], shown: string[] }} seen
 */
export function explainBounce({ visited = [], failed = [], shown = [] }) {
  const parts = ['the app accepted the sign-in, but the page is still on /login.'];
  parts.push(visited.length > 1 ? `Pages: ${visited.slice(-MAX_ITEMS).join(' → ')}.` : 'The page never left /login.');
  if (failed.length) parts.push(`Refused requests: ${failed.slice(0, MAX_ITEMS).join('; ')}.`);
  else parts.push('No request was refused.');
  const text = shown.map((s) => s.trim()).filter(Boolean).map((s) => s.slice(0, MAX_DETAIL));
  if (text.length) parts.push(`The page says: "${text.join('" / "')}".`);
  if (failed.some((f) => /Cloudflare/.test(f))) {
    parts.push('Cloudflare stopped the browser after the sign-in: allow GitHub-hosted runners through its bot protection.');
  } else if (failed.some((f) => /\/auth\/(me|refresh)\b.* → 401/.test(f))) {
    parts.push('The browser did not keep the sign-in cookies, so the next call was signed out.');
  }
  return parts.join(' ');
}
