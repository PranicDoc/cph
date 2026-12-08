import type { PackageResponse, PlanPrice, BillingCycle } from "../hooks/useCreditPackages";
import { formatValidity } from "./validity";

export type ToggleCycle = Exclude<BillingCycle, "ONE_TIME">;

export const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: paise % 100 ? 2 : 0 })}`;

const UNIT: Record<ToggleCycle, string> = { MONTHLY: "month", YEARLY: "year" };

/** A package's prices; a server that predates per-cycle prices gives one one-time price. */
export function pricesOf(pkg: PackageResponse): PlanPrice[] {
  if (pkg.prices?.length) return pkg.prices;
  return [{
    billing_cycle: "ONE_TIME",
    list_price_paise: pkg.price_paise,
    price_paise: pkg.price_paise,
    renewal_price_paise: pkg.price_paise,
    offer_tag: null,
    credits: pkg.credits,
    purchasable: true,
  }];
}

/** Whether any package is sold monthly or yearly, i.e. whether the switch is worth showing. */
export const hasCycles = (packages: PackageResponse[]) =>
  packages.some((p) => pricesOf(p).some((x) => x.billing_cycle !== "ONE_TIME"));

export interface PlanCard {
  pkg: PackageResponse;
  price: PlanPrice;
}

/** What to show under a switch position: that cycle's prices, plus one-time plans under both. */
export function cardsFor(packages: PackageResponse[], cycle: ToggleCycle): PlanCard[] {
  return [...packages]
    .sort((a, b) => a.display_order - b.display_order)
    .flatMap((pkg) => {
      const prices = pricesOf(pkg);
      const price = prices.find((p) => p.billing_cycle === cycle)
        ?? prices.find((p) => p.billing_cycle === "ONE_TIME");
      return price ? [{ pkg, price }] : [];
    });
}

export const perLabel = (price: PlanPrice) =>
  price.billing_cycle === "ONE_TIME" ? "" : `per ${UNIT[price.billing_cycle]}`;

/**
 * How long the offer lasts, from the amounts the server will charge: either every period, or the
 * first period and then another price. Empty when there is no offer.
 */
export function offerMessage(price: PlanPrice): string {
  if (price.billing_cycle === "ONE_TIME" || price.price_paise >= price.list_price_paise) return "";
  const unit = UNIT[price.billing_cycle];
  if (price.price_paise === 0) {
    return `Free for the first ${unit}, then ${rupees(price.renewal_price_paise)} per ${unit}`;
  }
  return price.renewal_price_paise === price.price_paise
    ? `${rupees(price.price_paise)} every ${unit} you buy it`
    : `${rupees(price.price_paise)} for the first ${unit}, then ${rupees(price.renewal_price_paise)} per ${unit}`;
}

/** How long a purchase lasts, in words. */
export function lasts(card: PlanCard): string {
  if (card.price.billing_cycle === "MONTHLY") return "1 month";
  if (card.price.billing_cycle === "YEARLY") return "1 year";
  return formatValidity(card.pkg.validity_value, card.pkg.validity_unit);
}
