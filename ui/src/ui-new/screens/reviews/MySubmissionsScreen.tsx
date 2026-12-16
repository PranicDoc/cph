import { CheckCircle2, Clock3, FileCheck2, PenLine } from "lucide-react";
import { useEffect } from "react";
import { useEventStream } from "@/hooks/useEventStream";
import { useMySubmissions } from "@/hooks/useMySubmissions";
import { SubmitFromPdfs } from "@/pages/reviews/SubmitFromPdfs";
import { newestByCase, reviewerLabel } from "@/pages/reviews/submissions";
import { formatWhen } from "@/pages/reviews/ui";
import type { SubmissionResponse } from "@/types/review";
import {
  EmptyState,
  Grid,
  LinkButton,
  Page,
  PageHeader,
  ResponsiveTable,
  Stack,
  StatCard,
  Text,
  TextLink,
  type TableColumn,
} from "@/ui-new/ds";
import { ReviewStatusPill } from "@/ui-new/screens/shared/CaseStatusPill";

const needsResubmit = (s: SubmissionResponse) => s.status === "CHANGES_REQUESTED" || s.status === "DISMISSED";

/** A superseded submission is history: it can only be viewed. */
function actionLabel(s: SubmissionResponse, superseded: boolean): string {
  if (superseded || s.status === "APPROVED") return "View";
  return needsResubmit(s) ? "Open and resubmit" : "Open";
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Counts cases, not submissions: a case's newest submission is its current state. */
function SubmissionCounts({ submissions }: { submissions: SubmissionResponse[] }) {
  const current = [...newestByCase(submissions).values()];
  return (
    <Grid columns={3} gap="md">
      <StatCard
        label="Approved cases"
        icon={<CheckCircle2 />}
        tone="success"
        value={current.filter((s) => s.status === "APPROVED").length}
        hint="Shown on your dashboard"
      />
      <StatCard
        label="Waiting for your instructor"
        icon={<Clock3 />}
        tone="brand"
        value={current.filter((s) => s.status === "PENDING_REVIEW").length}
        hint="You are notified when they decide"
      />
      <StatCard
        label="Needs your attention"
        icon={<PenLine />}
        tone="warning"
        value={current.filter(needsResubmit).length}
        hint="Changes requested or approval set aside"
      />
    </Grid>
  );
}

/** Every version sent for one submission, newest last, with how it was sent. */
function VersionList({ s }: { s: SubmissionResponse }) {
  return (
    <Stack gap="2xs">
      {s.revisions.map((r) => (
        <Text key={r.revisionNo} size="xs" tone="muted" numeric>
          <Text as="span" size="xs" weight="semibold" tone="default">
            Version {r.revisionNo}
          </Text>{" "}
          · {formatDate(r.submittedAt)} · {r.submittedVia === "AUTO" ? "Sent automatically" : "Submitted by you"}
        </Text>
      ))}
    </Stack>
  );
}

/**
 * The healer's own review history: each submission with its status and every version sent. Live:
 * stream events refetch it, and opening the page clears the nav dot.
 */
export default function MySubmissionsScreen() {
  const { unreadCount, resetUnread } = useEventStream();
  // Also when an event arrives while the page is open: nothing here is left unseen.
  useEffect(() => resetUnread(), [resetUnread, unreadCount]);

  const { data, isLoading, isError, refetch } = useMySubmissions();
  const newest = newestByCase(data ?? []);
  const superseded = (s: SubmissionResponse) => newest.get(s.caseId) !== s;

  const columns: TableColumn<SubmissionResponse>[] = [
    {
      id: "case",
      header: "Case",
      phone: "title",
      width: "32%",
      sortValue: (s) => s.caseTitle,
      cell: (s) => (
        <Stack gap="2xs">
          <Text as="span" weight="semibold" className="break-words">
            {s.caseTitle}
          </Text>
          {s.reviewerId != null && (
            <Text as="span" size="xs" tone="muted">
              Instructor: {reviewerLabel(s.reviewerId, s.reviewerName)}
            </Text>
          )}
          <TextLink to={`/cases/${s.caseId}/summary`} className="text-xs">
            View case
          </TextLink>
        </Stack>
      ),
    },
    {
      id: "updated",
      header: "Last update",
      sortValue: (s) => s.updatedAt,
      cell: (s) => (
        <Text as="span" size="sm" numeric>
          {formatWhen(s.updatedAt)}
        </Text>
      ),
    },
    { id: "versions", header: "Versions", cell: (s) => <VersionList s={s} /> },
    { id: "status", header: "Status", phone: "trailing", cell: (s) => <ReviewStatusPill status={s.status} label={s.status === "DISMISSED" ? "Dismissed, submit again" : undefined} /> },
  ];

  return (
    <Page>
      <PageHeader
        eyebrow="Reviews"
        title="My submissions"
        description="Case sheets you sent to your instructor. The status tells you what to do next."
        actions={<SubmitFromPdfs />}
      />
      {data && data.length > 0 && <SubmissionCounts submissions={data} />}
      <ResponsiveTable
        label="Your submissions"
        columns={columns}
        rows={data ?? []}
        rowKey={(s) => s.id}
        loading={isLoading}
        error={isError ? "Could not load your submissions." : undefined}
        onRetry={() => void refetch()}
        rowActions={(s) => (
          <LinkButton to={`/submissions/${s.id}`} size="sm" intent={!superseded(s) && needsResubmit(s) ? "primary" : "secondary"}>
            {actionLabel(s, superseded(s))}
          </LinkButton>
        )}
        empty={
          <EmptyState
            icon={<FileCheck2 />}
            title="No submissions yet"
            description="You haven't submitted any cases for review yet. Send a closed case's PDF to your instructor to start."
          />
        }
      />
    </Page>
  );
}
