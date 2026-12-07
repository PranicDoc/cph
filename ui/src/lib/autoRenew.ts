import type { PlanPrice } from "../hooks/useCreditPackages";
import { rupees, type ToggleCycle } from "./plans";

/** Razorpay can't take an automatic charge above ₹15,000. */
export const AUTOPAY_MAX_PAISE = 1_500_000;

export interface CouponQuote {
  valid: boolean;
  reason: string | null;
  message: string | null;
  price_paise: number;
  discount_paise: number;
  final_price_paise: number;
  renewal_price_paise: number;
  duration_months: number;
}

export interface RenewalTerms {
  firstPaise: number;
  recurringPaise: number;
  /** How many payments auto-renew takes before it stops, when a coupon covers several; else null. */
  stopsAfter: number | null;
}

/**
 * What auto-renew will charge. This mirrors creditService's SubscriptionSchedule so the buyer reads
 * the terms before agreeing; the server computes the amounts actually charged.
 */
export function renewalTerms(price: PlanPrice, coupon: CouponQuote | null): RenewalTerms {
  const discount = coupon?.discount_paise ?? 0;
  const firstBefore = coupon?.price_paise ?? price.price_paise;
  const renewalBefore = coupon?.renewal_price_paise ?? price.renewal_price_paise;
  const periodMonths = price.billing_cycle === "YEARLY" ? 12 : 1;
  const discounted = discount > 0 ? Math.max(1, Math.ceil((coupon?.duration_months ?? 0) / periodMonths)) : 0;
  const firstPaise = firstBefore - discount;
  if (discounted > 1) {
    return {
      firstPaise,
      recurringPaise: Math.max(renewalBefore - discount, Math.min(renewalBefore, 100)),
      stopsAfter: discounted,
    };
  }
  return { firstPaise, recurringPaise: renewalBefore, stopsAfter: null };
}

export const canAutoRenew = (price: PlanPrice, terms: RenewalTerms) =>
  price.billing_cycle !== "ONE_TIME"
  && terms.recurringPaise > 0
  && Math.max(terms.firstPaise, terms.recurringPaise) <= AUTOPAY_MAX_PAISE;

/** The renewal terms in words. */
export function renewalSummary(cycle: ToggleCycle, terms: RenewalTerms): string {
  const unit = cycle === "YEARLY" ? "year" : "month";
  if (terms.stopsAfter) {
    const first = terms.firstPaise === terms.recurringPaise ? "" : `${rupees(terms.firstPaise)} today, then `;
    const rest = terms.firstPaise === terms.recurringPaise ? terms.stopsAfter : terms.stopsAfter - 1;
    return `${first}${rupees(terms.recurringPaise)} per ${unit} for ${rest} payment${rest === 1 ? "" : "s"}. `
      + "Auto-renew then stops, and you can subscribe again at the price at that time.";
  }
  return terms.firstPaise === terms.recurringPaise
    ? `${rupees(terms.firstPaise)} today, then the same every ${unit} until you cancel.`
    : `${rupees(terms.firstPaise)} today, then ${rupees(terms.recurringPaise)} every ${unit} until you cancel.`;
}
