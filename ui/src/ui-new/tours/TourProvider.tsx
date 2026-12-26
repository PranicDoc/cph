import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { matchPath, useLocation } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Button, TourCoach, type TourRect } from "@/ui-new/ds";
import { ALL_TOURS } from "./screenTours";
import { emitTourEvent, isTourPending, markWhatsNewAnnounced, readTours, recordTourEnd, setToursOff, subscribeTours, type TourState } from "./store";
import { TourContext, type TourContextValue } from "./context";
import type { TourArea, TourDef, TourStep } from "./types";
import { latestWhatsNew } from "./whatsNew";

/** How long a screen gets to settle before its tour opens, and how long to wait for its parts. */
const START_DELAY_MS = 700;
const WAIT_FOR_TARGETS_MS = 4000;
const POLL_MS = 250;

export const WHATS_NEW_TOUR_ID = "whats-new-announcement";

const whatsNewTour = (): TourDef => ({
  id: WHATS_NEW_TOUR_ID,
  version: 1,
  title: "What's new",
  area: "healer",
  paths: [],
  steps: [
    {
      target: ["nav-whats-new", "nav-more"],
      keepWithoutTarget: true,
      title: "Something new in HealingARK",
      body: "We've made changes you'll notice. Open What's new to see what changed, and look for the dot here whenever there's more.",
    },
  ],
});

type ActiveTour = { def: TourDef; steps: TourStep[]; index: number; manual: boolean };

const marks = (target: TourStep["target"]): string[] => (target === undefined ? [] : Array.isArray(target) ? target : [target]);

/** jsdom and other layout-less hosts report no sizes, so there everything counts as shown. */
const hasLayout = () => document.documentElement.clientWidth > 0;

function isShown(el: Element): boolean {
  if (!hasLayout()) return true;
  const r = el.getBoundingClientRect();
  return r.width > 0 || r.height > 0;
}

/** The first element on screen for a step, skipping any inside the tour itself. */
function findTarget(step: TourStep): Element | null {
  for (const mark of marks(step.target)) {
    for (const el of Array.from(document.querySelectorAll(`[data-tour="${mark}"]`))) {
      if (!el.closest("[data-tour-overlay]") && isShown(el)) return el;
    }
  }
  return null;
}

const stepIsShown = (step: TourStep) => step.target === undefined || step.keepWithoutTarget === true || findTarget(step) !== null;

/** True while another dialog or sheet is open, or about to be, so a tour doesn't open over it. */
function dialogOpen(): boolean {
  if (document.querySelector("[data-tour-wait]")) return true;
  return Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]')).some((el) => !el.closest("[data-tour-overlay]"));
}

function tourForPath(tours: TourDef[], pathname: string): TourDef | undefined {
  return tours.find((t) => t.paths.some((p) => matchPath({ path: p, end: true }, pathname)));
}

function useTourState(userId: string): TourState {
  const get = useCallback(() => readTours(userId), [userId]);
  return useSyncExternalStore(subscribeTours, get, get);
}

/**
 * Runs screen tours for one area of the app. The first visit to a screen opens its tour once the
 * screen has its parts on show; finishing or skipping it is recorded so it doesn't open again.
 * In the healer area, an unread What's new update gets a one-step tour pointing at the tab.
 * Tours never open over another dialog, and never open by themselves once turned off.
 */
