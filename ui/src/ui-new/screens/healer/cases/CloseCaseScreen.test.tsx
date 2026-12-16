import { toast } from "sonner";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";

import CloseCaseScreen from "./CloseCaseScreen";
import { renderWithDataRouter } from "@/test/renderWithDataRouter";

vi.mock("@/hooks/useCaseReviewEnabled", () => ({ useCaseReviewEnabled: () => true }));
vi.mock("@/lib/axios", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));
vi.mock("@/ui-version", () => ({
  useUiVersion: () => ({ isNewView: true }),
}));
const ref = vi.hoisted(() => ({ loading: false }));
vi.mock("@/hooks/useReferenceData", () => ({
  useReferenceData: () => ({
    colors: ref.loading
      ? []
      : [
          { id: "g", code: "G", name: "Green", properties: ["Cooling", "Soothing"], category: "CLEANSING" },
          { id: "b", code: "B", name: "Blue", properties: ["Calming"], category: "CLEANSING" },
          { id: "y", code: "Y", name: "Yellow", properties: [], category: "ENERGISING" },
        ],
    loading: ref.loading,
    error: null,
  }),
}));
vi.mock("@/hooks/admin/useMasterData", () => {
  // One array, as react-query hands back the same data on every render.
  const data = [{ id: "pr1", name: "General sweeping" }];
  return { useProtocols: () => ({ data, isLoading: false }) };
});
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import api from "@/lib/axios";

const mGet = api.get as unknown as ReturnType<typeof vi.fn>;
const mPost = api.post as unknown as ReturnType<typeof vi.fn>;

const patient = { id: "p1", firstName: "Asha", lastName: "Rao", healingCaseId: "c1" };
const solarPlexus = {
  chakra: "Solar Plexus",
  energisingColors: [],
  cleansingColors: [{ color: "Green", properties: [] }],
  reason: "Anger held here",
};

function renderPage({
  selections = [solarPlexus] as unknown[],
  closure = undefined as unknown,
  chakras = ["Solar Plexus", "Spleen"],
  caseGet = undefined as undefined | (() => Promise<unknown>),
  usual = { overall: { cleansing: [], energising: [] }, byChakra: {} } as unknown,
} = {}) {
  mGet.mockImplementation((url: string) => {
    if (url === "/api/v1/cases/c1/protocol-understanding/usual-picks") {
      return usual === "error" ? Promise.reject(new Error("boom")) : Promise.resolve({ data: usual });
    }
    if (url.endsWith("/chakras")) return Promise.resolve({ data: { data: chakras } });
    if (url.endsWith("/protocol-understanding")) return Promise.resolve({ data: { chakraSelections: selections } });
    if (url === "/api/v1/cases/c1") return caseGet ? caseGet() : Promise.resolve({ data: closure ? { closure } : {} });
    return Promise.resolve({ data: {} });
  });
  mPost.mockResolvedValue({ data: {} });
  return renderWithDataRouter(
    [
      { path: "/session/c1", element: <p>Session page</p> },
      { path: "/cases/:healingCaseId/close", element: <CloseCaseScreen /> },
    ],
    { initialEntries: ["/session/c1", { pathname: "/cases/c1/close", state: { patient } } as never] }
  );
}

const list = () => screen.getByRole("navigation", { name: "Close case steps" });
const closeButtons = () => screen.getAllByRole("button", { name: "Close case" });
const panelTitle = () => screen.getByRole("heading", { level: 2 });

