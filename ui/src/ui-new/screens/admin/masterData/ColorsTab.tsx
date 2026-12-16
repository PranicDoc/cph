import { Palette, Plus } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { useCreateColor, useDeleteColor, usePranaColors, useUpdateColor, type PranaColor, type PranaColorPayload } from "@/hooks/admin/useMasterData";
import { COLOR_CATEGORIES, COLOR_CATEGORY_LABELS, hasColorCategory, type ColorCategory } from "@/lib/colorCategory";
import { TEXT_LIMITS } from "@/lib/textLimits";
import { extractDetail } from "@/lib/utils";
import {
  Banner,
  Button,
  ColorSwatch,
  ConfirmDialog,
  EmptyState,
  Form,
  Grid,
  Inline,
  ResponsiveSheet,
  ResponsiveTable,
  SegmentedControl,
  Stack,
  Text,
  TextAreaField,
  TextField,
  Toolbar,
  type TableColumn,
} from "@/ui-new/ds";
import { useRowRules } from "./rules";
import { RowControls, SourcePill, UnlockControl } from "./shared";

const categorySegments = COLOR_CATEGORIES.map((c) => ({ value: c, label: COLOR_CATEGORY_LABELS[c] }));

function ColorSheet({ initial, defaultCategory, onClose }: { initial?: PranaColor; defaultCategory: ColorCategory; onClose: () => void }) {
  const formId = useId();
  const create = useCreateColor();
  const update = useUpdateColor();
  const [name, setName] = useState(initial?.name ?? "");
  const [code, setCode] = useState(initial?.code ?? "");
  const [hex, setHex] = useState(initial?.colorHex ?? "#ffffff");
  const [category, setCategory] = useState<ColorCategory>(initial?.category ?? defaultCategory);
  const [properties, setProperties] = useState(initial?.properties?.join("\n") ?? "");
  const [error, setError] = useState("");

  const submit = async () => {
    setError("");
    const payload: PranaColorPayload = {
      name,
      code: code.toUpperCase(),
      colorHex: hex,
      properties: properties
        .split("\n")
        .map((p) => p.trim())
        .filter(Boolean),
      category,
      healerId: initial ? initial.healerId : null,
    };
    try {
      if (initial) await update.mutateAsync({ id: initial.id, payload });
      else await create.mutateAsync(payload);
      onClose();
    } catch (err) {
      setError(extractDetail(err) || "Failed to save. Please try again.");
    }
  };

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      placement="side"
      title={initial ? "Edit Prana Color" : "Add Prana Color"}
      footer={
        <>
          <Button intent="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button intent="primary" type="submit" form={formId} loading={create.isPending || update.isPending}>
            {initial ? "Save Changes" : "Add Color"}
          </Button>
        </>
      }
    >
      <Form id={formId} onSubmit={submit}>
        <Grid columns={2} gap="md">
          <TextField label="Name" maxLength={TEXT_LIMITS.shortText} value={name} onChange={(e) => setName(e.target.value)} />
          <TextField label="Code" help="For example VIOLET." maxLength={TEXT_LIMITS.colorCode} className="uppercase" value={code} onChange={(e) => setCode(e.target.value)} />
        </Grid>
        <Inline gap="sm" align="end" wrap={false}>
          <TextField
            label="Color"
            placeholder="#ffffff"
            maxLength={7}
            leadingIcon={<ColorSwatch hex={hex} size="sm" />}
            fieldClassName="min-w-0 flex-1"
            value={hex}
            onChange={(e) => setHex(e.target.value)}
          />
          <TextField label="Pick a color" hideLabel type="color" className="w-12 cursor-pointer p-1" value={hex} onChange={(e) => setHex(e.target.value)} />
        </Inline>
        <Stack gap="2xs">
          <Text as="span" size="sm" weight="medium">
            Category
          </Text>
          <SegmentedControl label="Category" value={category} onChange={setCategory} segments={categorySegments} />
          <Text size="xs" tone="muted">
            A color used for both cleansing and energising is added once in each tab.
          </Text>
        </Stack>
        <TextAreaField
          label="Healing Properties"
          help="One property per line."
          placeholder={"Strengthening\nWarming\nEnergizing"}
          value={properties}
          onChange={(e) => setProperties(e.target.value)}
        />
        {error && <Banner tone="danger">{error}</Banner>}
      </Form>
    </ResponsiveSheet>
  );
}

