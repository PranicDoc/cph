import { lazy, Suspense, type ComponentType } from "react";
import { useRevamp } from "./useRevamp";

export type ScreenLoader<P> = () => Promise<{ default: ComponentType<P> }>;

/** Wraps a component that is already loaded so it can stand where a loader is expected. */
export const loaded =
  <P,>(Component: ComponentType<P>): ScreenLoader<P> =>
  () =>
    Promise.resolve({ default: Component });

/**
 * Shows the revamped screen when the switch is on and the current one otherwise. Both get the same
 * props and route, and each look's code downloads only when it is first shown.
 */
export function withRevamp<P extends object>(loadCurrent: ScreenLoader<P>, loadRevamp: ScreenLoader<P>): ComponentType<P> {
  const Current = lazy(loadCurrent);
  const Revamped = lazy(loadRevamp);
  function RevampOrCurrent(props: P) {
    const { enabled } = useRevamp();
    const Screen = (enabled ? Revamped : Current) as unknown as ComponentType<P>;
    return (
      <Suspense fallback={null}>
        <Screen {...props} />
      </Suspense>
    );
  }
  return RevampOrCurrent;
}
