import { Pencil, Plus, TicketPercent, Trash2 } from "lucide-react";
import { useState } from "react";
import { useAdminPackages } from "@/hooks/admin/useAdminPackages";
import { useCoupons, useDeleteCoupon, useSaveCoupon } from "@/hooks/admin/useCoupons";
import { useCan } from "@/hooks/useMyPermissions";
import { couponStatus, discountLabel, draftFrom, durationLabel, istDay, type Coupon, type CouponCycle, type CouponDraft } from "@/lib/coupons";
import {
  Button,
  CheckboxGroup,
  ConfirmDialog,
  EmptyState,
  Grid,
  IconButton,
  Page,
  PageHeader,
  ResponsiveSheet,
  ResponsiveTable,
  SelectField,
  StatusPill,
  SwitchRow,
  Text,
  TextField,
  type TableColumn,
} from "@/ui-new/ds";

const CYCLES: { value: CouponCycle; label: string }[] = [
  { value: "MONTHLY", label: "Monthly" },
  { value: "YEARLY", label: "Yearly" },
  { value: "ONE_TIME", label: "One-time" },
];
const CODE = /^[A-Za-z0-9-]{3,32}$/;

/** Creates or edits one coupon in a side panel. */
function CouponSheet({ initial, onClose }: { initial?: Coupon; onClose: () => void }) {
  const { data: packages } = useAdminPackages();
  const [d, setD] = useState<CouponDraft>(() => draftFrom(initial));
  const [tried, setTried] = useState(false);
  const set = <K extends keyof CouponDraft>(field: K, value: CouponDraft[K]) => setD((current) => ({ ...current, [field]: value }));
  const save = useSaveCoupon(initial, onClose);

  const codeError = tried && !CODE.test(d.code) ? "Use 3 to 32 letters, digits or '-'." : undefined;
  const value = Number(d.value);
  const valueError =
    tried && (!d.value || value < 1 || (d.type === "PERCENT" && value > 100)) ? (d.type === "PERCENT" ? "Enter 1 to 100." : "Enter an amount of at least ₹1.") : undefined;
  const submit = () => {
    setTried(true);
    if (!CODE.test(d.code) || !d.value || value < 1 || (d.type === "PERCENT" && value > 100)) return;
    save.mutate(d);
  };
  const numberProps = (field: "value" | "cap" | "months" | "maxUses" | "perAccount") => ({
    type: "number",
    inputMode: "decimal" as const,
    min: 0,
    value: d[field],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(field, e.target.value),
    className: "tabular-nums",
  });

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      placement="side"
      title={initial ? "Edit coupon" : "New coupon"}
      description="The discount comes off the price the plan costs at the time, after any offer. Coupons don't apply to top-ups."
      footer={
        <>
          <Button intent="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button intent="primary" disabled={save.isPending} onClick={submit}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <TextField
        label="Code"
        help="3 to 32 letters, digits or '-'."
        error={codeError}
        required
        maxLength={32}
        className="uppercase"
        value={d.code}
        onChange={(e) => set("code", e.target.value)}
      />
      <Grid columns={2} gap="md">
        <SelectField
          label="Discount type"
          value={d.type}
          onChange={(v) => set("type", v as CouponDraft["type"])}
          options={[
            { value: "PERCENT", label: "Percentage" },
            { value: "FLAT", label: "Fixed amount" },
          ]}
        />
        <TextField label={d.type === "PERCENT" ? "Percent off" : "Amount off (₹)"} required error={valueError} {...numberProps("value")} />
      </Grid>
      {d.type === "PERCENT" && <TextField label="Most it can take off (₹)" help="Empty means no cap." {...numberProps("cap")} />}
      <TextField
        label="Discount lasts (months)"
        help="Counted from the first payment. Empty or 0 means that payment only. With auto-renew, a discount covering several payments ends auto-renew after them."
        max={120}
        {...numberProps("months")}
      />
      <Grid columns={2} gap="md">
        <TextField label="Valid from" type="date" help="Empty means now." value={d.from} onChange={(e) => set("from", e.target.value)} />
        <TextField label="Expires on" type="date" help="Usable to the end of this day, India time. Empty means never." value={d.until} onChange={(e) => set("until", e.target.value)} />
      </Grid>
      <Grid columns={2} gap="md">
        <TextField label="Total uses" help="Empty means no limit." {...numberProps("maxUses")} />
        <TextField label="Uses per healer" help="Empty means no limit." {...numberProps("perAccount")} />
      </Grid>
      <CheckboxGroup legend="Billing periods" help="None ticked means all." options={CYCLES} chosen={d.cycles} onChange={(v) => set("cycles", v)} />
      <CheckboxGroup
        legend="Plans"
        help="None ticked means all."
        options={(packages ?? []).map((p) => ({ value: p.id, label: p.name }))}
        chosen={d.packageIds}
        onChange={(v) => set("packageIds", v)}
      />
      <SwitchRow label="Active" description="Healers can use the code while it is on." checked={d.active} onCheckedChange={(v) => set("active", v)} />
    </ResponsiveSheet>
  );
}