describe("CloseCaseScreen (revamp)", () => {
  const stubMatchMedia = window.matchMedia;
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    ref.loading = false;
    window.matchMedia = stubMatchMedia;
    localStorage.clear();
    localStorage.setItem("hl.hpu.batchSize", "1");
  });

  it("lists every scanned chakra with its status and reason, the progress, and the wrap-up step", async () => {
    renderPage();

    const solar = await screen.findByRole("button", { name: /Solar Plexus/ });
    expect(solar).toHaveTextContent("Anger held here");
    expect(solar).toHaveAttribute("aria-current", "step"); // the selected one
    const spleen = within(list()).getByRole("button", { name: /Spleen/ });
    expect(spleen).toHaveTextContent("Needs a reason");
    expect(spleen).toHaveTextContent("To do");
    expect(within(list()).getByRole("button", { name: /Wrap up/ })).toHaveTextContent("Protocols, comments, continued?");
    expect(within(list()).getByRole("button", { name: /Wrap up/ })).toHaveTextContent("Last");
    expect(screen.getByText("1 of 2 done")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    expect(screen.getByRole("heading", { level: 1, name: "Close case for Asha Rao" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to session" })).toBeInTheDocument();

    await userEvent.setup().click(spleen);
    expect(within(list()).getByRole("button", { name: /Solar Plexus/ })).toHaveTextContent("Done");
  });

  it("shows only the selected chakra, its required reason above the colours, with a 300 character count", async () => {
    renderPage();

    const reason = await screen.findByLabelText(/Why did you work on this chakra/);
    expect(panelTitle()).toHaveTextContent("Solar Plexus");
    expect(within(list()).getByRole("button", { name: /Solar Plexus/ })).toHaveAttribute("aria-current", "step");
    expect(reason).toHaveValue("Anger held here");
    expect(reason).toBeRequired();
    expect(reason).toHaveAttribute("maxLength", "300");
    expect(screen.getByText("15/300")).toBeInTheDocument();
    expect(panelTitle().parentElement).toHaveTextContent("Solar Plexuschakra 1 of 2");
    const cleanse = screen.getByRole("region", { name: "1. Cleanse" });
    expect(reason.compareDocumentPosition(cleanse) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(cleanse).getByText("1 colour")).toBeInTheDocument();
    expect(within(cleanse).getByRole("list", { name: "Cleansing colours added" })).toHaveTextContent("GreenNo property");
    expect(within(cleanse).getByRole("button", { name: "Add or change cleansing colours" })).toBeInTheDocument();
    const energise = screen.getByRole("region", { name: "2. Energise" });
    expect(within(energise).getByText("No colours yet")).toBeInTheDocument();
    expect(within(energise).getByRole("button", { name: "Add energising colours" })).toBeInTheDocument();
  });

  it("Close case is always clickable but refuses to submit until every chakra has a reason", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByLabelText(/Why did you work on this chakra/);
    await waitFor(() => closeButtons().forEach((b) => expect(b).toBeEnabled()));

    await user.click(closeButtons()[0]);
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Add a reason for/));
    expect(mPost).not.toHaveBeenCalled();

    await user.click(within(list()).getByRole("button", { name: /Spleen/ }));
    await user.type(screen.getByLabelText(/Why did you work on this chakra/), "Sluggish");
    expect(screen.getByText("2 of 2 done")).toBeInTheDocument();
    expect(mPost).not.toHaveBeenCalled();
  });

  it("Save and next saves only the chakras with a reason and moves to the next one", async () => {
    const user = userEvent.setup();
    renderPage();

    const reason = await screen.findByLabelText(/Why did you work on this chakra/);
    // Retyped to the same words: an edited chakra, so there is something to send.
    await user.clear(reason);
    await user.type(reason, solarPlexus.reason);
    await user.click(screen.getByRole("button", { name: "Save and next: Spleen" }));

    expect(mPost).toHaveBeenCalledTimes(1);
    expect(mPost).toHaveBeenCalledWith("/api/v1/cases/c1/protocol-understanding", { chakraSelections: [solarPlexus] });
    await waitFor(() => expect(panelTitle()).toHaveTextContent("Spleen"));
    expect(screen.getByRole("button", { name: "Solar Plexus" })).toBeInTheDocument(); // the "back" button
  });

  it("after the last chakra goes to Priority order, then Wrap up", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await within(await screen.findByRole("navigation", { name: "Close case steps" })).findByRole("button", { name: /Spleen/ }));
    await user.type(screen.getByLabelText(/Why did you work on this chakra/), "Sluggish");
    await user.click(screen.getByRole("button", { name: "Save and next: Priority order" }));
    await waitFor(() => expect(panelTitle()).toHaveTextContent("Priority order"));
    await user.click(screen.getByRole("button", { name: "Next: Wrap up" }));

    expect(mPost).toHaveBeenCalledWith("/api/v1/cases/c1/protocol-understanding", {
      chakraSelections: [solarPlexus, { chakra: "Spleen", energisingColors: [], cleansingColors: [], reason: "Sluggish" }],
    });
    await waitFor(() => expect(panelTitle()).toHaveTextContent("Wrap up"));
    expect(screen.getByText("Recommended protocols for the patient")).toBeInTheDocument();
    expect(screen.getByLabelText("Comments")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Healing will continue" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("2 of 2 chakras done")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Priority order" })).toBeInTheDocument(); // the "back" button
  });

  it("selecting an item in the list opens it without saving", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByLabelText(/Why did you work on this chakra/);
    await user.click(within(list()).getByRole("button", { name: /Wrap up/ }));
    expect(panelTitle()).toHaveTextContent("Wrap up");
    expect(mPost).not.toHaveBeenCalled();
  });

  it("Close case saves the understanding, then closes with the same body as before, refreshes patients and goes back", async () => {
    const user = userEvent.setup();
    const invalidate = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    const { router } = renderPage();

    await user.click(await within(await screen.findByRole("navigation", { name: "Close case steps" })).findByRole("button", { name: /Spleen/ }));
    await user.type(screen.getByLabelText(/Why did you work on this chakra/), "Sluggish");
    await user.click(within(list()).getByRole("button", { name: /Wrap up/ }));
    await user.type(screen.getByLabelText("Comments"), "Gentle progress");
    await user.click(screen.getByRole("switch", { name: "Healing will continue" }));
    mPost.mockClear();
    await user.click(closeButtons()[1]);

    await waitFor(() => expect(router.state.location.pathname).toBe("/session/c1"));
    expect(mPost.mock.calls).toEqual([
      [
        "/api/v1/cases/c1/protocol-understanding",
        {
          chakraSelections: [solarPlexus, { chakra: "Spleen", energisingColors: [], cleansingColors: [], reason: "Sluggish" }],
        },
      ],
      ["/api/v1/cases/c1/close", { additionalComments: "Gentle progress", isHealingContinued: true }],
    ]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["patients"] });
  });

  it("keeps one property per colour in the colour picker: picking a second replaces the first", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Add or change cleansing colours" }));
    const sheet = screen.getByRole("dialog", { name: "Cleansing colours" });
    expect(sheet).toHaveTextContent("Solar Plexus, 1 added");
    await user.click(within(sheet).getByRole("button", { name: /^Green/ }));
    const props = within(sheet).getByRole("group", { name: "Property for Green" });
    expect(props).toHaveTextContent("Property (pick one)");
    await user.click(within(props).getByRole("button", { name: "Cooling" }));
    await user.click(within(props).getByRole("button", { name: "Soothing" }));
    expect(within(props).getByRole("button", { name: "Cooling" })).toHaveAttribute("aria-pressed", "false");
    expect(within(props).getByRole("button", { name: "Soothing" })).toHaveAttribute("aria-pressed", "true");
    await user.click(within(sheet).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("list", { name: "Cleansing colours added" })).toHaveTextContent("GreenSoothing");
    await user.click(screen.getByRole("button", { name: "Save and next: Spleen" }));

    expect(mPost).toHaveBeenCalledWith("/api/v1/cases/c1/protocol-understanding", {
      chakraSelections: [{ ...solarPlexus, cleansingColors: [{ color: "Green", properties: ["Soothing"] }] }],
    });
  });

  it("colour picker: tapping a colour adds and expands it, one open at a time; search, remove, and tapping the picked property clears it", async () => {
    const user = userEvent.setup();
    renderPage();

    const opener = await screen.findByRole("button", { name: "Add or change cleansing colours" });
    await user.click(opener);
    const sheet = screen.getByRole("dialog", { name: "Cleansing colours" });
    expect(within(sheet).getByText("Tap a colour to add it")).toBeInTheDocument();
    const green = within(sheet).getByRole("button", { name: /^Green/ });
    expect(green).toHaveTextContent("Added");
    expect(green).toHaveAttribute("aria-expanded", "false");

    const blue = within(sheet).getByRole("button", { name: /^Blue/ });
    expect(blue).not.toHaveTextContent("Added");
    await user.click(blue);
    expect(blue).toHaveTextContent("Added");
    expect(blue).toHaveAttribute("aria-expanded", "true");
    expect(sheet).toHaveTextContent("Solar Plexus, 2 added");
    await user.click(green);
    expect(green).toHaveAttribute("aria-expanded", "true");
    expect(blue).toHaveAttribute("aria-expanded", "false");

    const cooling = within(sheet).getByRole("button", { name: "Cooling" });
    await user.click(cooling);
    expect(cooling).toHaveAttribute("aria-pressed", "true");
    await user.click(cooling);
    expect(cooling).toHaveAttribute("aria-pressed", "false");

    await user.click(within(sheet).getByRole("button", { name: "Remove Blue" }));
    expect(within(sheet).getByRole("button", { name: /^Blue/ })).not.toHaveTextContent("Added");
    expect(within(sheet).queryByRole("button", { name: "Remove Blue" })).not.toBeInTheDocument();

    await user.type(within(sheet).getByLabelText("Search cleansing colours"), "gre");
    expect(within(sheet).queryByRole("button", { name: /^Blue/ })).not.toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: /^Green/ })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });

  it("shows the healer's usual picks for this chakra, else overall, and a chip adds that colour with its property", async () => {
    const user = userEvent.setup();
    renderPage({
      usual: {
        overall: { cleansing: [{ color: "Blue", property: null }], energising: [] },
        byChakra: { "Solar Plexus": { cleansing: [{ color: "Green", property: "Cooling" }], energising: [] } },
      },
    });

    const cleanse = await screen.findByRole("region", { name: "1. Cleanse" });
    const picks = await within(cleanse).findByRole("group", { name: "Your usual picks" });
    const chip = within(picks).getByRole("button", { name: "Green, Cooling" });
    expect(chip).toHaveAttribute("aria-pressed", "false");
    await user.click(chip);
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(within(cleanse).getByRole("list", { name: "Cleansing colours added" })).toHaveTextContent("GreenCooling");
    expect(within(screen.getByRole("region", { name: "2. Energise" })).queryByText("Your usual picks")).not.toBeInTheDocument();

    await user.click(within(list()).getByRole("button", { name: /Spleen/ }));
    const spleenPicks = await within(screen.getByRole("region", { name: "1. Cleanse" })).findByRole("group", { name: "Your usual picks" });
    expect(within(spleenPicks).getByRole("button", { name: "Blue" })).toBeInTheDocument();
  });

  it("hides the usual picks when they fail to load", async () => {
    renderPage({ usual: "error" });

    const cleanse = await screen.findByRole("region", { name: "1. Cleanse" });
    await waitFor(() => expect(mGet).toHaveBeenCalledWith("/api/v1/cases/c1/protocol-understanding/usual-picks"));
    expect(within(cleanse).queryByText("Your usual picks")).not.toBeInTheDocument();
  });

  it("editing a closed case loads its closure into Wrap up, and the header Close case closes it again", async () => {
    const user = userEvent.setup();
    const { router } = renderPage({
      selections: [solarPlexus, { chakra: "Spleen", energisingColors: [], cleansingColors: [], reason: "Sluggish" }],
      closure: {
        additionalComments: "The patient is advised to follow: \nGeneral sweeping\n\nKeep calm",
        isHealingContinued: true,
      },
    });

    await screen.findByText("2 of 2 done");
    await user.click(within(list()).getByRole("button", { name: /Wrap up/ }));
    await waitFor(() => expect(screen.getByLabelText("Comments")).toHaveValue("Keep calm"));
    expect(screen.getByRole("switch", { name: "Healing will continue" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("General sweeping")).toBeInTheDocument();

    await user.click(closeButtons()[0]);
    await waitFor(() => expect(router.state.location.pathname).toBe("/session/c1"));
    expect(mPost).toHaveBeenLastCalledWith("/api/v1/cases/c1/close", {
      additionalComments: "The patient is advised to follow: \nGeneral sweeping\n\nKeep calm",
      isHealingContinued: true,
    });
  });

  it("does not save when a chakra saved before now lacks a reason, so its saved colours are not erased", async () => {
    const user = userEvent.setup();
    renderPage({
      selections: [solarPlexus, { chakra: "Spleen", energisingColors: [], cleansingColors: [{ color: "Green", properties: [] }] }],
    });

    const saved = await screen.findByLabelText(/Why did you work on this chakra/);
    await user.type(saved, "!");
    await user.click(screen.getByRole("button", { name: "Next: Spleen" }));

    await waitFor(() => expect(panelTitle()).toHaveTextContent("Spleen"));
    expect(mPost).not.toHaveBeenCalled();
    expect(screen.queryByText(/Add a reason to/)).not.toBeInTheDocument();
  });

  it("Save and next requires this chakra's reason: shows the error, stays, and clears it once typed", async () => {
    const user = userEvent.setup();
    renderPage();

    const reason = await screen.findByLabelText(/Why did you work on this chakra/);
    await user.clear(reason);
    await user.click(screen.getByRole("button", { name: "Next: Spleen" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Add why you worked on this chakra");
    expect(reason).toHaveAttribute("aria-invalid", "true");
    expect(reason).toHaveFocus();
    expect(panelTitle()).toHaveTextContent("Solar Plexus");
    expect(mPost).not.toHaveBeenCalled();

    await user.type(reason, "Tight");
    expect(screen.queryByText("Add why you worked on this chakra")).not.toBeInTheDocument();
  });

  it("the list still opens any chakra without a reason, so healers can fill them in any order", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.clear(await screen.findByLabelText(/Why did you work on this chakra/));
    await user.click(within(list()).getByRole("button", { name: /Spleen/ }));

    expect(panelTitle()).toHaveTextContent("Spleen");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps Close case off until the existing closure has loaded", async () => {
    renderPage({
      selections: [solarPlexus, { chakra: "Spleen", energisingColors: [], cleansingColors: [], reason: "Sluggish" }],
      caseGet: () => new Promise(() => {}),
    });

    await screen.findByText("2 of 2 done");
    closeButtons().forEach((b) => expect(b).toBeDisabled());
  });

  it("keeps Close case off with a message when the existing closure fails to load", async () => {
    renderPage({
      selections: [solarPlexus, { chakra: "Spleen", energisingColors: [], cleansingColors: [], reason: "Sluggish" }],
      caseGet: () => Promise.reject(new Error("boom")),
    });

    expect(await screen.findByText(/Couldn't load this case's closure details/)).toBeInTheDocument();
    closeButtons().forEach((b) => expect(b).toBeDisabled());
  });

  it("disables the list while a save is running", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByLabelText(/Why did you work on this chakra/);
    mPost.mockReturnValue(new Promise(() => {}));

    await user.type(screen.getByLabelText(/Why did you work on this chakra/), "!");
    await user.click(screen.getByRole("button", { name: "Save and next: Spleen" }));
    within(list()).getAllByRole("button").forEach((b) => expect(b).toBeDisabled());
  });

  it("moves focus to the opened item's heading, and Back to list returns it to that row", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByLabelText(/Why did you work on this chakra/);
    await user.click(screen.getByRole("button", { name: "Next: Spleen" }));
    await waitFor(() => expect(panelTitle()).toHaveFocus());
    expect(panelTitle()).toHaveTextContent("Spleen");

    await user.click(screen.getByRole("button", { name: "All chakras" }));
    await waitFor(() => expect(within(list()).getByRole("button", { name: /Spleen/ })).toHaveFocus());
  });

  it("names the recommended-protocols picker, without a saving hint", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByLabelText(/Why did you work on this chakra/);
    expect(screen.queryByText(/saved once it has a reason/)).not.toBeInTheDocument();
    await user.click(within(list()).getByRole("button", { name: /Wrap up/ }));
    expect(screen.getByRole("group", { name: "Recommended protocols for the patient" })).toBeInTheDocument();
  });

  it("closes a case with no scanned chakras without saving an empty understanding", async () => {
    const user = userEvent.setup();
    const { router } = renderPage({ chakras: [], selections: [] });

    await waitFor(() => expect(panelTitle()).toHaveTextContent("Wrap up"));
    await waitFor(() => expect(closeButtons()[0]).toBeEnabled());
    await user.click(closeButtons()[0]);

    await waitFor(() => expect(router.state.location.pathname).toBe("/session/c1"));
    expect(mPost.mock.calls).toEqual([["/api/v1/cases/c1/close", { additionalComments: "", isHealingContinued: false }]]);
  });

  it("tops a chakra's usual picks up from overall, without duplicates or colours outside the catalog", async () => {
    renderPage({
      usual: {
        overall: {
          cleansing: [
            { color: "Green", property: "Cooling" },
            { color: "Pink", property: "Soothing" },
            { color: "Blue", property: null },
          ],
          energising: [],
        },
        byChakra: { "Solar Plexus": { cleansing: [{ color: "Green", property: "Cooling" }], energising: [] } },
      },
    });

    const cleanse = await screen.findByRole("region", { name: "1. Cleanse" });
    const picks = await within(cleanse).findByRole("group", { name: "Your usual picks" });
    expect(within(picks).getAllByRole("button").map((b) => b.textContent)).toEqual(["Green, Cooling", "Blue"]);
  });

  it("says the colours are loading in the picker while the catalog loads", async () => {
    ref.loading = true;
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Add or change cleansing colours" }));
    const sheet = screen.getByRole("dialog", { name: "Cleansing colours" });
    expect(within(sheet).getByText("Loading colours…")).toBeInTheDocument();
    expect(within(sheet).queryByText("No colours found.")).not.toBeInTheDocument();
  });

  it("opens the colour picker inside the chakra panel on desktop, and over the page on a phone", async () => {
    const user = userEvent.setup();
    window.matchMedia = ((query: string) => ({ ...stubMatchMedia(query), matches: query === "(min-width: 768px)" })) as typeof window.matchMedia;
    const { unmount } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Add or change cleansing colours" }));
    const panel = document.querySelector('[data-panel="detail"]');
    expect(panel?.contains(screen.getByRole("dialog", { name: "Cleansing colours" }))).toBe(true);
    await user.keyboard("{Escape}");
    unmount();

    window.matchMedia = stubMatchMedia;
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Add or change cleansing colours" }));
    expect(document.querySelector('[data-panel="detail"]')?.contains(screen.getByRole("dialog", { name: "Cleansing colours" }))).toBe(false);
  });

  describe("priority order", () => {
    const spleen = { chakra: "Spleen", energisingColors: [], cleansingColors: [], reason: "Sluggish" };
    const both = [solarPlexus, spleen];
    /** Both chakras filled in, saved with Spleen first. */
    const ordered = () => renderPage({ selections: [spleen, solarPlexus] });
    const openPriority = async (user: ReturnType<typeof userEvent.setup>) => {
      await screen.findByText("2 of 2 done");
      await user.click(within(list()).getByRole("button", { name: /Priority order/ }));
    };
    const box = (name: string) => screen.getByRole("textbox", { name: `Priority number for ${name}` });
    const makeFirst = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.clear(box("Solar Plexus"));
      await user.type(box("Solar Plexus"), "1{Enter}");
      await user.click(screen.getByRole("button", { name: "Swap with Spleen" }));
    };

    it("sits between the last chakra and Wrap up, showing the saved order", async () => {
      const user = userEvent.setup();
      ordered();
      await screen.findByText("2 of 2 done");
      expect(within(list()).getAllByRole("button").map((b) => b.querySelector("span > span")?.textContent))
        .toEqual(["Solar Plexus", "Spleen", "Priority order", "Wrap up"]);

      await user.click(within(list()).getByRole("button", { name: /Spleen/ }));
      await user.click(screen.getByRole("button", { name: "Next: Priority order" }));

      expect(panelTitle()).toHaveTextContent("Priority order");
      expect(box("Spleen")).toHaveValue("1");
      expect(screen.getByRole("button", { name: "Next: Wrap up" })).toBeInTheDocument();
      expect(mPost).not.toHaveBeenCalled();
    });

    it("is left out for a single chakra", async () => {
      renderPage({ chakras: ["Solar Plexus"] });
      await screen.findByText("1 of 1 done");
      expect(within(list()).queryByRole("button", { name: /Priority order/ })).not.toBeInTheDocument();
    });

    it("saves a reorder on its own, in the new order, and goes to Wrap up", async () => {
      const user = userEvent.setup();
      ordered();
      await openPriority(user);
      await makeFirst(user);
      expect(screen.getByText("Order not saved yet")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Save and next: Wrap up" }));

      expect(mPost).toHaveBeenCalledWith("/api/v1/cases/c1/protocol-understanding", { chakraSelections: both });
      await waitFor(() => expect(panelTitle()).toHaveTextContent("Wrap up"));
      expect(screen.queryByText("Order not saved yet")).not.toBeInTheDocument();
    });

    it("asks before leaving with only the order changed", async () => {
      const user = userEvent.setup();
      const { router } = ordered();
      await openPriority(user);
      await makeFirst(user);

      await user.click(screen.getByRole("button", { name: "Back to session" }));

      const dialog = await screen.findByRole("dialog", { name: "Chakras not saved yet" });
      await user.click(within(dialog).getByRole("button", { name: "Save and leave" }));
      await waitFor(() => expect(router.state.location.pathname).toBe("/session/c1"));
      expect(mPost.mock.calls[0][1]).toEqual({ chakraSelections: both });
    });

    it("blocks Next, saving and Close case while numbers clash, even from another step", async () => {
      const user = userEvent.setup();
      ordered();
      await openPriority(user);
      await user.clear(box("Solar Plexus"));
      await user.type(box("Solar Plexus"), "1{Enter}");

      expect(screen.getByRole("button", { name: "Next: Wrap up" })).toBeDisabled();
      await waitFor(() => expect(closeButtons()[0]).toBeEnabled());
      await user.click(closeButtons()[0]);
      expect(toast.error).toHaveBeenCalledWith("Fix the priority order numbers before closing the case");

      await user.click(within(list()).getByRole("button", { name: /Spleen/ }));
      await user.type(screen.getByLabelText(/Why did you work on this chakra/), "!");
      await user.click(screen.getByRole("button", { name: "Next: Priority order" }));
      expect(mPost).not.toHaveBeenCalled();
      // The clash is still there to fix.
      expect(screen.getByRole("button", { name: "Swap with Spleen" })).toBeInTheDocument();
    });

    it("Close case sends the chakras in priority order", async () => {
      const user = userEvent.setup();
      const { router } = ordered();
      await screen.findByText("2 of 2 done");
      await waitFor(() => expect(closeButtons()[0]).toBeEnabled());

      await user.click(closeButtons()[0]);

      await waitFor(() => expect(router.state.location.pathname).toBe("/session/c1"));
      expect(mPost).toHaveBeenNthCalledWith(1, "/api/v1/cases/c1/protocol-understanding", {
        chakraSelections: [spleen, solarPlexus],
      });
    });
  });

  describe("saving in batches", () => {
    const names = ["C1", "C2", "C3", "C4", "C5", "C6", "C7"];
    const reasonBox = () => screen.getByLabelText(/Why did you work on this chakra/);
    const forward = () => screen.getByRole("button", { name: /^(save and next|next)\b/i });
    const sentChakras = (call: number) =>
      (mPost.mock.calls[call][1] as { chakraSelections: { chakra: string }[] }).chakraSelections.map((c) => c.chakra);

    async function fill(user: ReturnType<typeof userEvent.setup>, upTo: number) {
      for (let i = 0; i < upTo; i++) {
        await waitFor(() => expect(panelTitle()).toHaveTextContent(names[i]));
        await user.type(reasonBox(), "because");
        await user.click(forward());
      }
    }

    beforeEach(() => localStorage.removeItem("hl.hpu.batchSize"));

    it("saves once for every five chakras by default, always sending every completed one", async () => {
      const user = userEvent.setup();
      renderPage({ selections: [], chakras: names });
      await screen.findByLabelText(/Why did you work on this chakra/);

      await fill(user, 4);
      expect(mPost).not.toHaveBeenCalled();
      expect(screen.getByText("4 not saved yet")).toBeInTheDocument();

      await fill2(user, 4);
      expect(mPost).toHaveBeenCalledTimes(1);
      expect(sentChakras(0)).toEqual(names.slice(0, 5));
      await waitFor(() => expect(screen.queryByText(/not saved yet/)).not.toBeInTheDocument());

      await fill2(user, 5);
      await fill2(user, 6);
      // The last chakra saves what is left, so nothing waits on the wrap-up step.
      expect(mPost).toHaveBeenCalledTimes(2);
      expect(sentChakras(1)).toEqual(names);
    });

    async function fill2(user: ReturnType<typeof userEvent.setup>, i: number) {
      await waitFor(() => expect(panelTitle()).toHaveTextContent(names[i]));
      await user.type(reasonBox(), "because");
      await user.click(forward());
    }

    it("says Next while nothing will be sent, and Save and next when it will", async () => {
      localStorage.setItem("hl.hpu.batchSize", "5");
      const user = userEvent.setup();
      renderPage({ selections: [], chakras: names });
      await screen.findByLabelText(/Why did you work on this chakra/);
      expect(screen.getByRole("button", { name: "Next: C2" })).toBeInTheDocument();
      await fill(user, 4);
      await user.type(reasonBox(), "because");
      expect(screen.getByRole("button", { name: "Save and next: C6" })).toBeInTheDocument();
    });

    it("lets the healer choose 5, 10 or all, and remembers the choice", async () => {
      const user = userEvent.setup();
      renderPage({ selections: [], chakras: names });
      await screen.findByLabelText(/Why did you work on this chakra/);
      const choice = screen.getByRole("combobox", { name: "Save after" });
      expect(choice).toHaveValue("5");
      expect(within(choice).getAllByRole("option").map((o) => o.textContent)).toEqual(
        ["every 5 chakras", "every 10 chakras", "all chakras"]);

      await user.selectOptions(choice, "all");

      expect(localStorage.getItem("hl.hpu.batchSize")).toBe("all");
      await fill(user, 6);
      expect(mPost).not.toHaveBeenCalled();
      await fill2(user, 6);
      expect(mPost).toHaveBeenCalledTimes(1);
      expect(sentChakras(0)).toEqual(names);
    });

    it("falls back to five when the stored value is not usable", async () => {
      localStorage.setItem("hl.hpu.batchSize", "banana");
      renderPage({ selections: [], chakras: names });
      await screen.findByLabelText(/Why did you work on this chakra/);
      expect(screen.getByRole("combobox", { name: "Save after" })).toHaveValue("5");
    });

    it("never stores what the healer wrote in the browser", async () => {
      const user = userEvent.setup();
      renderPage({ selections: [], chakras: names });
      await screen.findByLabelText(/Why did you work on this chakra/);
      await user.type(reasonBox(), "private note");
      await user.click(forward());
      expect(JSON.stringify({ ...localStorage })).not.toContain("private note");
    });

    it("asks before leaving with unsaved chakras, and can save them on the way out", async () => {
      const user = userEvent.setup();
      const { router } = renderPage({ selections: [], chakras: names });
      await screen.findByLabelText(/Why did you work on this chakra/);
      await fill(user, 2);

      await user.click(screen.getByRole("button", { name: "Back to session" }));

      const dialog = await screen.findByRole("dialog", { name: "Chakras not saved yet" });
      expect(router.state.location.pathname).toBe("/cases/c1/close");
      await user.click(within(dialog).getByRole("button", { name: "Save and leave" }));
      await waitFor(() => expect(router.state.location.pathname).toBe("/session/c1"));
      expect(mPost).toHaveBeenCalledTimes(1);
      expect(sentChakras(0)).toEqual(["C1", "C2"]);
    });

    it("can leave without saving, or stay", async () => {
      const user = userEvent.setup();
      const { router } = renderPage({ selections: [], chakras: names });
      await screen.findByLabelText(/Why did you work on this chakra/);
      await fill(user, 1);

      await user.click(screen.getByRole("button", { name: "Back to session" }));
      await user.click(await screen.findByRole("button", { name: "Stay" }));
      expect(router.state.location.pathname).toBe("/cases/c1/close");

      await user.click(screen.getByRole("button", { name: "Back to session" }));
      await user.click(await screen.findByRole("button", { name: "Leave without saving" }));
      await waitFor(() => expect(router.state.location.pathname).toBe("/session/c1"));
      expect(mPost).not.toHaveBeenCalled();
    });

    it("keeps chakras marked unsaved when a save fails", async () => {
      localStorage.setItem("hl.hpu.batchSize", "1");
      const user = userEvent.setup();
      renderPage({ selections: [], chakras: names });
      await screen.findByLabelText(/Why did you work on this chakra/);
      mPost.mockRejectedValueOnce(new Error("offline"));
      await user.type(reasonBox(), "because");
      await user.click(forward());
      await waitFor(() => expect(toast.error).toHaveBeenCalled());
      expect(panelTitle()).toHaveTextContent("C1");
      expect(screen.getByText("1 not saved yet")).toBeInTheDocument();
    });
  });
});
