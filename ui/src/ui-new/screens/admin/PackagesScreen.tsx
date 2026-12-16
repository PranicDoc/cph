import { Package, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useAdminPackages, useDeletePackage, useUpdatePackage, type AdminPackage } from "@/hooks/admin/useAdminPackages";
import { useCan } from "@/hooks/useMyPermissions";
import { useRazorpayCheckoutEnabled } from "@/hooks/useRazorpayCheckoutEnabled";
import { rupees } from "@/lib/plans";
import { formatValidity } from "@/lib/validity";
import { Button, ConfirmDialog, EmptyState, IconButton, Inline, Page, PageHeader, ResponsiveTable, Stack, StatusPill, Text, Toggle, type TableColumn } from "@/ui-new/ds";
import { PackageSheet } from "./packages/PackageSheet";
import { TopupPacksSection } from "./packages/TopupPacksSection";

/** "₹6,000 / yr · ₹500 / mo" from the periods on sale. */
function priceSummary(p: AdminPackage) {
  const on = (p.prices ?? []).filter((x) => x.active);
  if (on.length === 0) return rupees(p.price_paise);
  const suffix = { YEARLY: " / yr", MONTHLY: " / mo", ONE_TIME: "" } as const;
  return on.map((x) => `${rupees(x.offer_price_paise ?? x.list_price_paise)}${suffix[x.billing_cycle]}`).join(" · ");
}

/** The plans healers can buy, with top-up packs below them once checkout is on. */
export default function PackagesScreen() {
  const checkout = useRazorpayCheckoutEnabled();
  const { data, isLoading, isError, refetch } = useAdminPackages();
  const remove = useDeletePackage();
  const update = useUpdatePackage();
  const [sheet, setSheet] = useState<AdminPackage | "new" | null>(null);
  const [doomed, setDoomed] = useState<AdminPackage | null>(null);
  const can = useCan();
  const canCreate = can("PACKAGES", "CREATE");
  const canUpdate = can("PACKAGES", "UPDATE");
  const canDelete = can("PACKAGES", "DELETE");

  const columns: TableColumn<AdminPackage>[] = [
    { id: "name", header: "Package", phone: "title", sortValue: (p) => p.name, cell: (p) => <Text as="span" weight="semibold">{p.name}</Text> },
    { id: "credits", header: "Credits", align: "end", phone: "detail", sortValue: (p) => p.credits, cell: (p) => <Text as="span" numeric>{p.credits.toLocaleString("en-IN")}</Text> },
    { id: "price", header: "Price", align: "end", phone: "subtitle", sortValue: (p) => p.price_paise, cell: (p) => <Text as="span" numeric>{checkout ? priceSummary(p) : rupees(p.price_paise)}</Text> },
    { id: "validity", header: "Validity", phone: "detail", cell: (p) => <Text as="span" size="sm" tone="muted">{formatValidity(p.validity_value, p.validity_unit)}</Text> },
    { id: "order", header: "Order", align: "end", sortValue: (p) => p.display_order, cell: (p) => <Text as="span" numeric tone="muted">{p.display_order}</Text> },
    {
      id: "status",
      header: "Status",
      phone: "trailing",
      cell: (p) => (
        <Inline gap="sm" wrap={false}>
          {canUpdate && (
            <Toggle
              label={`${p.active ? "Disable" : "Enable"} ${p.name}`}
              checked={p.active}
              disabled={update.isPending}
              onCheckedChange={(active) => update.mutate({ id: p.id, payload: { active } })}
            />
          )}
          <StatusPill tone={p.active ? "success" : "neutral"}>{p.active ? "Active" : "Disabled"}</StatusPill>
        </Inline>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        eyebrow="Billing"
        title="Credit packages"
        description="The plans healers can buy. Changes apply to new purchases only."
        actions={
          canCreate && (
            <Button intent="primary" icon={<Plus />} onClick={() => setSheet("new")}>
              New package
            </Button>
          )
        }
      />
      <Stack gap="sm">
        <ResponsiveTable
          label="Credit packages"
          columns={columns}
          rows={data ?? []}
          rowKey={(p) => p.id}
          loading={isLoading}
          error={isError ? "Failed to load packages." : undefined}
          onRetry={() => void refetch()}
          rowActions={(p) => (
            <>
              {canUpdate && <IconButton label={`Edit ${p.name}`} icon={<Pencil />} onClick={() => setSheet(p)} />}
              {canDelete && <IconButton label={`Delete ${p.name}`} icon={<Trash2 />} intent="danger" disabled={remove.isPending} onClick={() => setDoomed(p)} />}
            </>
          )}
          empty={<EmptyState icon={<Package />} title="No packages found" description="Add a plan so healers can buy credits." />}
        />
        <Text size="sm" tone="muted" className="max-w-[70ch] px-1">
          Disable a package to stop offering it without losing it. Delete removes it permanently and is blocked while any account is on that plan.
        </Text>
      </Stack>

      {checkout && <TopupPacksSection />}

      {sheet !== null && (
        <PackageSheet
          initial={sheet === "new" ? undefined : sheet}
          checkout={checkout}
          onClose={() => setSheet(null)}
          onDelete={
            sheet === "new" || !canDelete
              ? undefined
              : () => {
                  setDoomed(sheet);
                  setSheet(null);
                }
          }
        />
      )}

      <ConfirmDialog
        open={doomed !== null}
        onOpenChange={(open) => !open && setDoomed(null)}
        title="Delete package?"
        description={doomed ? `"${doomed.name}" will be removed permanently. To only stop offering it, use the switch to disable it instead.` : undefined}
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