/** Discount codes for plans, for the super admin. */
export default function CouponsScreen() {
  const can = useCan();
  const [sheet, setSheet] = useState<Coupon | "new" | null>(null);
  const [doomed, setDoomed] = useState<Coupon | null>(null);
  const { data, isLoading, isError, refetch } = useCoupons();
  const remove = useDeleteCoupon();
  const coupons = Array.isArray(data) ? data : [];

  const columns: TableColumn<Coupon>[] = [
    { id: "code", header: "Code", phone: "title", sortValue: (c) => c.code, cell: (c) => <Text as="span" weight="semibold" className="font-mono">{c.code}</Text> },
    { id: "discount", header: "Discount", phone: "subtitle", cell: (c) => discountLabel(c) },
    { id: "lasts", header: "Lasts", cell: (c) => durationLabel(c) },
    { id: "expires", header: "Expires", sortValue: (c) => c.expires_at ?? "", cell: (c) => <Text as="span" size="sm" numeric>{istDay(c.expires_at) || "Never"}</Text> },
    {
      id: "uses",
      header: "Uses",
      align: "end",
      sortValue: (c) => c.uses,
      cell: (c) => (
        <Text as="span" numeric>
          {c.uses}
          {c.max_redemptions ? ` / ${c.max_redemptions}` : ""}
        </Text>
      ),
    },
    {
      id: "status",
      header: "Status",
      phone: "trailing",
      cell: (c) => {
        const status = couponStatus(c);
        return <StatusPill tone={status === "Active" ? "success" : "neutral"}>{status}</StatusPill>;
      },
    },
  ];

  return (
    <Page>
      <PageHeader
        eyebrow="Billing"
        title="Coupons"
        description="Discount codes healers can use when they buy a plan."
        actions={
          can("PACKAGES", "CREATE") && (
            <Button intent="primary" icon={<Plus />} onClick={() => setSheet("new")}>
              New coupon
            </Button>
          )
        }
      />
      <ResponsiveTable
        label="Coupons"
        columns={columns}
        rows={coupons}
        rowKey={(c) => c.id}
        loading={isLoading}
        error={isError ? "Failed to load coupons." : undefined}
        onRetry={() => void refetch()}
        rowActions={(c) => (
          <>
            {can("PACKAGES", "UPDATE") && <IconButton label={`Edit ${c.code}`} icon={<Pencil />} onClick={() => setSheet(c)} />}
            {can("PACKAGES", "DELETE") && <IconButton label={`Delete ${c.code}`} icon={<Trash2 />} intent="danger" onClick={() => setDoomed(c)} />}
          </>
        )}
        empty={
          <EmptyState
            icon={<TicketPercent />}
            title="No coupons yet"
            description="Make a code to give healers a discount on a plan."
            actions={
              can("PACKAGES", "CREATE") && (
                <Button intent="primary" icon={<Plus />} onClick={() => setSheet("new")}>
                  New coupon
                </Button>
              )
            }
          />
        }
      />
      {sheet !== null && <CouponSheet initial={sheet === "new" ? undefined : sheet} onClose={() => setSheet(null)} />}
      <ConfirmDialog
        open={doomed !== null}
        onOpenChange={(open) => !open && setDoomed(null)}
        title="Delete coupon?"
        description="A coupon that has been used can't be deleted. Switch it off instead."
        confirmLabel="Delete permanently"
        destructive
        loading={remove.isPending}
        onConfirm={() => {
          if (doomed) remove.mutate(doomed.id, { onSettled: () => setDoomed(null) });
        }}
      />
    </Page>
  );
}
