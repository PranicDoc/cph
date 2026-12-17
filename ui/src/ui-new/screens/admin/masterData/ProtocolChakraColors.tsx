import { Plus } from "lucide-react";
import { useState } from "react";
import {
  useAddProtocolChakraColors,
  useChakraColorGroupsForProtocol,
  useChakras,
  useDeleteProtocolChakraColor,
  usePranaColors,
  useUpdateProtocolChakraColor,
  type PranaColor,
  type ProtocolChakraColorGroup,
} from "@/hooks/admin/useMasterData";
import {
  Button,
  CheckboxGroup,
  ColorSwatch,
  ConfirmDialog,
  Grid,
  Heading,
  Inline,
  SelectField,
  Skeleton,
  Stack,
  Surface,
  Text,
} from "@/ui-new/ds";
import type { RowRules } from "./rules";
import { RowControls, SourcePill } from "./shared";

function ColorNames({ ids, colors }: { ids: string[]; colors: PranaColor[] }) {
  if (ids.length === 0) return <Text as="span" size="sm" tone="muted">—</Text>;
  return (
    <Inline gap="xs">
      {ids.map((id) => {
        const color = colors.find((c) => c.id === id);
        return (
          <Inline key={id} gap="2xs" wrap={false}>
            <ColorSwatch hex={color?.colorHex} size="sm" />
            <Text as="span" size="sm" tone="muted">{color?.name ?? id}</Text>
          </Inline>
        );
      })}
    </Inline>
  );
}

function colorOptions(colors: PranaColor[]) {
  return colors.map((c) => ({
    value: c.id,
    label: (
      <Inline gap="2xs" wrap={false}>
        <ColorSwatch hex={c.colorHex} size="sm" />
        {c.name}
      </Inline>
    ),
  }));
}

function LinkEditor({
  protocolId,
  editing,
  usedChakraIds,
  onDone,
}: {
  protocolId: string;
  editing: ProtocolChakraColorGroup | null;
  usedChakraIds: string[];
  onDone: () => void;
}) {
  const { data: chakras } = useChakras();
  const { data: colors } = usePranaColors();
  const add = useAddProtocolChakraColors(protocolId);
  const update = useUpdateProtocolChakraColor(protocolId);
  const [chakraId, setChakraId] = useState(editing?.chakraId ?? "");
  const [cleansing, setCleansing] = useState<string[]>(editing?.cleansingColorIds ?? []);
  const [energising, setEnergising] = useState<string[]>(editing?.energisingColorIds ?? []);
  const options = (chakras ?? []).filter((c) => editing?.chakraId === c.id || !usedChakraIds.includes(c.id)).map((c) => ({ value: c.id, label: c.name }));

  const save = async () => {
    if (!chakraId) return;
    try {
      if (editing) await update.mutateAsync({ protocolChakraId: editing.protocolChakraId, cleansingColorIds: cleansing, energisingColorIds: energising });
      else await add.mutateAsync([{ chakraId, cleansingColorIds: cleansing, energisingColorIds: energising }]);
      onDone();
    } catch {
      // The hook already shows the error toast.
    }
  };

  return (
    <Surface material="inset" padding="md">
      <Stack gap="md">
        <SelectField label="Chakra" searchable placeholder="Select a chakra…" disabled={Boolean(editing)} value={chakraId} onChange={setChakraId} options={options} />
        <CheckboxGroup legend="Cleansing colors" options={colorOptions(colors ?? [])} chosen={cleansing} onChange={setCleansing} />
        <CheckboxGroup legend="Energising colors" options={colorOptions(colors ?? [])} chosen={energising} onChange={setEnergising} />
        <Inline justify="end" gap="xs">
          <Button size="sm" intent="secondary" onClick={onDone}>
            Cancel
          </Button>
          <Button size="sm" intent="primary" disabled={!chakraId} loading={add.isPending || update.isPending} onClick={save}>
            Save chakra
          </Button>
        </Inline>
      </Stack>
    </Surface>
  );
}

