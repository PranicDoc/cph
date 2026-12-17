import type { ColumnDatum } from "@/ui-new/ds";

/** "Good evening, Asha", by the hour of the day; "Dashboard" without a name. */
export function greeting(firstName?: string, now: Date = new Date()): string {
  const hour = now.getHours();
  const prefix = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return firstName ? `${prefix}, ${firstName}` : "Dashboard";
}

/** "Thursday, 17 December", the line above the greeting. */
export function todayLine(now: Date = new Date()): string {
  return now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

const DAY = 24 * 60 * 60 * 1000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "Last session today", "yesterday", "3 days ago" or a date; "No sessions yet" without one. */
export function lastSessionLine(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "No sessions yet";
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "No sessions yet";
  const days = Math.round((startOfDay(now) - startOfDay(when)) / DAY);
  if (days <= 0) return "Last session today";
  if (days === 1) return "Last session yesterday";
  if (days < 14) return `Last session ${days} days ago`;
  return `Last session ${when.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

const isoDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** One column per day for the last `days` days, ending today, filling days with no sessions with 0. */
export function dayColumns(points: { date: string; count: number }[], days: number, now: Date = new Date()): ColumnDatum[] {
  const byDay = new Map(points.map((p) => [p.date.slice(0, 10), p.count]));
  const today = startOfDay(now);
  return Array.from({ length: days }, (_, i) => {
    const t = today - (days - 1 - i) * DAY;
    const d = new Date(t);
    const key = isoDay(t);
    return {
      key,
      label: d.toLocaleDateString("en-GB", { weekday: "short" }),
      longLabel: d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }),
      value: byDay.get(key) ?? 0,
    };
  });
}
