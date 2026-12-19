import { afterEach, describe, expect, it } from "vitest";
import i18n, { changeLanguage, currentLanguage } from "./index";
import {
  LANGUAGE_KEY,
  hasAnsweredLanguage,
  initialLanguage,
  markLanguageAnswered,
  readLanguage,
  writeLanguage,
} from "./storage";
import { dateLocaleFor } from "./dates";

afterEach(() => localStorage.clear());

describe("language storage", () => {
  it("starts in English when nothing was chosen", () => {
    expect(readLanguage()).toBeNull();
    expect(initialLanguage()).toBe("en");
  });

  it("remembers a chosen language and ignores anything it does not support", () => {
    writeLanguage("ta");
    expect(initialLanguage()).toBe("ta");
    localStorage.setItem(LANGUAGE_KEY, "fr");
    expect(initialLanguage()).toBe("en");
  });

  it("remembers the first-login question per person", () => {
    expect(hasAnsweredLanguage("u1")).toBe(false);
    markLanguageAnswered("u1");
    expect(hasAnsweredLanguage("u1")).toBe(true);
    expect(hasAnsweredLanguage("u2")).toBe(false);
  });
});

describe("switching language", () => {
  it("loads the language, updates the page language and saves the choice", async () => {
    await changeLanguage("hi");
    expect(currentLanguage()).toBe("hi");
    expect(document.documentElement.lang).toBe("hi");
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe("hi");
    expect(i18n.t("nav:items.patients")).toBe("मरीज़");
  });

  it("falls back to English for a key a language does not have", async () => {
    await changeLanguage("te");
    expect(i18n.t("common:no_such_key", { defaultValue: "English text" })).toBe("English text");
  });

  it("uses Indian month names where date-fns has them", () => {
    expect(dateLocaleFor("ta")?.code).toBe("ta");
    expect(dateLocaleFor("en")).toBeUndefined();
    expect(dateLocaleFor("ml")).toBeUndefined();
  });
});
