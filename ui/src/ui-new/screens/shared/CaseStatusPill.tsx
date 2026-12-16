import { StatusPill } from "@/ui-new/ds";
import type { CaseReviewStatus } from "@/types/review";
import { CASE_STATUS, isCaseStatus, REVIEW_STATUS } from "./caseStatus";

/** A case's status as a coloured pill. Unknown or missing statuses show a dash. */
export function CaseStatusPill({ status }: { status?: string | null }) {
  if (!isCaseStatus(status)) {
    return (
      <StatusPill tone="neutral" dot={false}>
        —
      </StatusPill>
    );
  }
  const meta = CASE_STATUS[status];
  return <StatusPill tone={meta.tone}>{meta.label}</StatusPill>;
}

/** Where a case stands with the reviewing instructor. */
export function ReviewStatusPill({ status, label }: { status: CaseReviewStatus; label?: string }) {
  const meta = REVIEW_STATUS[status];
  return (
    <StatusPill tone={meta.tone} dot={false}>
      {label ?? meta.label}
    </StatusPill>
  );
}
