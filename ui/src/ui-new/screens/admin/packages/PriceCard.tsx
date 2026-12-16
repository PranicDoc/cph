import type { BillingCycle } from "@/hooks/useCreditPackages";
import { offerMessage, rupees } from "@/lib/plans";
import { toPaise, type PriceDraft } from "@/ui-new/admin/priceDrafts";
import { Card, Grid, Inline, Stack, Text, TextField, Toggle } from "@/ui-new/ds";

/** One billing period of a package: whether it is sold, its prices, credits and offer tag. */
export function PriceCard({
  cycle,
  label,
  per,
  draft,
  onChange,
}: {
  cycle: BillingCycle;
  label: string;
  per: string;
  draft: PriceDraft;
  onChange: (next: PriceDraft) => void;
}) {
  const set = (patch: Partial<PriceDraft>) => onChange({ ...draft, ...patch });
  const list = toPaise(draft.list);
  const offer = toPaise(draft.offer);
  const firstOnly =
    draft.offer.trim() !== "" && offer >= 0 && offer < list && cycle !== "ONE_TIME"
      ? offerMessage({ billing_cycle: cycle, list_price_paise: list, price_paise: offer, renewal_price_paise: list, offer_tag: null, credits: 0, purchasable: true })
      : "";
  const number = { type: "number", inputMode: "decimal" as const, min: 0, className: "tabular-nums" };

  return (
    <Card padding="md">
      <Stack gap="md">
        <Inline justify="between" gap="sm" wrap={false}>
          <Text weight="semibold">{label}</Text>
          <Toggle label={`Sell ${label}`} checked={draft.offered} onCheckedChange={(offered) => set({ offered })} />
        </Inline>
        {draft.offered && (
          <>
            <Grid columns={2} gap="md">
              <TextField label="Actual price (₹)" step="0.01" {...number} value={draft.list} onChange={(e) => set({ list: e.target.value })} />
              <TextField label="Offer price (₹)" help="Empty means no offer. 0 means free the first time." step="0.01" {...number} value={draft.offer} onChange={(e) => set({ offer: e.target.value })} />
            </Grid>
            <Grid columns={2} gap="md">
              <TextField label={`Credits per ${per}`} {...number} value={draft.credits} onChange={(e) => set({ credits: e.target.value })} />
              <TextField label="Offer tag" help="For example, Opening offer." maxLength={30} value={draft.tag} onChange={(e) => set({ tag: e.target.value })} />
            </Grid>
            {firstOnly && (
              <Text size="sm" tone="muted">
                {offer === 0
                  ? `Healers see: ${firstOnly}. A free offer is never repeated.`
                  : `With the ${per}ly offer flag off, healers see: ${firstOnly}. With it on: ${rupees(offer)} every ${per}.`}
              </Text>
            )}
          </>
        )}
      </Stack>
    </Card>
  );
}
