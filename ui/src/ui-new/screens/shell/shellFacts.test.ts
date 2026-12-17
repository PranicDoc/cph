import { describe, expect, it } from "vitest";
import { planTimeLeft, roleLabel } from "./shellFacts";

describe("roleLabel", () => {
  it("names the known roles and title-cases the rest", () => {
    expect(roleLabel("HEALER")).toBe("Healer");
    expect(roleLabel("SUPADM")).toBe("Super admin");
    expect(roleLabel("CASE_REVIEWER")).toBe("Case reviewer");
    expect(roleLabel(undefined)).toBeUndefined();
  });
});

describe("planTimeLeft", () => {
  const now = new Date("2026-12-17T10:00:00Z");
  it("counts the days left and the share of a monthly period", () => {
    const left = planTimeLeft("2026-12-26T10:00:00Z", "MONTHLY", now);
    expect(left.daysLeft).toBe("9 days left");
    expect(left.periodLeft).toBeCloseTo(0.3);
  });
  it("says nothing for a plan with no end", () => {
    expect(planTimeLeft(null, "MONTHLY", now)).toEqual({});
  });
  it("says the plan ends today once the time has run out", () => {
    expect(planTimeLeft("2026-12-17T09:00:00Z", null, now)).toEqual({ daysLeft: "Ends today", periodLeft: undefined });
  });
});
