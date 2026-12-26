import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "h1" }, isAuthenticated: true }) }));

import { FirstLanguagePrompt } from "@/components/language/FirstLanguagePrompt";
import { markLanguageAnswered } from "@/i18n/storage";
import { isNewRelease } from "@/lib/release";
import { ReleasePopup } from "./ReleasePopup";

const TITLE = "What's new in HealingARK";

const file = vi.fn<() => Response>();

/** What the "Tell healers" workflow put next to the app's pages. */
const tell = (version: string, ...notes: string[]) => file.mockImplementation(() => Response.json({ version, notes }));

/** Opens the app, reads the popup if there is one, and leaves. */
async function visit(): Promise<string[] | null> {
  const { container, unmount } = render(<ReleasePopup />);
  await waitFor(() => expect(container.querySelector("[data-tour-wait]")).toBeNull());
  const shown = screen.queryByText(TITLE) && screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
  if (shown) {
    await userEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  }
  unmount();
  return shown;
}

beforeEach(() => {
  localStorage.clear();
  markLanguageAnswered("h1");
  vi.stubGlobal("fetch", async () => file());
});
afterEach(() => vi.unstubAllGlobals());

describe("ReleasePopup", () => {
  it("shows a release's notes once, then the next release's", async () => {
    tell("v0.4.9", "Share the feedback link yourself", 'New diet: "Vegan", 100% yours');
    expect(await visit()).toEqual(["Share the feedback link yourself", 'New diet: "Vegan", 100% yours']);
    expect(await visit()).toBeNull();

    tell("v0.4.10", "Track your certification");
    expect(await visit()).toEqual(["Track your certification"]);
    expect(await visit()).toBeNull();
  });

  it("stays away when there is nothing to tell", async () => {
    tell("v0.4.10");
    expect(await visit()).toBeNull();
    file.mockImplementation(() => new Response("<!doctype html>")); // no file: the app's own page
    expect(await visit()).toBeNull();
    file.mockImplementation(() => { throw new TypeError("offline"); });
    expect(await visit()).toBeNull();
  });

  it("doesn't bring old notes back after a rollback", async () => {
    tell("v0.4.10", "Track your certification");
    await visit();
    tell("v0.4.9", "Share the feedback link yourself");
    expect(await visit()).toBeNull();
  });

  it("skips someone new to this browser, who has nothing to compare with", async () => {
    localStorage.clear();
    tell("v0.4.10", "Track your certification");
    render(<><ReleasePopup /><FirstLanguagePrompt /></>);
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /continue/i }));
    await waitFor(() => expect(isNewRelease("h1", "v0.4.10")).toBe(false));
    expect(await visit()).toBeNull();
  });
});
