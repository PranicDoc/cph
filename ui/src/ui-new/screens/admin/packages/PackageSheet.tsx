import { useState } from "react";
import { useCreatePackage, useUpdatePackage, type AdminPackage, type CreatePackagePayload } from "@/hooks/admin/useAdminPackages";
import { extractDetail } from "@/lib/utils";
import { VALIDITY_UNITS, type ValidityUnit } from "@/lib/validity";
import { CYCLES, draftsFrom, pricesToSave } from "@/ui-new/admin/priceDrafts";
import { Banner, Button, Grid, Inline, ResponsiveSheet, SelectField, Stack, SwitchRow, Text, TextField } from "@/ui-new/ds";
import { PriceCard } from "./PriceCard";

type Draft = {
  name: string;
  credits: string;
  pricePaise: string;
  currency: string;
  order: string;
  validity: string;
  unit: ValidityUnit;
  active: boolean;
};

const draftFrom = (p?: AdminPackage): Draft => ({
  name: p?.name ?? "",
  credits: String(p?.credits ?? 0),
  pricePaise: String(p?.price_paise ?? 0),
  currency: p?.currency ?? "INR",
  order: String(p?.display_order ?? 0),
  validity: String(p?.validity_value ?? 0),
  unit: (p?.validity_unit ?? "DAYS") as ValidityUnit,
  active: p?.active ?? true,
});

/**
 * Creates or edits a plan in a side panel. With checkout on, each billing period has its own prices;
 * otherwise the plan has one price in paise and one credit count.
 */
export function PackageSheet({
  initial,
  checkout,
  onClose,
  onDelete,
}: {
  initial?: AdminPackage;
  checkout: boolean;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const [d, setD] = useState(() => draftFrom(initial));
  const [drafts, setDrafts] = useState(() => draftsFrom(initial));
  const [error, setError] = useState("");
  const create = useCreatePackage();
  const update = useUpdatePackage();
  const pending = create.isPending || update.isPending;
  const set = <K extends keyof Draft>(field: K, value: Draft[K]) => setD((c) => ({ ...c, [field]: value }));
  const number = { type: "number", inputMode: "numeric" as const, className: "tabular-nums" };

  const submit = async () => {
    setError("");
    let payload: CreatePackagePayload = {
      name: d.name,
      credits: parseInt(d.credits, 10) || 0,
      price_paise: parseInt(d.pricePaise, 10) || 0,
      currency: d.currency,
      display_order: parseInt(d.order, 10) || 0,
      validity_value: parseInt(d.validity, 10) || 0,
      validity_unit: d.unit,
    };
    if (checkout) {
      const checked = pricesToSave(drafts, d.name);
      if ("error" in checked) {
        setError(checked.error);
        return;
      }
      // The server takes the package's own price and credits from its main period.
      const main = checked.prices[0];
      payload = { ...payload, credits: main.credits, price_paise: main.list_price_paise, prices: checked.prices };
    }
    try {
      if (initial) {
        await update.mutateAsync({ id: initial.id, payload: { ...payload, ...(d.active !== initial.active ? { active: d.active } : {}) } });
      } else {
        await create.mutateAsync(payload);
      }
      onClose();
    } catch (e) {
      setError(extractDetail(e) || "Failed to save package.");
    }
  };

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      placement="side"
      title={initial ? "Edit package" : "New package"}
      description={`${initial ? `${initial.name} · ` : ""}Changes apply to new purchases only.`}
      footer={
        <>
          <Button intent="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button intent="primary" disabled={pending} onClick={() => void submit()}>
            {pending ? "Saving…" : initial ? "Save changes" : "Create package"}
          </Button>
        </>
      }
    >
      <TextField label="Package name" help="Shown to healers when they choose a plan." value={d.name} onChange={(e) => set("name", e.target.value)} />

      {checkout ? (
        CYCLES.map((c) => <PriceCard key={c.cycle} {...c} draft={drafts[c.cycle]} onChange={(next) => setDrafts((all) => ({ ...all, [c.cycle]: next }))} />)
      ) : (
        <Grid columns={2} gap="md">
          <TextField label="Credits" {...number} value={d.credits} onChange={(e) => set("credits", e.target.value)} />
          <TextField
            label="Price (paise)"
            help={`= ₹${((parseInt(d.pricePaise, 10) || 0) / 100).toFixed(2)}`}
            {...number}
            value={d.pricePaise}
            onChange={(e) => set("pricePaise", e.target.value)}
          />
        </Grid>
      )}

      {checkout && initial && (
        <Text size="sm" tone="muted">
          If a change alters what auto-renewing subscribers pay, or stops selling their billing period, auto-renew is stopped for them. They keep access until
          their period ends, are told by email and can subscribe again.
        </Text>
      )}

      <Grid columns={2} gap="md">
        <TextField
          label={checkout ? "One-time plan validity" : "Validity"}
          help={
            checkout
              ? "Used by the one-time price only; monthly and yearly last a month and a year. Enter 0 for no end date."
              : "Enter 0 for no end date. Unused paid credits are forfeited when a plan ends."
          }
          {...number}
          value={d.validity}
          onChange={(e) => set("validity", e.target.value)}
        />
        <SelectField label="Unit" value={d.unit} onChange={(v) => set("unit", v as ValidityUnit)} options={VALIDITY_UNITS.map((u) => ({ value: u.value, label: u.label }))} />
      </Grid>

      <Grid columns={2} gap="md">
        <TextField label="Currency" value={d.currency} onChange={(e) => set("currency", e.target.value)} />
        <TextField label="Display order" help="Higher plans are the upgrades." {...number} value={d.order} onChange={(e) => set("order", e.target.value)} />
      </Grid>

      {initial && (
        <SwitchRow
          label="Offer this package"
          description="Turn off to hide it from healers without deleting it."
          checked={d.active}
          onCheckedChange={(v) => set("active", v)}
          className="rounded-xl bg-[var(--hl-primary-soft)] px-4 py-3"
        />
      )}

      {initial && onDelete && (
        <Inline justify="between" gap="md" wrap={false} className="border-t border-[var(--hl-hair)] pt-4">
          <Stack gap="none">
            <Text weight="semibold">Delete package</Text>
            <Text size="sm" tone="muted">
              Permanent. Blocked while any account is on this plan; disable it instead.
            </Text>
          </Stack>
          <Button intent="danger-soft" onClick={onDelete}>
            Delete
          </Button>
        </Inline>
      )}
      {error && <Banner tone="danger" title={error} />}
    </ResponsiveSheet>
  );
}
