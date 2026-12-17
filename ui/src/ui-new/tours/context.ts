import { createContext, useContext } from "react";
import type { TourState } from "./store";
import type { TourArea, TourDef } from "./types";

export type TourContextValue = {
  area: TourArea;
  state: TourState;
  /** The tour for the screen on show, if it has one. */
  currentTour?: TourDef;
  /** Tours for this area of the app, for counting progress. */
  tours: TourDef[];
  startTour: (id: string) => void;
  setOff: (off: boolean) => void;
  /** Id progress is kept under; empty until the person is known. */
  userId: string;
};

export const TourContext = createContext<TourContextValue | null>(null);

export function useTours(): TourContextValue | null {
  return useContext(TourContext);
}

