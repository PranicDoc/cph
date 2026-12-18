import { DEFAULT_LANGUAGE, isLanguageCode, type LanguageCode } from "./languages";

/** The language this browser shows. Kept in local storage, like the theme. */
export const LANGUAGE_KEY = "hl.lang";
/** Set once a signed-in person has answered the first-login language question in this browser. */
export const LANGUAGE_ASKED_PREFIX = "hl.lang.asked.";

export function readLanguage(): LanguageCode | null {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    return isLanguageCode(saved) ? saved : null;
  } catch {
    return null;
  }
}

export function initialLanguage(): LanguageCode {
  return readLanguage() ?? DEFAULT_LANGUAGE;
}

export function writeLanguage(code: LanguageCode): void {
  try {
    localStorage.setItem(LANGUAGE_KEY, code);
  } catch {
    // storage blocked: the language still applies until the page reloads
  }
}

export function hasAnsweredLanguage(userId: string): boolean {
  try {
    return localStorage.getItem(LANGUAGE_ASKED_PREFIX + userId) === "1";
  } catch {
    // Without storage the question would come back on every page; don't ask at all.
    return true;
  }
}

export function markLanguageAnswered(userId: string): void {
  try {
    localStorage.setItem(LANGUAGE_ASKED_PREFIX + userId, "1");
  } catch {
    // storage blocked: nothing to remember
  }
}
