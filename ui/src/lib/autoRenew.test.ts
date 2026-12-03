import { describe, expect, it } from "vitest";
import { renewalTerms, type CouponQuote } from "./autoRenew";
import type { PlanPrice } from "../hooks/useCreditPackages";

const price = (cycle: "MONTHLY" | "YEARLY", now: number, renewal: number) =>
  ({ billing_cycle: cycle, price_paise: now, renewal_price_paise: renewal }) as PlanPrice;
const coupon = (now: number, renewal: number, off: number, months: number) =>
  ({ price_paise: now, renewal_price_paise: renewal, discount_paise: off, duration_months: months }) as CouponQuote;

// The same cases as creditService's SubscriptionSchedule.
describe("renewalTerms", () => {
  it("charges the first-period offer once, then the renewal price", () => {
    expect(renewalTerms(price("YEARLY", 500000, 600000), null))
      .toEqual({ firstPaise: 500000, recurringPaise: 600000, stopsAfter: null });
  });

  it("takes a one-time coupon off the first payment only", () => {
    expect(renewalTerms(price("MONTHLY", 50000, 50000), coupon(50000, 50000, 10000, 0)))
      .toEqual({ firstPaise: 40000, recurringPaise: 50000, stopsAfter: null });
  });

  it("stops after the discounted payments when a coupon covers several", () => {
    expect(renewalTerms(price("MONTHLY", 50000, 50000), coupon(50000, 50000, 10000, 3)))
      .toEqual({ firstPaise: 40000, recurringPaise: 40000, stopsAfter: 3 });
    expect(renewalTerms(price("YEARLY", 500000, 600000), coupon(500000, 600000, 100000, 24)))
      .toEqual({ firstPaise: 400000, recurringPaise: 500000, stopsAfter: 2 });
  });
});
