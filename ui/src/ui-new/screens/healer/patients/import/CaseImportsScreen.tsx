import { useState } from "react";
import { FileUp, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useCanImportCases, useCaseImports, useRemoveCaseImport } from "@/hooks/useCaseImports";
import { failureText, type CaseImportSummary } from "@/lib/caseImport";
import { extractDetail } from "@/lib/utils";
import { Banner, Button, Card, ConfirmDialog, EmptyState, IconButton, Inline, List, ListRow, Page, PageHeader, Skeleton, StatusPill } from "@/ui-new/ds";
import { CaseImportSheet } from "./CaseImportSheet";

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

const uploaded = (at: string) => `Uploaded ${new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`;

/** Old cases that were uploaded and not saved yet: how far each one is, and removing it. */
export default function CaseImportsScreen() {
  const navigate = useNavigate();
  const canImport = useCanImportCases();
  const { data, isLoading, isError } = useCaseImports();
  const remove = useRemoveCaseImport();
  const [importOpen, setImportOpen] = useState(false);
  const [removing, setRemoving] = useState<CaseImportSummary | null>(null);

  const confirmRemove = () => {
    if (!removing) return;
    remove.mutate(removing.id, {
      onSettled: () => setRemoving(null),
      onError: (error) => toast.error(extractDetail(error) || "Could not remove the import"),
    });
  };

  return (
    <Page>
      <PageHeader
        title="Old case imports"
        description="PDFs you uploaded that are not saved as cases yet. Each one is kept for 30 days."
        actions={
          canImport && (
            <Button intent="primary" icon={<FileUp />} onClick={() => setImportOpen(true)}>
              Import old case
            </Button>
          )
        }
      />
      {isError ? (
        <Banner tone="danger" title="Could not load your imports">
          Check your connection and open this page again.
        </Banner>
      ) : isLoading || !data ? (
        <Skeleton className="h-60 w-full rounded-2xl" aria-label="Loading your imports" />
      ) : data.length === 0 ? (
        <EmptyState
          icon={<FileUp />}
          title="Nothing waiting"
          description="Upload the PDF of an old healing sheet. Its status shows here until you save the case."
        />
      ) : (
        <Card flush>
          <List label="Old case imports">
            {data.map((row) => {
              const state = stateOf(row);
              return (
                <ListRow
                  key={row.id}
                  title={row.fileName}
                  subtitle={row.status === "FAILED" ? failureText(row.failureReason) : uploaded(row.createdAt)}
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
        </Card>
      )}
      <CaseImportSheet open={importOpen} onOpenChange={setImportOpen} />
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
    </Page>
  );
}
