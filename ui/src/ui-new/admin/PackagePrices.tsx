import type { BillingCycle } from "../../hooks/useCreditPackages";
import { offerMessage, rupees } from "../../lib/plans";
import { HlField, HlSwitch } from "../components/Controls";
import { toPaise, type PriceDraft } from "./priceDrafts";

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
  const firstOnly = draft.offer.trim() !== "" && offer >= 0 && offer < list && cycle !== "ONE_TIME"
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
            <HlField label="Offer price (₹)" htmlFor={id("offer")} help="Empty = no offer. 0 = free first time.">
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
              {offer === 0 ? (
                <>Healers see: <b>{firstOnly}</b>. A free offer is never repeated.</>
              ) : (
                <>With the {per}ly offer flag off, healers see: <b>{firstOnly}</b>. With it on: {rupees(offer)} every {per}.</>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
