import type { AdminPackage, AdminPrice } from "../../hooks/admin/useAdminPackages";
import type { BillingCycle } from "../../hooks/useCreditPackages";
import { offerMessage, rupees } from "../../lib/plans";
import { HlField, HlSwitch } from "../components/Controls";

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
export function pricesToSave(drafts: PriceDrafts): { prices: AdminPrice[] } | { error: string } {
  const prices: AdminPrice[] = [];
  for (const { cycle, label } of CYCLES) {
    const d = drafts[cycle];
    if (!d.offered) continue;
    if (d.list.trim() === "") return { error: `${label}: enter the actual price.` };
    const list = toPaise(d.list);
    const offer = d.offer.trim() === "" ? null : toPaise(d.offer);
    if (offer !== null && (offer <= 0 || offer >= list)) {
      return { error: `${label}: the offer price must be above 0 and below the actual price.` };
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

export function PriceBlock({
  cycle, label, per, draft, onChange,
}: {
  cycle: BillingCycle;
  label: string;
  per: string;
  draft: PriceDraft;
  onChange: (next: PriceDraft) => void;
}) {
  const set = (patch: Partial<PriceDraft>) => onChange({ ...draft, ...patch });
  const id = (field: string) => `pf-${cycle}-${field}`;
  const list = toPaise(draft.list);
  const offer = toPaise(draft.offer);
  const firstOnly = offer > 0 && offer < list && cycle !== "ONE_TIME"
    ? offerMessage({
        billing_cycle: cycle, list_price_paise: list, price_paise: offer, renewal_price_paise: list,
        offer_tag: null, credits: 0, purchasable: true,
      })
    : "";
  return (
    <div className="surface card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div style={{ fontWeight: 600 }}>{label}</div>
        <HlSwitch label={`Sell ${label}`} checked={draft.offered} onChange={(offered) => set({ offered })} />
      </div>
      {draft.offered && (
        <>
          <div className="row2">
            <HlField label="Actual price (₹)" htmlFor={id("list")}>
              <input id={id("list")} className="input num" type="number" min="0" step="0.01" value={draft.list} onChange={(e) => set({ list: e.target.value })} />
            </HlField>
            <HlField label="Offer price (₹)" htmlFor={id("offer")} help="Empty = no offer.">
              <input id={id("offer")} className="input num" type="number" min="0" step="0.01" value={draft.offer} onChange={(e) => set({ offer: e.target.value })} />
            </HlField>
          </div>
          <div className="row2">
            <HlField label={`Credits per ${per}`} htmlFor={id("credits")}>
              <input id={id("credits")} className="input num" type="number" min="0" value={draft.credits} onChange={(e) => set({ credits: e.target.value })} />
            </HlField>
            <HlField label="Offer tag" htmlFor={id("tag")} help="e.g. Opening offer">
              <input id={id("tag")} className="input" maxLength={30} value={draft.tag} onChange={(e) => set({ tag: e.target.value })} />
            </HlField>
          </div>
          {firstOnly && (
            <div className="help">
              With the {per}ly offer flag off, healers see: <b>{firstOnly}</b>. With it on: {rupees(offer)} every {per}.
            </div>
          )}
        </>
      )}
    </div>
  );
}
