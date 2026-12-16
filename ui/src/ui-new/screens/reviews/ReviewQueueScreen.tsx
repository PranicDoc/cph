import { ClipboardCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useEventStream } from "@/hooks/useEventStream";
import { useReviewInbox, type InboxItem } from "@/hooks/useReviewInbox";
import { formatWhen } from "@/pages/reviews/ui";
import type { ReviewStatus } from "@/types/review";
import { EmptyState, LinkButton, Page, PageHeader, ResponsiveTable, Stack, Text, Toolbar, type TableColumn } from "@/ui-new/ds";
import { ReviewStatusPill } from "@/ui-new/screens/shared/CaseStatusPill";
import { ReviewStatusFilter } from "./parts";

const isOpen = (s: ReviewStatus) => s === "PENDING_REVIEW" || s === "CHANGES_REQUESTED";

const columns: TableColumn<InboxItem>[] = [
  {
    id: "case",
    header: "Case",
    phone: "title",
    width: "30%",
    sortValue: (r) => r.caseTitle,
    cell: (r) => (
      <Text as="span" weight="semibold" className="break-words">
        {r.caseTitle}
      </Text>
    ),
  },
  { id: "healer", header: "Healer", phone: "subtitle", sortValue: (r) => r.healerName ?? "", cell: (r) => r.healerName },
  {
    id: "submitted",
    header: "Submitted",
    sortValue: (r) => r.submittedAt ?? "",
    cell: (r) => (
      <Text as="span" size="sm" numeric>
        {formatWhen(r.submittedAt)}
      </Text>
    ),
  },
  {
    id: "version",
    header: "Version",
    sortValue: (r) => r.latestRevisionNo,
    cell: (r) => (
      <Text as="span" size="sm" numeric>
        {r.latestRevisionNo}
      </Text>
    ),
  },
  { id: "status", header: "Status", phone: "trailing", cell: (r) => <ReviewStatusPill status={r.status} /> },
];

/** The instructor's queue of submitted case sheets, oldest first. Live: stream events refetch it. */
export default function ReviewQueueScreen() {
  const [status, setStatus] = useState<ReviewStatus | "">("");
  const { unreadCount, resetUnread } = useEventStream();
  // Also when an event arrives while the queue is open: it is already on screen.
  useEffect(() => resetUnread(), [resetUnread, unreadCount]);

  const { data, isLoading, isError, refetch } = useReviewInbox(status || undefined);
  // The whole queue, for the filter counts; the same request as the list while unfiltered.
  const all = useReviewInbox().data;
  const waiting = all?.filter((i) => isOpen(i.status)).length;

  return (
    <Page>
      <PageHeader
        eyebrow="Reviews"
        title="Review queue"
        description={
          waiting === undefined
            ? "Case sheets submitted by the healers you review, oldest first."
            : waiting === 0
              ? "Nothing is waiting for you. Case sheets show here as healers submit them."
              : `${waiting === 1 ? "1 case sheet is" : `${waiting} case sheets are`} waiting for your decision, oldest first.`
        }
      />
      <Stack gap="sm">
        <Toolbar label="Filter reviews">
          <ReviewStatusFilter value={status} onChange={setStatus} items={all} />
        </Toolbar>
        <ResponsiveTable
          label="Submitted case sheets"
          columns={columns}
          rows={data ?? []}
          rowKey={(r) => r.submissionId}
          loading={isLoading}
          error={isError ? "Could not load your review queue." : undefined}
          onRetry={() => void refetch()}
          rowActions={(r) => (
            <LinkButton to={`/reviews/${r.submissionId}`} size="sm" intent={r.status === "PENDING_REVIEW" ? "primary" : "secondary"}>
              {isOpen(r.status) ? "Open review" : "View"}
            </LinkButton>
          )}
          empty={
            <EmptyState
              icon={<ClipboardCheck />}
              title={status ? "No case sheets with this status" : "No submissions to review"}
              description={status ? "Pick another status to see the rest." : "When a healer you review sends a case sheet, it shows here."}
            />
          }
        />
      </Stack>
    </Page>
  );
}
