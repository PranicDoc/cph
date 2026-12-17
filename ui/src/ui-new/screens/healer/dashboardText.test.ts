import { describe, expect, it } from "vitest";
import { dayColumns, greeting, lastSessionLine } from "./dashboardText";

const now = new Date(2026, 11, 17, 19, 0);

describe("dashboard text", () => {
  it("greets by the hour", () => {
    expect(greeting("Asha", now)).toBe("Good evening, Asha");
    expect(greeting(undefined, now)).toBe("Dashboard");
  });

  it("says how long ago the last session was", () => {
    expect(lastSessionLine(null, now)).toBe("No sessions yet");
    expect(lastSessionLine("2026-12-17", now)).toBe("Last session today");
    expect(lastSessionLine("2026-12-16", now)).toBe("Last session yesterday");
    expect(lastSessionLine("2026-12-12", now)).toBe("Last session 5 days ago");
    expect(lastSessionLine("2026-11-02", now)).toBe("Last session 2 Nov");
  });

  it("fills a week of columns, ending today, with zero for quiet days", () => {
    const cols = dayColumns([{ date: "2026-12-17", count: 4 }, { date: "2026-12-12", count: 2 }], 7, now);
    expect(cols).toHaveLength(7);
    expect(cols.map((c) => c.value)).toEqual([0, 2, 0, 0, 0, 0, 4]);
    expect(cols[6].label).toBe("Thu");
  });
});
