/**
 * Changes people will notice, newest first. Add an entry here whenever a release changes what
 * healers see or do; the What's new tab gets a dot and a short tour points it out until they have
 * read it. Keep each one in plain words about what it means for them, not how it was built. An
 * entry's id must never change once released, since people's "read" mark is kept against it.
 */
export type WhatsNewEntry = {
  id: string;
  /** ISO date it reached people. */
  date: string;
  title: string;
  summary: string;
  points: string[];
};

export const WHATS_NEW: WhatsNewEntry[] = [
  {
    id: "2026-12-tours",
    date: "2026-12-17",
    title: "Screen tours and this What's new page",
    summary: "Each screen now has a short tour that shows what is where, and this page lists every change you'll notice.",
    points: [
      "A short tour opens the first time you visit a screen. Skip it any time, or turn tours off in Profile.",
      "Replay a screen's tour with the compass button at the top of the screen.",
      "A dot on What's new means there's something you haven't read yet.",
    ],
  },
  {
    id: "2026-12-cards",
    date: "2026-12-17",
    title: "Neater lists on phones",
    summary: "Status labels and buttons on patient, report, review and submission cards no longer cover each other.",
    points: [
      "Labels and buttons wrap onto their own line when a card is narrow.",
      "Tap anywhere on a card to open it, and tap a button to use it.",
      "Longer details wrap instead of being cut off.",
    ],
  },
  {
    id: "2026-12-errors",
    date: "2026-12-16",
    title: "Clearer form errors",
    summary: "When something in a form needs fixing, the field turns red and says exactly what to change.",
    points: [
      "Messages name the field and the fix, instead of a general \"validation failed\".",
      "Every field with a problem is outlined in red.",
    ],
  },
];

export const latestWhatsNew = (): WhatsNewEntry | undefined => WHATS_NEW[0];

/** True when there is an update newer than the one last read. */
export function hasUnreadWhatsNew(readId: string | undefined): boolean {
  const latest = latestWhatsNew();
  return Boolean(latest && latest.id !== readId);
}
