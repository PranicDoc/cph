import type { Locale } from "date-fns";
import { hi, kn, ta, te } from "date-fns/locale";
import { useTranslation } from "react-i18next";

// date-fns has no Malayalam locale yet, so Malayalam dates keep English month names.
const DATE_LOCALES: Record<string, Locale | undefined> = { hi, kn, ta, te };

/** The date-fns locale for a language, or undefined for English (date-fns' default). */
export function dateLocaleFor(language: string): Locale | undefined {
  return DATE_LOCALES[language];
}

/** Month and day names in the reader's language, for date-fns' `format(date, pattern, { locale })`. */
export function useDateLocale(): Locale | undefined {
  const { i18n } = useTranslation();
  return dateLocaleFor(i18n.language);
}