export function ColorsTab({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const { data, isLoading, isError, refetch } = usePranaColors();
  const deleteColor = useDeleteColor();
  const rules = useRowRules("MASTER_DATA_COLORS", isSuperAdmin);
  const [category, setCategory] = useState<ColorCategory>("ENERGISING");
  const [sheet, setSheet] = useState<PranaColor | "new" | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PranaColor | null>(null);
  const visible = useMemo(() => (data ?? []).filter((c) => hasColorCategory(c, category)), [data, category]);

  const columns: TableColumn<PranaColor>[] = [
    {
      id: "name",
      header: "Name",
      phone: "title",
      sortValue: (c) => c.name,
      cell: (c) => (
        <Inline gap="sm" wrap={false} className="min-w-0">
          <ColorSwatch hex={c.colorHex} />
          <Text as="span" weight="medium" truncate>{c.name}</Text>
        </Inline>
      ),
    },
    { id: "code", header: "Code", phone: "subtitle", sortValue: (c) => c.code, cell: (c) => <Text as="span" size="xs" tone="muted" className="font-mono">{c.code}</Text> },
    {
      id: "properties",
      header: "Properties",
      width: "38%",
      cell: (c) => (
        <Text as="span" size="sm" tone="muted" truncate className="block max-w-md">
          {c.properties?.length ? c.properties.join(", ") : "—"}
        </Text>
      ),
    },
    { id: "source", header: "Source", phone: "trailing", sortValue: (c) => (c.healerId ? 1 : 0), cell: (c) => <SourcePill healerId={c.healerId} /> },
  ];

  return (
    <Stack gap="md">
      <Text size="sm" tone="muted">
        System colors are shared by everyone. Your own custom colors are also listed here.
      </Text>
      <Toolbar>
        <SegmentedControl label="Color category" value={category} onChange={setCategory} segments={categorySegments} />
        <Inline gap="xs" className="ml-auto">
          <UnlockControl elevation={rules.elevation} isSuperAdmin={isSuperAdmin} />
          {rules.canCreate && (
            <Button intent="primary" icon={<Plus />} onClick={() => setSheet("new")}>
              Add Color
            </Button>
          )}
        </Inline>
      </Toolbar>
      <ResponsiveTable
        label={`${COLOR_CATEGORY_LABELS[category]} colors`}
        columns={columns}
        rows={visible}
        rowKey={(c) => c.id}
        loading={isLoading}
        error={isError ? "Failed to load colors." : undefined}
        onRetry={() => refetch()}
        empty={<EmptyState compact icon={<Palette />} title={`No ${COLOR_CATEGORY_LABELS[category].toLowerCase()} colors found.`} />}
        rowActions={(c) => (
          <RowControls name={c.name} healerId={c.healerId} rules={rules} deleting={deleteColor.isPending} onEdit={() => setSheet(c)} onDelete={() => setDeleteTarget(c)} />
        )}
      />
      {sheet !== null && <ColorSheet initial={sheet === "new" ? undefined : sheet} defaultCategory={category} onClose={() => setSheet(null)} />}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete prana color?"
        description={deleteTarget ? `"${deleteTarget.name}" will be removed.` : undefined}
        confirmLabel="Delete"
        destructive
        loading={deleteColor.isPending}
        onConfirm={() => deleteTarget && deleteColor.mutate(deleteTarget.id, { onSettled: () => setDeleteTarget(null) })}
      />
    </Stack>
  );
}
