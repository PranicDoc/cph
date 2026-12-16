import { CompactSelect, SegmentedControl, Text } from "@/ui-new/ds";
import type { ReviewStatus, RevisionResponse } from "@/types/review";

const FILTERS: { value: ReviewStatus | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "PENDING_REVIEW", label: "In review" },
  { value: "CHANGES_REQUESTED", label: "Changes requested" },
  { value: "APPROVED", label: "Approved" },
  { value: "DISMISSED", label: "Dismissed" },
];

/** Narrows a review list by status, with a count beside each choice once the list has loaded. */
export function ReviewStatusFilter({
  value,
  onChange,
  items,
}: {
  value: ReviewStatus | "";
  onChange: (status: ReviewStatus | "") => void;
  items?: { status: ReviewStatus }[];
}) {
  return (
    <SegmentedControl
      label="Filter by status"
      value={value || "all"}
      onChange={(next) => onChange(next === "all" ? "" : next)}
      className="max-w-full overflow-x-auto"
      segments={FILTERS.map((f) => ({
        value: f.value,
        label: f.label,
        count: items && (f.value === "all" ? items.length : items.filter((i) => i.status === f.value).length),
      }))}
    />
  );
}

/** Which version of a case sheet is on screen; plain text while there is only one. */
export function RevisionSelect({
  revisions,
  latestRevisionNo,
  value,
  onChange,
}: {
  revisions: RevisionResponse[];
  latestRevisionNo: number;
  value: number;
  onChange: (revisionNo: number) => void;
}) {
  if (revisions.length === 0) return null;
  if (revisions.length === 1) {
    return (
      <Text as="span" size="sm" tone="muted">
        Version {latestRevisionNo}, latest
      </Text>
    );
  }
  return (
    <CompactSelect
      label="Version"
      value={String(value)}
      onChange={(next) => onChange(Number(next))}
      options={revisions.map((r) => ({
        value: String(r.revisionNo),
        label: r.revisionNo === latestRevisionNo ? `Version ${r.revisionNo}, latest` : `Version ${r.revisionNo}`,
      }))}
    />
  );
}
