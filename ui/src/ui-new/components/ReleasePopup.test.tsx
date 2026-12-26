import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "h1" }, isAuthenticated: true }) }));

import { FirstLanguagePrompt } from "@/components/language/FirstLanguagePrompt";
import { markLanguageAnswered } from "@/i18n/storage";
import { hasReleaseNews } from "@/lib/release";
import { ReleasePopup } from "./ReleasePopup";

const TITLE = "What's new in HealingARK";

/** What the Deploy workflow builds in. */
function build(version: string, ...notes: string[]) {
  vi.stubEnv("VITE_RELEASE", version);
  vi.stubEnv("VITE_WHATS_NEW", encodeURIComponent(JSON.stringify(notes)));
}

/** Opens the app on this build, reads the popup if there is one, and leaves. */
async function visit(): Promise<string[] | null> {
  const { unmount } = render(<ReleasePopup />);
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
});
afterEach(() => vi.unstubAllEnvs());

describe("ReleasePopup", () => {
  it("shows a release's notes once, then the next release's", async () => {
    build("v0.4.9", "Share the feedback link yourself", 'New diet: "Vegan", 100% yours');
    expect(await visit()).toEqual(["Share the feedback link yourself", 'New diet: "Vegan", 100% yours']);
    expect(await visit()).toBeNull();

    build("v0.4.10", "Track your certification");
    expect(await visit()).toEqual(["Track your certification"]);
    expect(await visit()).toBeNull();
  });

  it("stays away when the release has no notes, or the build is not a release", async () => {
    build("v0.4.10");
    expect(await visit()).toBeNull();
    vi.stubEnv("VITE_WHATS_NEW", "%not notes");
    expect(await visit()).toBeNull();
    build("sha-3823e7c", "Track your certification");
    expect(await visit()).toBeNull();
  });

  it("doesn't bring old notes back after a rollback", async () => {
    build("v0.4.10", "Track your certification");
    await visit();
    build("v0.4.9", "Share the feedback link yourself");
    expect(await visit()).toBeNull();
  });

  it("skips someone new to this browser, who has nothing to compare with", async () => {
    localStorage.clear();
    build("v0.4.10", "Track your certification");
    render(<><ReleasePopup /><FirstLanguagePrompt /></>);
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(hasReleaseNews("h1")).toBe(false);
  });
});
