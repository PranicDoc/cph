/**
 * What this build tells healers about itself. The Deploy workflow passes both values when it builds
 * the UI: the release version, and the healer notes on the GitHub releases since the last live one
 * (.github/scripts/release_news.py). No list is kept in the code or on the server; the next release
 * brings its own notes, or none.
 *
 * The browser remembers one thing per person, the last version they were told about, so that the
 * popup shows once.
 */
const keyFor = (userId: string) => `hl.release.${userId}`;

const releaseVersion = (): string => import.meta.env.VITE_RELEASE ?? "";

/** The notes, one per line of the popup. They arrive as percent-encoded JSON; anything else means none. */
export function releaseNotes(): string[] {
  try {
    const notes: unknown = JSON.parse(decodeURIComponent(import.meta.env.VITE_WHATS_NEW || "[]"));
    return Array.isArray(notes) ? notes.filter((note) => typeof note === "string") : [];
  } catch {
    return [];
  }
}

/** True when this release has notes and is newer than the last one the person was told about. */
export function hasReleaseNews(userId: string): boolean {
  const version = releaseVersion();
  if (!userId || !/^v\d/.test(version) || releaseNotes().length === 0) return false;
  try {
    const seen = localStorage.getItem(keyFor(userId));
    // Newer only: rolling back to an earlier release must not bring its old notes back.
    return !seen || version.localeCompare(seen, "en", { numeric: true }) > 0;
  } catch {
    // Without storage the popup would come back on every page load; don't show it at all.
    return false;
  }
}

export function markReleaseSeen(userId: string): void {
  try {
    if (releaseVersion()) localStorage.setItem(keyFor(userId), releaseVersion());
  } catch {
    // storage blocked: nothing to remember
  }
}
