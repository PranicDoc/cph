/**
 * Tour and What's new progress, kept per signed-in person in this browser's local storage, like the
 * revamp switch: no backend call. Everything that reads or writes it goes through this module, so
 * moving it to the server later means changing only this file.
 *
 * It tracks, for each tour, whether the person finished or skipped it, how far they got, which
 * version they saw and when; whether they turned tours off; and the newest What's new update they
 * have read and been shown. Each change is also sent as an "hl:tour" window event (see TourEvent),
 * so an analytics tool can listen without touching the tours.
 */

export type TourOutcome = "completed" | "skipped";

export type TourRecord = {
  outcome: TourOutcome;
  /** Tour version seen; a tour whose definition has a higher version shows again. */
  version: number;
  /** Steps shown before it ended, and how many it had. */
  reached: number;
  total: number;
  /** ISO time it ended. */
  at: string;
};

export type TourState = {
  /** The person turned automatic tours off. They can still start one from Profile. */
  off: boolean;
  tours: Record<string, TourRecord>;
  /** Id of the newest What's new update they opened the page after. */
  whatsNewRead?: string;
  /** Id of the newest What's new update its short tour was shown for. */
  whatsNewAnnounced?: string;
};

export type TourEvent =
  | { type: "started"; tourId: string; version: number; total: number }
  | { type: "step"; tourId: string; step: number; total: number }
  | { type: "completed" | "skipped"; tourId: string; version: number; reached: number; total: number }
  | { type: "tours-off" | "tours-on" | "tours-reset" }
  | { type: "whats-new-read" | "whats-new-announced"; entryId: string };

export const TOUR_EVENT = "hl:tour";
const CHANGE_EVENT = "hl:tour-store";
const keyFor = (userId: string) => `hl.tours.v1:${userId}`;

const empty = (): TourState => ({ off: false, tours: {} });

// Fallback when storage is blocked, so progress still holds for this visit.
const memory = new Map<string, TourState>();
// Same object for the same stored text, as useSyncExternalStore needs a stable snapshot.
const cache = new Map<string, { raw: string | null; state: TourState }>();

export function readTours(userId: string): TourState {
  if (memory.has(userId)) return memory.get(userId)!;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(keyFor(userId));
  } catch {
    return empty();
  }
  const hit = cache.get(userId);
  if (hit && hit.raw === raw) return hit.state;
  let state = empty();
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<TourState>;
      state = { off: parsed.off === true, tours: parsed.tours ?? {}, whatsNewRead: parsed.whatsNewRead, whatsNewAnnounced: parsed.whatsNewAnnounced };
    } catch {
      state = empty();
    }
  }
  cache.set(userId, { raw, state });
  return state;
}

function write(userId: string, next: TourState, event?: TourEvent) {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(next));
    memory.delete(userId);
  } catch {
    memory.set(userId, next);
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
  if (event) emitTourEvent(event);
}

export function emitTourEvent(event: TourEvent) {
  window.dispatchEvent(new CustomEvent<TourEvent>(TOUR_EVENT, { detail: event }));
}

/** Calls back when tour progress changes in this tab or another. */
export function subscribeTours(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key?.startsWith("hl.tours.")) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** True when the tour has not been finished or skipped at this version. */
export function isTourPending(state: TourState, tourId: string, version: number): boolean {
  const rec = state.tours[tourId];
  return !rec || rec.version < version;
}

export function recordTourEnd(userId: string, tourId: string, outcome: TourOutcome, version: number, reached: number, total: number) {
  const state = readTours(userId);
  const record: TourRecord = { outcome, version, reached, total, at: new Date().toISOString() };
  write(userId, { ...state, tours: { ...state.tours, [tourId]: record } }, { type: outcome, tourId, version, reached, total });
}

export function setToursOff(userId: string, off: boolean) {
  write(userId, { ...readTours(userId), off }, { type: off ? "tours-off" : "tours-on" });
}

/** Forgets every finished and skipped tour, so each screen's tour shows again. */
export function resetTours(userId: string) {
  const state = readTours(userId);
  write(userId, { ...state, off: false, tours: {} }, { type: "tours-reset" });
}

export function markWhatsNewRead(userId: string, entryId: string) {
  const state = readTours(userId);
  if (state.whatsNewRead === entryId && state.whatsNewAnnounced === entryId) return;
  // Reading the page also counts as having been shown the updates.
  write(userId, { ...state, whatsNewRead: entryId, whatsNewAnnounced: entryId }, { type: "whats-new-read", entryId });
}

export function markWhatsNewAnnounced(userId: string, entryId: string) {
  const state = readTours(userId);
  if (state.whatsNewAnnounced === entryId) return;
  write(userId, { ...state, whatsNewAnnounced: entryId }, { type: "whats-new-announced", entryId });
}
