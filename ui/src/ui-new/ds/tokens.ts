/**
 * Design tokens for the Healing Ark component library.
 *
 * Colours live as CSS variables in ui-new/styles/new-view.css (light and dark). Components read
 * them through the Tailwind classes below, so a theme change never touches component code.
 */

/** Semantic tone shared by pills, banners, stat deltas and icons. */
export type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

/** Space scale in 4px steps; components take these names, never raw pixels. */
export type Space = "none" | "2xs" | "xs" | "sm" | "md" | "lg" | "xl" | "2xl";

export const gapClass: Record<Space, string> = {
  none: "gap-0",
  "2xs": "gap-1",
  xs: "gap-2",
  sm: "gap-3",
  md: "gap-4",
  lg: "gap-6",
  xl: "gap-8",
  "2xl": "gap-12",
};

export const paddingClass: Record<Space, string> = {
  none: "p-0",
  "2xs": "p-1",
  xs: "p-2",
  sm: "p-3",
  md: "p-4",
  lg: "p-5 sm:p-6",
  xl: "p-6 sm:p-8",
  "2xl": "p-8 sm:p-12",
};

/** Text colour per tone. */
export const toneText: Record<Tone, string> = {
  neutral: "text-[var(--color-text-light)]",
  brand: "text-[var(--hl-accent-text)]",
  success: "text-[var(--color-success)]",
  warning: "text-[var(--color-warning)]",
  danger: "text-[var(--color-danger)]",
  info: "text-[var(--hl-info-text)]",
};

/** Soft fill with readable text, for pills, chips and icon tiles. */
export const toneSoft: Record<Tone, string> = {
  neutral: "bg-[var(--hl-field)] text-[var(--color-text-light)] ring-1 ring-inset ring-[var(--hl-hair)]",
  brand: "bg-[var(--hl-primary-soft)] text-[var(--hl-accent-text)]",
  success: "bg-[color-mix(in_oklab,var(--color-success)_16%,transparent)] text-[var(--color-success)]",
  warning: "bg-[color-mix(in_oklab,var(--color-warning)_16%,transparent)] text-[var(--color-warning)]",
  danger: "bg-[color-mix(in_oklab,var(--color-danger)_16%,transparent)] text-[var(--color-danger)]",
  info: "bg-[var(--hl-info-soft)] text-[var(--hl-info-text)]",
};

/** Solid dot colour per tone. */
export const toneDot: Record<Tone, string> = {
  neutral: "bg-[var(--color-text-light)]",
  brand: "bg-[var(--color-primary)]",
  success: "bg-[var(--color-success)]",
  warning: "bg-[var(--color-warning)]",
  danger: "bg-[var(--color-danger)]",
  info: "bg-sky-500",
};
