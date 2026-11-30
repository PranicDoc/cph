import { describe, expect, it } from "vitest";
import { couponStatus, draftFrom, toInput, type Coupon } from "./coupons";

const saved: Coupon = {
  id: "c1", code: "LAUNCH", discount_type: "FLAT", discount_value: 10050, max_discount_paise: null,
  valid_from: "2026-11-30T18:30:00Z", expires_at: "2026-12-31T18:29:59Z", duration_months: 0, active: true,
  max_redemptions: null, per_account_limit: null, billing_cycles: [], package_ids: [], uses: 0,
};

describe("coupon form values", () => {
  it("round-trips a saved coupon: rupees, Indian days, and no limits", () => {
    const draft = draftFrom(saved);
    expect(draft).toMatchObject({ value: "100.5", from: "2026-12-01", until: "2026-12-31", months: "", perAccount: "" });
    expect(toInput(draft)).toMatchObject({
      discount_value: 10050, valid_from: "2026-11-30T18:30:00.000Z", expires_at: "2026-12-31T18:29:59.000Z",
      duration_months: 0, per_account_limit: null, max_redemptions: null,
    });
  });

  it("starts a new coupon at one use per healer and keeps a percentage as typed", () => {
    const input = toInput({ ...draftFrom(), code: " save20 ", value: "20", cap: "500" });
    expect(input).toMatchObject({
      code: "SAVE20", discount_value: 20, max_discount_paise: 50000, per_account_limit: 1, expires_at: null,
    });
  });

  it("says whether a coupon can be used now", () => {
    const at = (day: string) => new Date(day).getTime();
    expect(couponStatus(saved, at("2026-12-15"))).toBe("Active");
    expect(couponStatus(saved, at("2026-11-01"))).toBe("Scheduled");
    expect(couponStatus(saved, at("2027-01-02"))).toBe("Expired");
    expect(couponStatus({ ...saved, active: false }, at("2026-12-15"))).toBe("Off");
  });
});
