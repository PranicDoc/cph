import { describe, expect, it } from "vitest";
import { cardsFor, hasCycles, offerMessage, pricesOf, rupees } from "./plans";
import type { PackageResponse, PlanPrice } from "../hooks/useCreditPackages";

const price = (over: Partial<PlanPrice>): PlanPrice => ({
  billing_cycle: "YEARLY", list_price_paise: 600000, price_paise: 500000, renewal_price_paise: 600000,
  offer_tag: "Opening offer", credits: 25, purchasable: true, ...over,
});
const pkg = (name: string, order: number, prices?: PlanPrice[]): PackageResponse => ({
  id: name, name, credits: 5, price_paise: 100, currency: "INR", active: true, display_order: order,
  validity_value: null, validity_unit: null, prices,
});

describe("plans", () => {
  it("says when the offer is for the first period only", () => {
    expect(offerMessage(price({}))).toBe("₹5,000 for the first year, then ₹6,000 per year");
  });

  it("says when the offer applies every period", () => {
    expect(offerMessage(price({ billing_cycle: "MONTHLY", list_price_paise: 50000, price_paise: 45000, renewal_price_paise: 45000 })))
      .toBe("₹450 every month you buy it");
  });

  it("calls a free first period Free", () => {
    expect(offerMessage(price({ price_paise: 0 }))).toBe("Free for the first year, then ₹6,000 per year");
  });

  it("says nothing without an offer", () => {
    expect(offerMessage(price({ price_paise: 600000 }))).toBe("");
  });

  it("shows a cycle's prices and keeps one-time plans under both switch positions", () => {
    const list = [
      pkg("PRO", 3, [price({ billing_cycle: "MONTHLY" }), price({ billing_cycle: "YEARLY" })]),
      pkg("TRIAL", 1),
      pkg("MONTH_ONLY", 2, [price({ billing_cycle: "MONTHLY" })]),
    ];

    expect(cardsFor(list, "YEARLY").map((c) => c.pkg.name)).toEqual(["TRIAL", "PRO"]);
    expect(cardsFor(list, "MONTHLY").map((c) => c.pkg.name)).toEqual(["TRIAL", "MONTH_ONLY", "PRO"]);
    expect(hasCycles(list)).toBe(true);
    expect(hasCycles([pkg("TRIAL", 1)])).toBe(false);
  });

  it("treats an old response as one one-time price", () => {
    expect(pricesOf(pkg("OLD", 1))[0]).toMatchObject({ billing_cycle: "ONE_TIME", price_paise: 100, credits: 5 });
    expect(rupees(49950)).toBe("₹499.5");
  });
});
