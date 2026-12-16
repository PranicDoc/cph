import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useWipeMasterData, type MasterDataType } from "@/hooks/admin/useMasterData";
import { Banner, Button, CompactSelect, ConfirmDialog, Inline } from "@/ui-new/ds";

const OPTIONS: { label: string; value: MasterDataType }[] = [
  { label: "All", value: "ALL" },
  { label: "Prana Colors", value: "COLORS" },
  { label: "Chakras", value: "CHAKRAS" },
  { label: "Protocols", value: "PROTOCOLS" },
];

/** Shown only to the super admin; the server refuses everyone else too. */
export function WipeControl() {
  const [type, setType] = useState<MasterDataType>("ALL");
  const [confirm, setConfirm] = useState(false);
  const wipe = useWipeMasterData();
  const label = OPTIONS.find((o) => o.value === type)?.label ?? type;
  return (
    <Banner
      tone="danger"
      title="Danger zone"
      actions={
        <Inline gap="xs">
          <CompactSelect label="Master data to delete" value={type} onChange={(v) => setType(v as MasterDataType)} options={OPTIONS} />
          <Button intent="danger-soft" size="sm" icon={<Trash2 />} onClick={() => setConfirm(true)}>
            Delete master data
          </Button>
        </Inline>
      }
    >
      Permanently removes the chosen master data for everyone.
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={type === "ALL" ? "Delete ALL master data?" : `Delete all ${label}?`}
        description={`This permanently removes every ${
          type === "ALL" ? "prana color, chakra, protocol mapping, and protocol" : label.toLowerCase()
        } row, system and healer-owned alike. This cannot be undone from the UI.`}
        confirmLabel="Delete"
        destructive
        loading={wipe.isPending}
        onConfirm={() => wipe.mutate(type, { onSettled: () => setConfirm(false) })}
      />
    </Banner>
  );
}
