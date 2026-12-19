import { describe, expect, it } from "vitest";
import { LANGUAGES, NAMESPACES } from "./languages";

type Tree = { [key: string]: string | Tree };

const files = import.meta.glob<Tree>("./locales/*/*.json", { eager: true, import: "default" });

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === "string") out[prefix + key] = value;
    else Object.assign(out, flatten(value, `${prefix}${key}.`));
  }
  return out;
}

const placeholders = (text: string) => (text.match(/{{\s*\w+\s*}}/g) ?? []).map((p) => p.replace(/\s/g, "")).sort();

describe("translation files", () => {
  for (const ns of NAMESPACES) {
    const english = flatten(files[`./locales/en/${ns}.json`]);

    for (const { code } of LANGUAGES.filter((l) => l.code !== "en")) {
      it(`${code}/${ns}.json has every English key, and no others`, () => {
        const file = files[`./locales/${code}/${ns}.json`];
        expect(file, `missing locales/${code}/${ns}.json`).toBeDefined();
        expect(Object.keys(flatten(file)).sort()).toEqual(Object.keys(english).sort());
      });

      it(`${code}/${ns}.json keeps the same {{placeholders}} and leaves no text empty`, () => {
        const translated = flatten(files[`./locales/${code}/${ns}.json`]);
        for (const [key, text] of Object.entries(english)) {
          expect(translated[key]?.trim(), `${code}/${ns}:${key} is empty`).toBeTruthy();
          expect(placeholders(translated[key]), `${code}/${ns}:${key}`).toEqual(placeholders(text));
        }
      });
    }
  }

  it("names every language in its own script", () => {
    expect(LANGUAGES.map((l) => l.nativeName)).toEqual(["English", "தமிழ்", "हिन्दी", "తెలుగు", "ಕನ್ನಡ", "മലയാളം"]);
  });
});
