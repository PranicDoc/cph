import { useEffect, useState, type CSSProperties } from "react";

/** Below this the panes get too short to use, so the page scrolls instead. */
const MIN_HEIGHT = 520;
const BOTTOM_GAP = 24;

/**
 * Height that fills the window from the element's top edge, on wide screens only, so its own panes
 * can scroll while the rest of the page stays put. Measured, because the two app shells have
 * headers of different heights. Give the first value to the element's `ref`.
 */
export function useFillViewportHeight() {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [style, setStyle] = useState<CSSProperties | undefined>(undefined);

  useEffect(() => {
    if (!el) return;
    const update = () => {
      if (!window.matchMedia?.("(min-width: 1024px)").matches) {
        setStyle(undefined);
        return;
      }
      const top = el.getBoundingClientRect().top + window.scrollY;
      setStyle({ height: Math.max(MIN_HEIGHT, window.innerHeight - top - BOTTOM_GAP) });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [el]);

  return [setEl, style] as const;
}
