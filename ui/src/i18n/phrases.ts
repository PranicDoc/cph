import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { FieldConfig, FormSchema } from "@/components/DynamicFormEngine";

/**
 * Phrase books: label files whose keys are the English text itself, for screens whose labels are
 * built from shared schemas and rule messages (the patient's sign-up, health details and feedback).
 * The English file maps each phrase to itself, so the tests can check every language has them all.
 *
 * `tr("Back")` gives the phrase in the reader's language, or the English when it is not in the book.
 * A phrase with a {{name}} in the book also matches the English with any text in that place, so a
 * rule's message such as `Enter how long you have had "Headache"` is translated with its problem kept.
 */
export const PHRASE_NAMESPACE = "patient";

const NO_SEPARATORS = { keySeparator: false, nsSeparator: false } as const;

type Pattern = { key: string; regex: RegExp; names: string[] };
let patternCache: { bundle: unknown; patterns: Pattern[] } | null = null;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function patternsFor(bundle: Record<string, string>): Pattern[] {
  if (patternCache?.bundle === bundle) return patternCache.patterns;
  const patterns: Pattern[] = [];
  for (const key of Object.keys(bundle)) {
    const names = [...key.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]);
    if (names.length === 0) continue;
    const source = key
      .split(/{{\s*\w+\s*}}/)
      .map(escape)
      .join("(.+?)");
    patterns.push({ key, regex: new RegExp(`^${source}$`, "s"), names });
  }
  // The most specific first: "Problem {{n}} of {{total}}" before "Problem {{n}}", which would match it too.
  const literal = (key: string) => key.replace(/{{\s*\w+\s*}}/g, "").length;
  patterns.sort((a, b) => literal(b.key) - literal(a.key));
  patternCache = { bundle, patterns };
  return patterns;
}

/** The phrase in the language `t` speaks, or the English when the book does not have it. */
export function translatePhrase(t: TFunction, english: Record<string, string> | undefined, text: string): string {
  if (!english || !text) return text;
  if (Object.prototype.hasOwnProperty.call(english, text)) {
    return t(text, { ...NO_SEPARATORS, ns: PHRASE_NAMESPACE, defaultValue: text });
  }
  for (const { key, regex, names } of patternsFor(english)) {
    const match = regex.exec(text);
    if (!match) continue;
    const values = Object.fromEntries(names.map((name, i) => [name, match[i + 1]]));
    return t(key, { ...NO_SEPARATORS, ns: PHRASE_NAMESPACE, defaultValue: text, ...values });
  }
  return text;
}

/** `tr(text)`: the phrase in the reader's language. Re-renders when the language changes. */
export function usePhrase(): (text: string) => string {
  const { t, i18n } = useTranslation(PHRASE_NAMESPACE);
  // The English book lists every phrase; it ships with the app, so it is always there.
  const english = i18n.getResourceBundle("en", PHRASE_NAMESPACE) as Record<string, string> | undefined;
  // i18n.language is in the deps so a new language gives a new function and the screen re-draws.
  return useCallback((text: string) => translatePhrase(t, english, text), [t, english, i18n.language]); // eslint-disable-line react-hooks/exhaustive-deps
}

const maybe = (tr: (text: string) => string, text: string | undefined) => (text === undefined ? undefined : tr(text));

function localizeField(field: FieldConfig, tr: (text: string) => string): FieldConfig {
  const { getOptionLabel, validate, softLimit, editableFields } = field;
  return {
    ...field,
    label: tr(field.label),
    helpText: maybe(tr, field.helpText),
    placeholder: maybe(tr, field.placeholder),
    multiSelectPlaceholder: maybe(tr, field.multiSelectPlaceholder),
    options: field.options?.map((o) => ({ ...o, label: tr(o.label) })),
    getOptionLabel: getOptionLabel && ((option) => tr(getOptionLabel(option))),
    validate: validate && ((...args) => maybe(tr, validate(...args))),
    softLimit: softLimit && { ...softLimit, message: tr(softLimit.message) },
    editableFields:
      editableFields &&
      Object.fromEntries(
        Object.entries(editableFields).map(([name, spec]) => [
          name,
          {
            ...spec,
            label: tr(spec.label),
            placeholder: maybe(tr, spec.placeholder),
            options: spec.options?.map((o) => ({ ...o, label: tr(o.label) })),
          },
        ]),
      ),
  };
}

/** A form schema with its titles, labels, hints, options and rule messages in the reader's language. */
export function localizeSchema(schema: FormSchema, tr: (text: string) => string): FormSchema {
  return schema.map((group) => ({
    ...group,
    title: maybe(tr, group.title),
    fields: group.fields.map((field) => localizeField(field, tr)),
  }));
}
