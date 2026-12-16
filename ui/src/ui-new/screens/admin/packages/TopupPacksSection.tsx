import { Pencil, Plus, Trash2, Zap } from "lucide-react";
import { useState } from "react";
import { topupDraftFrom, useDeleteTopupPack, useSaveTopupPack, useTopupPacks, type AdminTopupPack, type TopupPackDraft } from "@/hooks/admin/useTopupPacks";
import { useCan } from "@/hooks/useMyPermissions";
import { rupees } from "@/lib/plans";
import { Button, ConfirmDialog, EmptyState, Grid, IconButton, ResponsiveSheet, ResponsiveTable, Section, StatusPill, SwitchRow, Text, TextField, type TableColumn } from "@/ui-new/ds";

function PackSheet({ initial, onClose }: { initial?: AdminTopupPack; onClose: () => void }) {
  const [d, setD] = useState<TopupPackDraft>(() => topupDraftFrom(initial));
  const set = <K extends keyof TopupPackDraft>(field: K, value: TopupPackDraft[K]) => setD((c) => ({ ...c, [field]: value }));
  const save = useSaveTopupPack(initial, onClose);
  const [tried, setTried] = useState(false);
  const creditsError = tried && !(parseInt(d.credits, 10) >= 1) ? "Enter at least 1 credit." : undefined;
  const listError = tried && !(parseFloat(d.list) >= 1) ? "Enter a price of at least ₹1." : undefined;
  const number = { type: "number", inputMode: "decimal" as const, min: 0, className: "tabular-nums" };

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      placement="side"
      title={initial ? "Edit top-up pack" : "New top-up pack"}
      description="The offer price applies for as long as it is set. Bought credits end with the healer's current plan."
      footer={
        <>
          <Button intent="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            intent="primary"
            disabled={save.isPending}
            onClick={() => {
              setTried(true);
              if (parseInt(d.credits, 10) >= 1 && parseFloat(d.list) >= 1) save.mutate(d);
            }}
          >
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <TextField label="Credits" required error={creditsError} {...number} value={d.credits} onChange={(e) => set("credits", e.target.value)} />
      <Grid columns={2} gap="md">
        <TextField label="Actual price (₹)" required error={listError} step="0.01" {...number} value={d.list} onChange={(e) => set("list", e.target.value)} />
        <TextField label="Offer price (₹)" help="Empty means no offer." step="0.01" {...number} value={d.offer} onChange={(e) => set("offer", e.target.value)} />
      </Grid>
      <Grid columns={2} gap="md">
        <TextField label="Offer tag" maxLength={30} value={d.tag} onChange={(e) => set("tag", e.target.value)} />
        <TextField label="Display order" {...number} value={d.order} onChange={(e) => set("order", e.target.value)} />
      </Grid>
      <SwitchRow label="On sale" checked={d.active} onCheckedChange={(v) => set("active", v)} />
    </ResponsiveSheet>
  );
}

const columns: TableColumn<AdminTopupPack>[] = [
  { id: "credits", header: "Credits", phone: "title", align: "end", sortValue: (p) => p.credits, cell: (p) => <Text as="span" weight="semibold" numeric>{p.credits} credits</Text> },
  { id: "list", header: "Actual price", align: "end", phone: "subtitle", sortValue: (p) => p.list_price_paise, cell: (p) => <Text as="span" numeric>{rupees(p.list_price_paise)}</Text> },
  { id: "offer", header: "Offer price", align: "end", cell: (p) => <Text as="span" numeric tone={p.offer_price_paise ? "default" : "muted"}>{p.offer_price_paise ? rupees(p.offer_price_paise) : "None"}</Text> },
  { id: "tag", header: "Offer tag", cell: (p) => <Text as="span" size="sm" tone="muted">{p.offer_tag ?? "None"}</Text> },
  { id: "status", header: "Status", phone: "trailing", cell: (p) => <StatusPill tone={p.active ? "success" : "neutral"}>{p.active ? "On sale" : "Off"}</StatusPill> },
];

/** Top-up packs, sold to healers with an active paid plan. Shown under the plans. */
export function TopupPacksSection() {
  const can = useCan();
  const [sheet, setSheet] = useState<AdminTopupPack | "new" | null>(null);
  const [doomed, setDoomed] = useState<AdminTopupPack | null>(null);
  const { data, isLoading, isError, refetch } = useTopupPacks();
  const remove = useDeleteTopupPack();
  const packs = Array.isArray(data) ? data : [];

  return (
    <Section
      title="Top-up packs"
      description="Sold to healers with an active paid plan."
      actions={
        can("PACKAGES", "CREATE") && (
          <Button intent="secondary" icon={<Plus />} onClick={() => setSheet("new")}>
            New top-up pack
          </Button>
        )
      }
    >
      <ResponsiveTable
        label="Top-up packs"
        columns={columns}
        rows={packs}
        rowKey={(p) => p.id}
        loading={isLoading}
        error={isError ? "Failed to load top-up packs." : undefined}
        onRetry={() => void refetch()}
        rowActions={(p) => (
          <>
            {can("PACKAGES", "UPDATE") && <IconButton label={`Edit ${p.credits} credit pack`} icon={<Pencil />} onClick={() => setSheet(p)} />}
            {can("PACKAGES", "DELETE") && <IconButton label={`Delete ${p.credits} credit pack`} icon={<Trash2 />} intent="danger" onClick={() => setDoomed(p)} />}
          </>
        )}
        empty={<EmptyState icon={<Zap />} title="No top-up packs yet" description="Add a pack so healers on a paid plan can buy more credits." />}
      />
      {sheet !== null && <PackSheet initial={sheet === "new" ? undefined : sheet} onClose={() => setSheet(null)} />}
      <ConfirmDialog
        open={doomed !== null}
        onOpenChange={(open) => !open && setDoomed(null)}
        title="Delete top-up pack?"
        description="It will no longer be sold. Past purchases are not affected."
        confirmLabel="Delete permanently"
        destructive
        loading={remove.isPending}
        onConfirm={() => {
          if (doomed) remove.mutate(doomed.id, { onSettled: () => setDoomed(null) });
        }}
      />
    </Section>
  );
}
