import i18n, { type BackendModule, type ReadCallback } from "i18next";
import { initReactI18next } from "react-i18next";
import { DEFAULT_LANGUAGE, NAMESPACES, isLanguageCode, type LanguageCode } from "./languages";
import { initialLanguage, writeLanguage } from "./storage";

export { LANGUAGES, DEFAULT_LANGUAGE, NAMESPACES, isLanguageCode } from "./languages";
export type { LanguageCode, Namespace } from "./languages";

type Messages = Record<string, unknown>;

// English ships with the app, so the first paint never waits for it and it is always there to
// fall back on. Every other language loads on its own, only when someone picks it.
const english = import.meta.glob<Messages>("./locales/en/*.json", { eager: true, import: "default" });
const others = import.meta.glob<Messages>(["./locales/*/*.json", "!./locales/en/*.json"], { import: "default" });

function englishResources(): Record<string, Messages> {
  const byNs: Record<string, Messages> = {};
  for (const [path, messages] of Object.entries(english)) {
    byNs[path.replace(/^.*\/(.+)\.json$/, "$1")] = messages;
  }
  return byNs;
}

const lazyLocales: BackendModule = {
  type: "backend",
  init() {},
  read(language: string, namespace: string, callback: ReadCallback) {
    const load = others[`./locales/${language}/${namespace}.json`];
    if (!load) {
      callback(null, {});
      return;
    }
    load().then(
      (messages) => callback(null, messages),
      (error) => callback(error as Error, false),
    );
  },
};

function applyToDocument(language: string) {
  document.documentElement.lang = language;
}

let started: Promise<unknown> | null = null;

/** Sets up translations with the language saved in this browser (English if none). Safe to call twice. */
export function initI18n(): Promise<unknown> {
  if (started) return started;
  const lng = initialLanguage();
  started = i18n
    .use(lazyLocales)
    .use(initReactI18next)
    .init({
      lng,
      fallbackLng: DEFAULT_LANGUAGE,
      ns: [...NAMESPACES],
      defaultNS: "common",
      resources: { en: englishResources() },
      partialBundledLanguages: true,
      // English is bundled, so with English nothing has to wait.
      initAsync: lng !== DEFAULT_LANGUAGE,
      interpolation: { escapeValue: false }, // React escapes text already
      returnNull: false,
      react: { useSuspense: false },
    });
  applyToDocument(lng);
  i18n.on("languageChanged", applyToDocument);
  return started;
}

/** Switches the whole app to a language and remembers it in this browser. */
export async function changeLanguage(code: LanguageCode): Promise<void> {
  writeLanguage(code);
  await i18n.changeLanguage(code);
}

export function currentLanguage(): LanguageCode {
  const lng = i18n.language;
  return isLanguageCode(lng) ? lng : DEFAULT_LANGUAGE;
}

export default i18n;
