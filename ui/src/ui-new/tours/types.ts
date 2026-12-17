/** Which app a tour belongs to: the healer screens under "/" or the admin screens under "/admin". */
export type TourArea = "healer" | "admin";

export type TourStep = {
  /**
   * data-tour mark of the element to light up, or several in order of preference (the first one
   * shown on screen wins, so one step can point at the sidebar on a computer and the tab bar on a
   * phone). Leave it out for a step about the whole screen. A step whose mark is not on screen is
   * left out of the tour, so a screen without, say, a search box simply skips that step.
   */
  target?: string | string[];
  /** Keep the step, as a card in the middle of the screen, when its mark is not on screen. */
  keepWithoutTarget?: boolean;
  title: string;
  body: string;
};

export type TourDef = {
  id: string;
  /** Raise it when the screen changes enough that people should see the tour again. */
  version: number;
  /** Short name shown on the tour card, such as "Patients". */
  title: string;
  area: TourArea;
  /** Route patterns, as react-router writes them, that this tour is for. */
  paths: string[];
  steps: TourStep[];
};
