/**
 * What healers should hear about the release that is live: whats-new.json, which the "Tell healers"
 * workflow puts next to the app's pages (.github/scripts/tell_healers.py). No list is kept in the code
 * or the database, and without that file there is nothing to tell.
 *
 * The browser remembers one thing per person, the last version they were told about, so that the
 * popup shows once.
 */
export interface ReleaseNews {
  version: string;
  notes: string[];
}

const keyFor = (userId: string) => `hl.release.${userId}`;

export async function fetchReleaseNews(): Promise<ReleaseNews | null> {
  try {
    // Without the file the server answers with the app's page, which isn't JSON.
    const response = await fetch("/whats-new.json", { cache: "no-store", signal: AbortSignal.timeout(4000) });
    const { version, notes } = (await response.json()) as ReleaseNews;
    return /^v\d/.test(version) && Array.isArray(notes) && notes.length > 0 ? { version, notes } : null;
  } catch {
    return null;
  }
}

/** True when this version is newer than the last one the person was told about. */
export function isNewRelease(userId: string, version: string): boolean {
  try {
    const seen = localStorage.getItem(keyFor(userId));
    return !seen || version.localeCompare(seen, "en", { numeric: true }) > 0;
  } catch {
    // Without storage the popup would come back on every page load; don't show it at all.
    return false;
  }
}

export function markReleaseSeen(userId: string, version: string): void {
  try {
    localStorage.setItem(keyFor(userId), version);
  } catch {
    // storage blocked: nothing to remember
  }
}

/** For someone new to this browser: what is live now is not news to them. */
export async function skipCurrentRelease(userId: string): Promise<void> {
  const news = await fetchReleaseNews();
  if (news) markReleaseSeen(userId, news.version);
}
