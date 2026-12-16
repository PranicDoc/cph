import { useSyncExternalStore } from "react";
import { useUiVersion } from "@/ui-version";
import { currentRevamp, subscribeRevamp, writeRevamp } from "./flag";

/**
 * Whether the revamped UI is showing, and the one way to change it. The revamp builds on the new
 * view's styles, so the classic kill switch (VITE_NEW_VIEW=off) also turns it off.
 */
export function useRevamp() {
  const { isNewView } = useUiVersion();
  const stored = useSyncExternalStore(subscribeRevamp, currentRevamp, () => false);
  return {
    enabled: isNewView && stored,
    /** False only when the classic kill switch is on. */
    available: isNewView,
    setEnabled: writeRevamp,
  };
}
