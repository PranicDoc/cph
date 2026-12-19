import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "@/i18n";
import { LANGUAGE_ASKED_PREFIX, LANGUAGE_KEY } from "@/i18n/storage";

const auth = vi.hoisted(() => ({ isAuthenticated: true, user: { id: "healer-1" } as { id: string } | null }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => auth }));

import { FirstLanguagePrompt } from "./FirstLanguagePrompt";
import { LanguageSwitcher } from "./LanguageSwitcher";

beforeEach(() => {
  auth.isAuthenticated = true;
  auth.user = { id: "healer-1" };
});
afterEach(() => localStorage.clear());

describe("FirstLanguagePrompt", () => {
  it("asks on the first sign-in, with English chosen", async () => {
    render(<FirstLanguagePrompt />);
    expect(await screen.findByText("Choose your language")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /English/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /தமிழ்/ })).toHaveAttribute("aria-checked", "false");
  });

  it("shows the app in the picked language straight away and remembers the answer", async () => {
    const user = userEvent.setup();
    render(<FirstLanguagePrompt />);
    await user.click(await screen.findByRole("radio", { name: /தமிழ்/ }));

    expect(await screen.findByText("உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "தொடரவும்" }));

    await waitFor(() => expect(screen.queryByTestId("first-language-prompt")).not.toBeInTheDocument());
    expect(i18n.language).toBe("ta");
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe("ta");
    expect(localStorage.getItem(LANGUAGE_ASKED_PREFIX + "healer-1")).toBe("1");
  });

  it("keeps English when the person just continues", async () => {
    const user = userEvent.setup();
    render(<FirstLanguagePrompt />);
    await user.click(await screen.findByRole("button", { name: "Continue" }));
    expect(i18n.language).toBe("en");
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe("en");
  });

  it("does not ask again once answered, or before sign-in", () => {
    localStorage.setItem(LANGUAGE_ASKED_PREFIX + "healer-1", "1");
    const { unmount } = render(<FirstLanguagePrompt />);
    expect(screen.queryByText("Choose your language")).not.toBeInTheDocument();
    unmount();

    auth.isAuthenticated = false;
    auth.user = null;
    render(<FirstLanguagePrompt />);
    expect(screen.queryByText("Choose your language")).not.toBeInTheDocument();
  });

  it("asks someone else who signs in on the same browser", async () => {
    localStorage.setItem(LANGUAGE_ASKED_PREFIX + "healer-1", "1");
    auth.user = { id: "healer-2" };
    render(<FirstLanguagePrompt />);
    expect(await screen.findByText("Choose your language")).toBeInTheDocument();
  });
});

describe("LanguageSwitcher", () => {
  it("lists each language in its own script and switches the app", async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);
    await user.click(screen.getByTestId("language-switcher"));

    for (const name of ["English", "தமிழ்", "हिन्दी", "తెలుగు", "ಕನ್ನಡ", "മലയാളം"]) {
      expect(screen.getByRole("menuitemradio", { name: new RegExp(name) })).toBeInTheDocument();
    }
    await user.click(screen.getByRole("menuitemradio", { name: /हिन्दी/ }));

    await waitFor(() => expect(i18n.language).toBe("hi"));
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe("hi");
    expect(await screen.findByTestId("language-switcher")).toHaveTextContent("हिन्दी");
  });
});