export function TourProvider({ area, children }: { area: TourArea; children: ReactNode }) {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const userId = user?.id ? String(user.id) : "";
  const state = useTourState(userId || "anonymous");
  const tours = useMemo(() => ALL_TOURS.filter((t) => t.area === area), [area]);
  const currentTour = tourForPath(tours, pathname);
  const [active, setActive] = useState<ActiveTour | null>(null);
  const [rect, setRect] = useState<TourRect | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  // One tour per visit to a screen, so a finished screen tour isn't followed straight away by another.
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const shownOn = useRef<string | null>(null);

  const open = useCallback((def: TourDef, manual: boolean) => {
    const steps = def.steps.filter(stepIsShown);
    if (steps.length === 0) return false;
    setActive({ def, steps, index: 0, manual });
    shownOn.current = pathRef.current;
    emitTourEvent({ type: "started", tourId: def.id, version: def.version, total: steps.length });
    return true;
  }, []);

  const end = useCallback(
    (outcome: "completed" | "skipped") => {
      const a = activeRef.current;
      if (!a) return;
      setActive(null);
      setRect(null);
      if (!userId) return;
      recordTourEnd(userId, a.def.id, outcome, a.def.version, a.index + 1, a.steps.length);
      const latest = latestWhatsNew();
      if (a.def.id === WHATS_NEW_TOUR_ID && latest) markWhatsNewAnnounced(userId, latest.id);
    },
    [userId],
  );

  // A tour belongs to the screen it opened on: leaving the screen closes it without recording it,
  // so it opens again next time.
  const openedOn = useRef(pathname);
  useEffect(() => {
    if (active && openedOn.current !== pathname) {
      setActive(null);
      setRect(null);
    }
    openedOn.current = pathname;
  }, [pathname, active]);

  // Opens the pending tour for this screen once it has settled.
  useEffect(() => {
    if (!userId || state.off || active || shownOn.current === pathname) return;
    const latest = latestWhatsNew();
    const candidate =
      currentTour && isTourPending(state, currentTour.id, currentTour.version)
        ? currentTour
        : area === "healer" && latest && state.whatsNewRead !== latest.id && state.whatsNewAnnounced !== latest.id && pathname !== "/whats-new"
          ? whatsNewTour()
          : undefined;
    if (!candidate) return;

    let cancelled = false;
    const started = Date.now();
    let timer = window.setTimeout(function attempt() {
      if (cancelled) return;
      const waited = Date.now() - started;
      const firstPointed = candidate.steps.find((s) => s.target !== undefined);
      const ready = !dialogOpen() && (!firstPointed || findTarget(firstPointed) !== null);
      if (ready || (waited >= WAIT_FOR_TARGETS_MS && !dialogOpen())) {
        open(candidate, false);
        return;
      }
      if (waited < WAIT_FOR_TARGETS_MS * 3) timer = window.setTimeout(attempt, POLL_MS);
    }, START_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [userId, state, active, currentTour, area, pathname, open]);

  // Keeps the highlight on the step's element as the page scrolls or resizes.
  const step = active?.steps[active.index];
  useEffect(() => {
    if (!step) return;
    emitTourEvent({ type: "step", tourId: active!.def.id, step: active!.index + 1, total: active!.steps.length });
    const el = findTarget(step);
    if (!el) {
      setRect(null);
      return;
    }
    const measure = () => {
      if (!hasLayout()) return setRect(null);
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    if (hasLayout()) {
      const r = el.getBoundingClientRect();
      if (r.top < 64 || r.bottom > window.innerHeight - 96) el.scrollIntoView?.({ block: "center", behavior: "smooth" });
    }
    measure();
    let frame = 0;
    const onMove = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
    // The step object is what changes between steps; its tour and index come with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const startTour = useCallback(
    (id: string) => {
      const def = id === WHATS_NEW_TOUR_ID ? whatsNewTour() : tours.find((t) => t.id === id);
      if (def) open(def, true);
    },
    [tours, open],
  );

  const setOff = useCallback((off: boolean) => userId && setToursOff(userId, off), [userId]);

  const value = useMemo<TourContextValue>(
    () => ({ area, state, currentTour, tours, startTour, setOff, userId }),
    [area, state, currentTour, tours, startTour, setOff, userId],
  );

  return (
    <TourContext.Provider value={value}>
      {children}
      {active && step && (
        <TourCoach
          tourName={active.def.title}
          rect={rect}
          title={step.title}
          body={step.body}
          step={active.index + 1}
          total={active.steps.length}
          onBack={active.index > 0 ? () => setActive({ ...active, index: active.index - 1 }) : undefined}
          onNext={() => (active.index + 1 >= active.steps.length ? end("completed") : setActive({ ...active, index: active.index + 1 }))}
          onSkip={() => end("skipped")}
          footer={
            !active.manual && active.index === 0 ? (
              <Button
                intent="ghost"
                size="sm"
                onClick={() => {
                  end("skipped");
                  if (userId) setToursOff(userId, true);
                }}
              >
                Don't show tours again
              </Button>
            ) : undefined
          }
        />
      )}
    </TourContext.Provider>
  );
}
