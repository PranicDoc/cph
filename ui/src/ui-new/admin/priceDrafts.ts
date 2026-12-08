import type { AdminPackage, AdminPrice } from "../../hooks/admin/useAdminPackages";
import { isBuiltInFreePlan, type BillingCycle } from "../../hooks/useCreditPackages";

/** One billing period as typed by the admin, in rupees. */
export interface PriceDraft {
  offered: boolean;
  list: string;
  offer: string;
  credits: string;
  tag: string;
}

export type PriceDrafts = Record<BillingCycle, PriceDraft>;

export const CYCLES: { cycle: BillingCycle; label: string; per: string }[] = [
  { cycle: "YEARLY", label: "Yearly", per: "year" },
  { cycle: "MONTHLY", label: "Monthly", per: "month" },
  { cycle: "ONE_TIME", label: "One-time (free plan, trial or fixed validity)", per: "purchase" },
];

const empty: PriceDraft = { offered: false, list: "", offer: "", credits: "", tag: "" };
const toRupees = (paise: number | null | undefined) => (paise == null ? "" : String(paise / 100));
const toPaise = (text: string) => Math.round((parseFloat(text) || 0) * 100);

export function draftsFrom(pkg?: AdminPackage): PriceDrafts {
  const drafts: PriceDrafts = { MONTHLY: { ...empty }, YEARLY: { ...empty }, ONE_TIME: { ...empty } };
  (pkg?.prices ?? []).forEach((p) => {
    drafts[p.billing_cycle] = {
      offered: p.active,
      list: toRupees(p.list_price_paise),
      offer: toRupees(p.offer_price_paise),
      credits: String(p.credits),
      tag: p.offer_tag ?? "",
    };
  });
  return drafts;
}

/** The prices to save, or why they can't be saved yet. */
export function pricesToSave(drafts: PriceDrafts, packageName = ""): { prices: AdminPrice[] } | { error: string } {
  const prices: AdminPrice[] = [];
  for (const { cycle, label } of CYCLES) {
    const d = drafts[cycle];
    if (!d.offered) continue;
    if (d.list.trim() === "") return { error: `${label}: enter the actual price.` };
    const list = toPaise(d.list);
    const offer = d.offer.trim() === "" ? null : toPaise(d.offer);
    if (list <= 0 && !isBuiltInFreePlan({ name: packageName })) {
      return { error: `${label}: the actual price must be above 0.` };
    }
    if (offer !== null && (offer < 0 || offer >= list)) {
      return { error: `${label}: the offer price must be 0 or more and below the actual price.` };
    }
    prices.push({
      billing_cycle: cycle,
      list_price_paise: list,
      offer_price_paise: offer,
      credits: parseInt(d.credits, 10) || 0,
      offer_tag: offer === null || d.tag.trim() === "" ? null : d.tag.trim(),
      active: true,
    });
  }
  return prices.length ? { prices } : { error: "Offer at least one price." };
}

export { toPaise };
