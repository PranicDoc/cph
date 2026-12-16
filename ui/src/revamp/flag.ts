/**
 * THE switch for the UI revamp. It lives only in this browser's local storage: no account setting,
 * no backend call. Off by default, so everyone sees the current UI until they turn it on in Profile.
 *
 * To remove the revamp later: delete this folder, point each route at the screen you keep, and
 * delete the screens you drop. Every place that reads the switch imports from "@/revamp".
 */
export const REVAMP_KEY = "hl.ui.revamp";

const CHANGE_EVENT = "hl:revamp-change";

export function readRevamp(): boolean {
  try {
    return localStorage.getItem(REVAMP_KEY) === "on";
  } catch {
    return false;
  }
}

export function writeRevamp(on: boolean): void {
  try {
    if (on) localStorage.setItem(REVAMP_KEY, "on");
    else localStorage.removeItem(REVAMP_KEY);
    memory = null;
  } catch {
    // storage blocked: the change still applies until the page reloads
    memory = on;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

// Fallback when storage is blocked, so the switch still works for this visit.
let memory: boolean | null = null;

export function currentRevamp(): boolean {
  return memory ?? readRevamp();
}

/** Calls back when the switch changes in this tab or another tab. */
export function subscribeRevamp(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === REVAMP_KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}
