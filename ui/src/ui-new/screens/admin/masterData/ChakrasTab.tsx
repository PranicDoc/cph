import { CircleDot, Plus } from "lucide-react";
import { useId, useState } from "react";
import { useChakras, useCreateChakra, useDeleteChakra, useUpdateChakra, type Chakra, type ChakraPayload } from "@/hooks/admin/useMasterData";
import {
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  Form,
  Grid,
  Inline,
  ResponsiveSheet,
  ResponsiveTable,
  SegmentedControl,
  Stack,
  StatusPill,
  Text,
  TextField,
  Toolbar,
  type TableColumn,
} from "@/ui-new/ds";
import { orDash, useRowRules } from "./rules";
import { RowControls, SourcePill, UnlockControl } from "./shared";

type Size = "major" | "minor";

function ChakraSheet({ initial, onClose }: { initial?: Chakra; onClose: () => void }) {
  const formId = useId();
  const create = useCreateChakra();
  const update = useUpdateChakra();
  const [name, setName] = useState(initial?.name ?? "");
  const [code, setCode] = useState(initial?.code ?? "");
  const [category, setCategory] = useState<Size>(initial?.category === "minor" ? "minor" : "major");
  const [location, setLocation] = useState(initial?.location ?? "");
  const [error, setError] = useState("");

  const submit = async () => {
    setError("");
    const payload: ChakraPayload = { name, code: code.toUpperCase(), category, location, healerId: initial ? initial.healerId : null };
    try {
      if (initial) await update.mutateAsync({ id: initial.id, payload });
      else await create.mutateAsync(payload);
      onClose();
    } catch {
      setError("Failed to save. Please try again.");
    }
  };

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={initial ? "Edit Chakra" : "Add Chakra"}
      footer={
        <>
          <Button intent="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button intent="primary" type="submit" form={formId} loading={create.isPending || update.isPending}>
            {initial ? "Save Changes" : "Add Chakra"}
          </Button>
        </>
      }
    >
      <Form id={formId} onSubmit={submit}>
        <Grid columns={2} gap="md">
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <TextField
            label="Code"
            help={initial ? "Set when the chakra was added." : "For example CROWN."}
            disabled={Boolean(initial)}
            className="uppercase"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </Grid>
        <Stack gap="2xs">
          <Text as="span" size="sm" weight="medium">
            Category
          </Text>
          <SegmentedControl
            label="Category"
            value={category}
            onChange={setCategory}
            segments={[
              { value: "major", label: "Major" },
              { value: "minor", label: "Minor" },
            ]}
          />
        </Stack>
        <TextField label="Location" placeholder="e.g. Top of the head" value={location} onChange={(e) => setLocation(e.target.value)} />
        {error && <Banner tone="danger">{error}</Banner>}
      </Form>
    </ResponsiveSheet>
  );
}

const columns: TableColumn<Chakra>[] = [
  { id: "name", header: "Name", phone: "title", sortValue: (c) => c.name, cell: (c) => <Text as="span" weight="medium">{c.name}</Text> },
  { id: "code", header: "Code", sortValue: (c) => c.code, cell: (c) => <Text as="span" size="xs" tone="muted" className="font-mono">{c.code}</Text> },
  {
    id: "category",
    header: "Category",
    sortValue: (c) => c.category,
    cell: (c) => (
      <StatusPill tone={c.category === "major" ? "info" : "neutral"} dot={false}>
        {c.category === "major" ? "Major" : c.category === "minor" ? "Minor" : orDash(c.category)}
      </StatusPill>
    ),
  },
  { id: "location", header: "Location", phone: "subtitle", cell: (c) => <Text as="span" size="sm" tone="muted">{orDash(c.location)}</Text> },
  { id: "source", header: "Source", phone: "trailing", sortValue: (c) => (c.healerId ? 1 : 0), cell: (c) => <SourcePill healerId={c.healerId} /> },
];

export function ChakrasTab({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const { data, isLoading, isError, refetch } = useChakras();
  const deleteChakra = useDeleteChakra();
  const rules = useRowRules("MASTER_DATA_CHAKRAS", isSuperAdmin);
  const [sheet, setSheet] = useState<Chakra | "new" | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Chakra | null>(null);

  return (
    <Stack gap="md">
      <Toolbar>
        <Text size="sm" tone="muted" className="min-w-0 flex-1 basis-72">
          System chakras (26 seeded) are global. Add your own custom chakras below.
        </Text>
        <Inline gap="xs">
          <UnlockControl elevation={rules.elevation} isSuperAdmin={isSuperAdmin} />
          {rules.canCreate && (
            <Button intent="primary" icon={<Plus />} onClick={() => setSheet("new")}>
              Add Chakra
            </Button>
          )}
        </Inline>
      </Toolbar>
      <ResponsiveTable
        label="Chakras"
        columns={columns}
        rows={data ?? []}
        rowKey={(c) => c.id}
        loading={isLoading}
        error={isError ? "Failed to load chakras." : undefined}
        onRetry={() => refetch()}
        empty={<EmptyState compact icon={<CircleDot />} title="No chakras found." />}
        rowActions={(c) => (
          <RowControls name={c.name} healerId={c.healerId} rules={rules} deleting={deleteChakra.isPending} onEdit={() => setSheet(c)} onDelete={() => setDeleteTarget(c)} />
        )}
      />
      {sheet !== null && <ChakraSheet initial={sheet === "new" ? undefined : sheet} onClose={() => setSheet(null)} />}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete chakra?"
        description={deleteTarget ? `"${deleteTarget.name}" will be removed.` : undefined}
        confirmLabel="Delete"
        destructive
        loading={deleteChakra.isPending}
        onConfirm={() => deleteTarget && deleteChakra.mutate(deleteTarget.id, { onSettled: () => setDeleteTarget(null) })}
      />
    </Stack>
  );
}
