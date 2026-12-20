/**
 * The languages Healing Ark can show. English is the default and the fallback: any label a
 * language has not translated yet shows in English.
 *
 * To add a language: add it here, copy locales/en to locales/<code>, translate the values, and
 * run the tests (i18n.test.ts checks that every language has the same labels as English).
 */
export const LANGUAGES = [
  { code: "en", nativeName: "English", englishName: "English" },
  { code: "ta", nativeName: "தமிழ்", englishName: "Tamil" },
  { code: "hi", nativeName: "हिन्दी", englishName: "Hindi" },
  { code: "te", nativeName: "తెలుగు", englishName: "Telugu" },
  { code: "kn", nativeName: "ಕನ್ನಡ", englishName: "Kannada" },
  { code: "ml", nativeName: "മലയാളം", englishName: "Malayalam" },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]["code"];

export const DEFAULT_LANGUAGE: LanguageCode = "en";

/** Every group of labels. Each is one JSON file per language under locales/<code>/. */
export const NAMESPACES = ["common", "language", "nav", "auth", "dashboard", "patient"] as const;

export type Namespace = (typeof NAMESPACES)[number];

export function isLanguageCode(value: unknown): value is LanguageCode {
  return typeof value === "string" && LANGUAGES.some((l) => l.code === value);
}
