import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Page, PageHeader, SearchField, TourCoach, TourTarget } from "@/ui-new/ds";
import WhatsNewScreen from "@/ui-new/screens/healer/whatsNew/WhatsNewScreen";
import { useTours } from "./context";
import { HEALER_TOURS } from "./screenTours";
import { isTourPending, markWhatsNewRead, readTours, recordTourEnd, resetTours, setToursOff, TOUR_EVENT, type TourEvent } from "./store";
import { TourProvider } from "./TourProvider";
import { hasUnreadWhatsNew, WHATS_NEW } from "./whatsNew";

vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1", fullName: "Asha Rao" } }) }));

const USER = "u1";
const LATEST = WHATS_NEW[0].id;

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("tour progress store", () => {
  it("records a finished tour per person and reports it as no longer pending", () => {
    const events: TourEvent[] = [];
    const listen = (e: Event) => events.push((e as CustomEvent<TourEvent>).detail);
    window.addEventListener(TOUR_EVENT, listen);

    expect(isTourPending(readTours(USER), "patients", 1)).toBe(true);
    recordTourEnd(USER, "patients", "completed", 1, 5, 5);

    const state = readTours(USER);
    expect(state.tours.patients).toMatchObject({ outcome: "completed", version: 1, reached: 5, total: 5 });
    expect(isTourPending(state, "patients", 1)).toBe(false);
    // A newer version of the tour shows again.
    expect(isTourPending(state, "patients", 2)).toBe(true);
    // Someone else on the same browser keeps their own progress.
    expect(isTourPending(readTours("u2"), "patients", 1)).toBe(true);
    expect(events).toContainEqual({ type: "completed", tourId: "patients", version: 1, reached: 5, total: 5 });
    window.removeEventListener(TOUR_EVENT, listen);
  });

  it("turns tours off, and showing them all again turns them back on", () => {
    recordTourEnd(USER, "dashboard", "skipped", 1, 1, 6);
    setToursOff(USER, true);
    expect(readTours(USER).off).toBe(true);
    resetTours(USER);
    expect(readTours(USER)).toMatchObject({ off: false, tours: {} });
  });

  it("knows whether the newest What's new update has been read", () => {
    expect(hasUnreadWhatsNew(readTours(USER).whatsNewRead)).toBe(true);
    markWhatsNewRead(USER, LATEST);
    expect(hasUnreadWhatsNew(readTours(USER).whatsNewRead)).toBe(false);
    expect(readTours(USER).whatsNewAnnounced).toBe(LATEST);
  });
});

describe("TourCoach", () => {
  it("shows the step, moves on and skips with the button or Escape", async () => {
    const onNext = vi.fn();
    const onSkip = vi.fn();
    render(<TourCoach tourName="Patients" rect={null} title="Search patients" body="Type a name." step={2} total={4} onNext={onNext} onSkip={onSkip} onBack={() => {}} />);
    const card = screen.getByRole("dialog", { name: "Search patients" });
    expect(card).toHaveTextContent("Patients tour · 2 of 4");
    expect(screen.getByRole("button", { name: "Next" })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onNext).toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onSkip).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getAllByRole("button", { name: "Skip tour" })[0]);
    expect(onSkip).toHaveBeenCalledTimes(2);
  });

  it("says Done on the last step", () => {
    render(<TourCoach tourName="Profile" rect={{ top: 10, left: 10, width: 100, height: 40 }} title="Last" body="b" step={3} total={3} onNext={() => {}} onSkip={() => {}} />);
    expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
  });
});

function PatientsStub() {
  return (
    <Page>
      <PageHeader title="Patient directory" />
      <SearchField label="Search patients" value="" onChange={() => {}} />
    </Page>
  );
}

function ReplayButton() {
  const tours = useTours();
  return (
    <TourTarget id="tour-help" inline>
      <button type="button" onClick={() => tours?.startTour(tours.currentTour!.id)}>
        Replay
      </button>
    </TourTarget>
  );
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TourProvider area="healer">
        <ReplayButton />
        <TourTarget id="nav-whats-new" inline>
          What's new
        </TourTarget>
        <Routes>
          <Route path="/patients" element={<PatientsStub />} />
          <Route path="/whats-new" element={<WhatsNewScreen />} />
          <Route path="/elsewhere" element={<PageHeader title="Somewhere without a tour" />} />
        </Routes>
      </TourProvider>
    </MemoryRouter>,
  );
}

const patientsTour = HEALER_TOURS.find((t) => t.id === "patients")!;
const advance = () => act(() => vi.advanceTimersByTime(1000));

describe("TourProvider", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // Only the patients tour is new, so the What's new pointer stays out of these tests.
    markWhatsNewRead(USER, LATEST);
  });

  it("opens a screen's tour on the first visit, leaves out steps with nothing to point at, and records the finish", async () => {
    renderAt("/patients");
    await advance();
    const card = await screen.findByRole("dialog", { name: "Your patient directory" });
    // The stub has a header and a search box only: list, row menu and header buttons are left out.
    expect(card).toHaveTextContent("Patients tour · 1 of 2");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("dialog", { name: "Search patients" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(readTours(USER).tours.patients).toMatchObject({ outcome: "completed", reached: 2, total: 2, version: patientsTour.version });
  });

  it("records a skipped tour, which then does not open again", async () => {
    const { unmount } = renderAt("/patients");
    await advance();
    fireEvent.click((await screen.findAllByRole("button", { name: "Skip tour" }))[0]);
    expect(readTours(USER).tours.patients).toMatchObject({ outcome: "skipped", reached: 1 });
    unmount();
    renderAt("/patients");
    await advance();
    await advance();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens nothing by itself once tours are turned off from the first step", async () => {
    const { unmount } = renderAt("/patients");
    await advance();
    fireEvent.click(await screen.findByRole("button", { name: "Don't show tours again" }));
    expect(readTours(USER).off).toBe(true);
    unmount();
    localStorage.setItem("hl.tours.v1:u1", JSON.stringify({ ...readTours(USER), tours: {} }));
    renderAt("/patients");
    await advance();
    await advance();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("replays a screen's tour on request, even when tours are off", async () => {
    setToursOff(USER, true);
    renderAt("/patients");
    fireEvent.click(screen.getByRole("button", { name: "Replay" }));
    const card = await screen.findByRole("dialog", { name: "Your patient directory" });
    expect(card).not.toHaveTextContent("Don't show tours again");
  });

  it("points out an unread What's new update, and reading the page clears it", async () => {
    localStorage.clear();
    renderAt("/elsewhere");
    await advance();
    expect(await screen.findByRole("dialog", { name: "Something new in HealingARK" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(readTours(USER).whatsNewAnnounced).toBe(LATEST);
    expect(readTours(USER).whatsNewRead).toBeUndefined();
  });
});

describe("What's new page", () => {
  it("lists every update, newest first, and marks them read", () => {
    render(
      <MemoryRouter>
        <WhatsNewScreen />
      </MemoryRouter>,
    );
    const titles = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(titles).toEqual(WHATS_NEW.map((e) => e.title));
    expect(screen.getByText("Latest")).toBeInTheDocument();
    expect(readTours(USER).whatsNewRead).toBe(LATEST);
  });
});
