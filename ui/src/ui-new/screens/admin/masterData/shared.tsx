import { Lock, LockOpen, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import type { Elevation } from "@/hooks/useElevation";
import type { RowRules } from "./rules";
import { extractDetail } from "@/lib/utils";
import { Button, Form, IconButton, Inline, ResponsiveSheet, StatusPill, TextField } from "@/ui-new/ds";

/** System rows are shared by everyone; custom rows belong to the healer who added them. */
export function SourcePill({ healerId }: { healerId?: string | null }) {
  return (
    <StatusPill tone={healerId ? "success" : "neutral"} dot={false}>
      {healerId ? "Custom" : "System"}
    </StatusPill>
  );
}

/** Edit and delete for a row, or a lock when the row is shared and not unlocked. */
export function RowControls({
  name,
  healerId,
  rules,
  onEdit,
  onDelete,
  deleting,
}: {
  name: string;
  healerId?: string | null;
  rules: Pick<RowRules, "canUpdate" | "canDelete" | "editable" | "deletable">;
  onEdit: () => void;
  onDelete: () => void;
  deleting?: boolean;
}) {
  if (!rules.editable(healerId)) {
    return (
      <Inline gap="none" className="text-[var(--color-text-light)] opacity-50 [&_svg]:size-4" aria-label={`${name} is shared and locked`} role="img">
        <Lock aria-hidden="true" />
      </Inline>
    );
  }
  const canDelete = rules.canDelete && rules.deletable(healerId);
  if (!rules.canUpdate && !canDelete) return null;
  return (
    <Inline gap="2xs" wrap={false}>
      {rules.canUpdate && <IconButton size="sm" label={`Edit ${name}`} icon={<Pencil />} onClick={onEdit} />}
      {canDelete && <IconButton size="sm" intent="danger" label={`Delete ${name}`} icon={<Trash2 />} disabled={deleting} onClick={onDelete} />}
    </Inline>
  );
}

/** "Unlock shared entries" with a password, or how long the unlock has left. Hidden for the super admin. */
export function UnlockControl({ elevation, isSuperAdmin }: { elevation: Elevation; isSuperAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  if (isSuperAdmin || !elevation.canUnlock) return null;
  if (elevation.unlocked) {
    return <StatusPill tone="warning">Unlocked · {elevation.minutesLeft} min left</StatusPill>;
  }
  const close = () => {
    setOpen(false);
    setPassword("");
    setError(undefined);
  };
  const submit = () => {
    setError(undefined);
    elevation.unlock.mutate(password, {
      onSuccess: close,
      onError: (err) => setError(extractDetail(err) || "Could not unlock. Please try again."),
    });
  };
  return (
    <>
      <Button icon={<LockOpen />} onClick={() => setOpen(true)}>
        Unlock shared entries
      </Button>
      <ResponsiveSheet
        open={open}
        onOpenChange={(next) => !next && close()}
        size="sm"
        title="Unlock shared entries"
        description="Enter your password to edit the shared (system) entries for a limited time."
        footer={
          <>
            <Button intent="secondary" onClick={close}>
              Cancel
            </Button>
            <Button intent="primary" type="submit" form="unlock-shared-form" disabled={!password} loading={elevation.unlock.isPending}>
              Unlock
            </Button>
          </>
        }
      >
        <Form id="unlock-shared-form" onSubmit={submit}>
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            error={error}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Form>
      </ResponsiveSheet>
    </>
  );
}
