import { Inbox } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useAllReviews, type AdminReviewItem } from "@/hooks/admin/useAllReviews";
import { useAssignReviewer, useEligibleReviewers, useReviewerAssignments } from "@/hooks/admin/useReviewerAssignments";
import { AssignReviewerDialog } from "@/pages/admin/AssignReviewerDialog";
import { reviewerLabel } from "@/pages/reviews/submissions";
import SuperAdminBanner from "@/pages/reviews/SuperAdminBanner";
import type { ReviewStatus } from "@/types/review";
import { Banner, Button, CompactSelect, EmptyState, Inline, LinkButton, Page, PageHeader, ResponsiveTable, Stack, Text, Toolbar, type TableColumn } from "@/ui-new/ds";
import { shortDate } from "@/ui-new/lib/format";
import { ReviewStatusPill } from "../shared/CaseStatusPill";
import { ReviewStatusFilter } from "../reviews/parts";

const isOpen = (status: ReviewStatus) => status === "PENDING_REVIEW" || status === "CHANGES_REQUESTED";

/** One option per person, by name, after an All choice. */
function people(rows: [string | null, string | null][]): { value: string; label: string }[] {
  const byId = new Map<string, string>();
  rows.forEach(([id, name]) => id && byId.set(id, name || "Unknown"));
  return [{ value: "", label: "All" }, ...[...byId].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label }))];
}

const columns: TableColumn<AdminReviewItem>[] = [
  {
    id: "case",
    header: "Case",
    phone: "title",
    sortValue: (i) => i.caseTitle,
    cell: (i) => (
      <Stack gap="none" className="min-w-0">
        <Text as="span" weight="semibold" className="break-words">
          {i.caseTitle}
        </Text>
        <Text as="span" size="xs" tone="muted" numeric>
          Version {i.latestRevisionNo}
        </Text>
      </Stack>
    ),
  },
  { id: "healer", header: "Healer", phone: "subtitle", sortValue: (i) => i.healerName ?? "", cell: (i) => <Text as="span" size="sm">{i.healerName || "Unknown"}</Text> },
  {
    id: "reviewer",
    header: "Assigned reviewer",
    phone: "detail",
    sortValue: (i) => i.reviewerName ?? "",
    cell: (i) => (
      <Text as="span" size="sm" tone={i.reviewerId ? "default" : "muted"}>
        {reviewerLabel(i.reviewerId, i.reviewerName)}
      </Text>
    ),
  },
  {
    id: "submitted",
    header: "Submitted",
    phone: "detail",
    sortValue: (i) => i.submittedAt ?? "",
    cell: (i) => (
      <Text as="span" size="sm" numeric>
        {i.submittedAt ? shortDate(i.submittedAt) : "—"}
      </Text>
    ),
  },
  {
    id: "status",
    header: "Status",
    phone: "trailing",
    cell: (i) => <ReviewStatusPill status={i.status} label={i.status === "DISMISSED" ? "Dismissed" : undefined} />,
  },
];

/** Super admin only: every submitted case sheet, whoever it is assigned to. */
export default function AllReviewsScreen() {
  const { user } = useAuth();
  const [status, setStatus] = useState<ReviewStatus | "">("");
  const [reviewerId, setReviewerId] = useState("");
  const [healerId, setHealerId] = useState("");
  const [target, setTarget] = useState<{ id: string; fullName: string } | null>(null);

  const chosenPeople = { reviewerId: reviewerId || undefined, healerId: healerId || undefined };
  const list = useAllReviews({ status: status || undefined, ...chosenPeople });
  // Same request as the list while no status is chosen, and as `everything` while nothing is.
  const counted = useAllReviews(chosenPeople).data;
  const everything = useAllReviews().data ?? [];
  const assignments = useReviewerAssignments();
  const eligible = useEligibleReviewers();
  const assign = useAssignReviewer();

  // The picker changes the healer's link, which can differ from the reviewer stored on a closed submission.
  const linkedReviewer = assignments.data?.find((a) => a.healerId === target?.id)?.reviewerId;

  return (
    <Page>
      <PageHeader eyebrow="Reviews" title="All reviews" description="Every submitted case sheet, whoever it is assigned to." />
      <SuperAdminBanner />
      <Stack gap="sm">
        <Toolbar label="Filter reviews">
          <ReviewStatusFilter value={status} onChange={setStatus} items={counted} />
          <Inline gap="sm">
            <CompactSelect label="Reviewer" value={reviewerId} onChange={setReviewerId} options={people(everything.map((i) => [i.reviewerId, i.reviewerName]))} />
            <CompactSelect label="Healer" value={healerId} onChange={setHealerId} options={people(everything.map((i) => [i.healerId, i.healerName]))} />
          </Inline>
        </Toolbar>
        {eligible.isError && (
          <Banner tone="danger" title="Could not load the accounts to reassign to." />
        )}
        <ResponsiveTable
          label="All reviews"
          columns={columns}
          rows={list.data ?? []}
          rowKey={(i) => i.submissionId}
          loading={list.isLoading}
          error={list.isError ? "Could not load the reviews." : undefined}
          onRetry={() => void list.refetch()}
          rowActions={(i) => (
            <Inline gap="xs" justify="end" wrap={false}>
              <Button size="sm" intent="ghost" onClick={() => setTarget({ id: i.healerId, fullName: i.healerName || "Unknown" })} aria-label={`Reassign ${i.healerName || "Unknown"}`}>
                Reassign
              </Button>
              <LinkButton size="sm" intent={i.status === "PENDING_REVIEW" ? "primary" : "secondary"} to={`/reviews/${i.submissionId}`}>
                {isOpen(i.status) ? "Open review" : "View"}
              </LinkButton>
            </Inline>
          )}
          empty={<EmptyState icon={<Inbox />} title="No submissions match." description="Try another status, reviewer or healer." />}
        />
      </Stack>

      {/* Waits for the links so the current reviewer is preselected from the start. */}
      {target && !assignments.isLoading && (
        <AssignReviewerDialog
          key={target.id}
          healer={target}
          candidates={eligible.data ?? []}
          loading={eligible.isLoading}
          note="This reassigns all of this healer's open reviews."
          currentReviewerId={linkedReviewer ?? undefined}
          currentUserId={user?.id}
          pending={assign.isPending}
          onAssign={(chosen) => {
            const healerId = target.id;
            assign.mutate({ healerId, reviewerId: chosen }, { onSuccess: () => setTarget((t) => (t?.id === healerId ? null : t)) });
          }}
          onClose={() => setTarget(null)}
        />
      )}
    </Page>
  );
}