/**
 * Which chakras a protocol works on and the colours for each. Healers add their own links; system
 * links (from the bulk import) stay read-only unless shared entries are unlocked.
 */
export function ProtocolChakraColors({
  protocolId,
  currentHealerId,
  isSuperAdmin,
  rules,
}: {
  protocolId: string;
  currentHealerId?: string;
  isSuperAdmin: boolean;
  rules: RowRules;
}) {
  const { data: groups, isLoading } = useChakraColorGroupsForProtocol(protocolId);
  const { data: colors } = usePranaColors();
  const remove = useDeleteProtocolChakraColor(protocolId);
  const [editing, setEditing] = useState<ProtocolChakraColorGroup | "new" | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProtocolChakraColorGroup | null>(null);

  // A link belongs to the healer who added it: others can't change it, even a custom one.
  const linkRules = {
    canUpdate: rules.canUpdate,
    canDelete: rules.canDelete,
    editable: (healerId?: string | null) => isSuperAdmin || (Boolean(healerId) && healerId === currentHealerId) || (!healerId && rules.elevation.unlocked),
    deletable: (healerId?: string | null) => isSuperAdmin || (Boolean(healerId) && healerId === currentHealerId),
  };
  const list = groups ?? [];

  return (
    <Stack gap="sm" className="border-t border-[var(--hl-hair)] pt-4">
      <Inline justify="between" gap="sm">
        <Heading level={3} size="sm">
          Chakras & Colors
        </Heading>
        {editing === null && rules.canCreate && (
          <Button size="sm" intent="primary" icon={<Plus />} onClick={() => setEditing("new")}>
            Add Chakra
          </Button>
        )}
      </Inline>
      {isLoading && <Skeleton className="h-20 rounded-xl" />}
      {!isLoading && list.length === 0 && editing === null && (
        <Text size="sm" tone="muted">
          No chakras linked yet. Add one to say which colors this protocol uses.
        </Text>
      )}
      {list.map((g) =>
        editing !== "new" && editing?.protocolChakraId === g.protocolChakraId ? (
          <LinkEditor key={g.protocolChakraId} protocolId={protocolId} editing={editing} usedChakraIds={[]} onDone={() => setEditing(null)} />
        ) : (
          <Surface key={g.protocolChakraId} material="inset" padding="md">
            <Stack gap="sm">
              <Inline justify="between" gap="sm" wrap={false}>
                <Inline gap="xs" className="min-w-0">
                  <Text as="span" weight="medium" truncate>{g.chakraName}</Text>
                  <SourcePill healerId={g.healerId} />
                </Inline>
                <RowControls
                  name={g.chakraName}
                  healerId={g.healerId}
                  rules={linkRules}
                  deleting={remove.isPending}
                  onEdit={() => setEditing(g)}
                  onDelete={() => setDeleteTarget(g)}
                />
              </Inline>
              <Grid columns={2} gap="sm">
                <Stack gap="2xs">
                  <Text as="span" size="xs" weight="semibold" tone="muted">Cleansing</Text>
                  <ColorNames ids={g.cleansingColorIds} colors={colors ?? []} />
                </Stack>
                <Stack gap="2xs">
                  <Text as="span" size="xs" weight="semibold" tone="muted">Energising</Text>
                  <ColorNames ids={g.energisingColorIds} colors={colors ?? []} />
                </Stack>
              </Grid>
            </Stack>
          </Surface>
        )
      )}
      {editing === "new" && <LinkEditor protocolId={protocolId} editing={null} usedChakraIds={list.map((g) => g.chakraId)} onDone={() => setEditing(null)} />}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Remove chakra from protocol?"
        description={deleteTarget ? `"${deleteTarget.chakraName}" and its colors will be removed.` : undefined}
        confirmLabel="Remove"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget.protocolChakraId, { onSettled: () => setDeleteTarget(null) })}
      />
    </Stack>
  );
}
