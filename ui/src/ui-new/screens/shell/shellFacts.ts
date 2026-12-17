/** Small facts the app shell shows in the sidebar, kept apart so they can be tested alone. */

const ROLE_LABELS: Record<string, string> = { HEALER: "Healer", ADMIN: "Admin", SUPADM: "Super admin" };

/** "HEALER" as "Healer"; a role without a set name is title-cased. */
export function roleLabel(role?: string | null): string | undefined {
  if (!role) return undefined;
  return ROLE_LABELS[role] ?? role.charAt(0) + role.slice(1).toLowerCase().replace(/_/g, " ");
}

const DAY = 24 * 60 * 60 * 1000;
const CYCLE_DAYS = { MONTHLY: 30, YEARLY: 365 } as const;

/** Days until the plan ends, and the share of its period still to run, from the credit account. */
export function planTimeLeft(expiresAt: string | null | undefined, cycle: "MONTHLY" | "YEARLY" | null | undefined, now = new Date()) {
  if (!expiresAt) return {};
  const days = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now.getTime()) / DAY));
  const daysLeft = days === 0 ? "Ends today" : days === 1 ? "1 day left" : `${days} days left`;
  const periodLeft = cycle ? Math.min(1, days / CYCLE_DAYS[cycle]) : undefined;
  return { daysLeft, periodLeft };
}
