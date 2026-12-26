import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useCaseImports, useRemoveCaseImport } from "@/hooks/useCaseImports";
import { failureText, type CaseImportSummary } from "@/lib/caseImport";
import { extractDetail } from "@/lib/utils";
import { Button, Card, ConfirmDialog, IconButton, Inline, List, ListRow, StatusPill } from "@/ui-new/ds";

function stateOf(row: CaseImportSummary) {
  if (row.status === "READY") {
    return row.toCheck > 0
      ? { tone: "warning" as const, label: row.toCheck === 1 ? "1 value to check" : `${row.toCheck} values to check` }
      : { tone: "success" as const, label: "Ready to save" };
  }
  return row.status === "FAILED"
    ? { tone: "danger" as const, label: "Can't be read" }
    : { tone: "info" as const, label: "Reading" };
}

/** Old cases that were uploaded and not saved yet. Nothing shows when there are none. */
export function CaseImportsCard() {
  const navigate = useNavigate();
  const { data } = useCaseImports();
  const remove = useRemoveCaseImport();
  const [removing, setRemoving] = useState<CaseImportSummary | null>(null);
  if (!data?.length) return null;

  const confirmRemove = () => {
    if (!removing) return;
    remove.mutate(removing.id, {
      onSettled: () => setRemoving(null),
      onError: (error) => toast.error(extractDetail(error) || "Could not remove the import"),
    });
  };

  return (
    <Card title="Old cases you are importing" flush>
      <List label="Old cases you are importing">
        {data.map((row) => {
          const state = stateOf(row);
          return (
            <ListRow
              key={row.id}
              title={row.fileName}
              subtitle={row.status === "FAILED" ? failureText(row.failureReason) : undefined}
              trailing={
                <Inline gap="xs" wrap={false}>
                  <StatusPill tone={state.tone}>{state.label}</StatusPill>
                  {row.status === "READY" && (
                    <Button intent="primary" size="sm" onClick={() => navigate(`/patients/import/${row.id}`)}>
                      Check
                    </Button>
                  )}
                  <IconButton label={`Remove ${row.fileName}`} icon={<Trash2 />} onClick={() => setRemoving(row)} />
                </Inline>
              }
            />
          );
        })}
      </List>
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Remove this import?"
        description="The uploaded PDF and the values read from it are deleted. No patient or case is changed."
        confirmLabel="Remove"
        destructive
        loading={remove.isPending}
        onConfirm={confirmRemove}
      />
    </Card>
  );
}
