import { useCallback, useSyncExternalStore } from "react";

/** Matches the phone layout in DESIGN.md: below 768px the app uses the tab bar and bottom sheets. */
export const PHONE_QUERY = "(max-width: 767px)";

const canMatch = () => typeof window !== "undefined" && typeof window.matchMedia === "function";

/** True while the media query matches. Server render and test runs without matchMedia get false. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!canMatch()) return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query]
  );
  return useSyncExternalStore(
    subscribe,
    () => (canMatch() ? window.matchMedia(query).matches : false),
    () => false
  );
}

/** True on phone widths. */
export function useIsPhone(): boolean {
  return useMediaQuery(PHONE_QUERY);
}
