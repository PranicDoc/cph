import { Link2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useAdminHealers } from "@/hooks/admin/useAdminHealers";
import {
  useAssignReviewer,
  useEligibleReviewers,
  useReviewerAssignments,
  useUnassignReviewer,
  type ReviewerAssignment,
} from "@/hooks/admin/useReviewerAssignments";
import { AssignReviewerDialog } from "@/pages/admin/AssignReviewerDialog";
import { Button, EmptyState, Inline, Page, PageHeader, PersonAvatar, ResponsiveTable, Stack, Text, type TableColumn } from "@/ui-new/ds";

type HealerRow = { id: string; fullName: string; email: string; link?: ReviewerAssignment };

/** Super admin chooses who reviews each healer's cases. Any active account can be the reviewer. */
export default function ReviewerLinksScreen() {
  const { user } = useAuth();
  const healers = useAdminHealers();
  const assignments = useReviewerAssignments();
  const eligible = useEligibleReviewers();
  const assign = useAssignReviewer();
  const unassign = useUnassignReviewer();
  const [target, setTarget] = useState<{ id: string; fullName: string } | null>(null);

  const reviewerByHealer = useMemo(() => new Map((assignments.data ?? []).map((a) => [a.healerId, a])), [assignments.data]);
  const rows: HealerRow[] = (healers.data ?? [])
    .filter((h) => h.active)
    .map((h) => ({ id: h.id, fullName: h.fullName, email: h.email, link: reviewerByHealer.get(h.id) }));
  const isLoading = healers.isLoading || assignments.isLoading || eligible.isLoading;
  const isError = healers.isError || assignments.isError || eligible.isError;
  const linked = rows.filter((r) => r.link).length;

  const columns: TableColumn<HealerRow>[] = [
    {
      id: "healer",
      header: "Healer",
      phone: "title",
      sortValue: (r) => r.fullName,
      cell: (r) => (
        <Inline gap="sm" align="center" wrap={false}>
          <PersonAvatar name={r.fullName} size="sm" />
          <Stack gap="none" className="min-w-0">
            <Text as="span" weight="medium">
              {r.fullName}
            </Text>
            <Text as="span" size="xs" tone="muted" className="break-all">
              {r.email}
            </Text>
          </Stack>
        </Inline>
      ),
    },
    {
      id: "reviewer",
      header: "Reviewer",
      phone: "subtitle",
      sortValue: (r) => r.link?.reviewerName ?? "",
      cell: (r) => (
        <Text as="span" size="sm" tone={r.link ? "default" : "muted"} data-testid={`reviewer-${r.id}`}>
          {r.link ? (r.link.reviewerName ?? "Unknown") : "Not linked"}
        </Text>
      ),
    },
    {
      id: "approved",
      header: "Approved cases",
      align: "end",
      phone: "trailing",
      sortValue: (r) => r.link?.approvedCount ?? -1,
      // The API counts approved cases only for linked healers.
      cell: (r) =>
        r.link ? (
          <Text as="span" numeric data-testid={`approved-${r.id}`}>
            {r.link.approvedCount ?? 0}
          </Text>
        ) : null,
    },
  ];

  return (
    <Page>
      <PageHeader
        eyebrow="Reviews"
        title="Reviewer links"
        description={isLoading ? "Choose who reviews each healer's cases." : `Choose who reviews each healer's cases. ${linked} of ${rows.length} healers are linked.`}
      />
      <ResponsiveTable
        label="Reviewer links"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={isLoading}
        error={isError ? "Failed to load reviewer assignments." : undefined}
        onRetry={() => {
          void healers.refetch();
          void assignments.refetch();
          void eligible.refetch();
        }}
        rowActions={(r) => (
          <Inline gap="xs" justify="end" wrap={false}>
            <Button
              size="sm"
              intent={r.link ? "secondary" : "primary"}
              onClick={() => setTarget({ id: r.id, fullName: r.fullName })}
              aria-label={r.link ? `Change reviewer for ${r.fullName}` : `Assign a reviewer for ${r.fullName}`}
            >
              {r.link ? "Change" : "Assign"}
            </Button>
            {r.link && (
              <Button size="sm" intent="ghost" disabled={unassign.isPending} onClick={() => unassign.mutate(r.id)} aria-label={`Unlink instructor from ${r.fullName}`}>
                Unlink
              </Button>
            )}
          </Inline>
        )}
        empty={<EmptyState icon={<Link2 />} title="No active healers." description="Healers show here once their accounts are active." />}
      />

      {target && (
        <AssignReviewerDialog
          key={target.id}
          healer={target}
          candidates={eligible.data ?? []}
          currentReviewerId={reviewerByHealer.get(target.id)?.reviewerId ?? undefined}
          currentUserId={user?.id}
          pending={assign.isPending}
          onAssign={(reviewerId) => {
            const healerId = target.id;
            // A late success must not close a picker opened since for another healer.
            assign.mutate({ healerId, reviewerId }, { onSuccess: () => setTarget((t) => (t?.id === healerId ? null : t)) });
          }}
          onClose={() => setTarget(null)}
        />
      )}
    </Page>
  );
}
