import { Download, FileText } from "lucide-react";
import { SubmitForReviewButton } from "@/pages/reviews/SubmitForReviewButton";
import {
  Button,
  EmptyState,
  Inline,
  LoadMoreTrigger,
  Page,
  PageHeader,
  PersonAvatar,
  ResponsiveTable,
  SearchField,
  Stack,
  Text,
  Toolbar,
  type TableColumn,
} from "@/ui-new/ds";
import { ReviewStatusPill } from "../../shared/CaseStatusPill";
import { usePdfReports, type PdfReport } from "./usePdfReports";
import { useReportDownload } from "./useReportDownload";

const columns: TableColumn<PdfReport>[] = [
  {
    id: "patient",
    header: "Patient",
    width: "45%",
    phone: "title",
    sortValue: (r) => r.patientName,
    cell: (r) => (
      <Inline gap="sm" wrap={false}>
        <PersonAvatar name={r.patientName} size="sm" />
        <Text as="span" weight="medium" truncate>
          {r.patientName}
        </Text>
      </Inline>
    ),
  },
  {
    id: "created",
    header: "Created",
    width: "20%",
    phone: "subtitle",
    sortValue: (r) => r.completedAt,
    cell: (r) => (
      <Text as="span" size="sm" tone="muted" numeric>
        {r.completedAt ? new Date(r.completedAt).toLocaleDateString() : "—"}
      </Text>
    ),
  },
];

/** The healer's generated case reports, ready to download or send for review. */
export default function PdfReportsScreen() {
  const list = usePdfReports();
  const download = useReportDownload();

  return (
    <Page>
      <PageHeader
        eyebrow="Reports"
        title="PDF reports"
        description="Reports for your closed and continued cases. New ones appear here as soon as they are ready."
      />
      <Stack gap="sm">
        <Toolbar label="Search reports">
          <SearchField
            label="Search reports"
            placeholder="Search by patient name"
            value={list.search}
            onChange={list.setSearch}
            className="min-w-0 flex-1 sm:max-w-md"
          />
        </Toolbar>
        <ResponsiveTable<PdfReport>
          label="PDF reports"
          columns={columns}
          rows={list.reports}
          rowKey={(r) => r.healingCaseId}
          loading={list.loading}
          error={list.failed ? "Check your connection and try again." : undefined}
          onRetry={list.retry}
          rowActions={(r) => {
            const review = list.reviews?.[r.healingCaseId];
            return (
              <>
                {review && <ReviewStatusPill status={review.status} />}
                {review?.eligible && <SubmitForReviewButton caseId={r.healingCaseId} status={review.status} />}
                <Button size="sm" intent="secondary" icon={<Download />} onClick={() => download(r)} aria-label={`Download ${r.patientName}'s report`}>
                  Download
                </Button>
              </>
            );
          }}
          empty={
            <EmptyState
              icon={<FileText />}
              title={list.search ? "No reports match" : "No reports yet"}
              description={
                list.search
                  ? "Try another patient name."
                  : "Generate a PDF from a closed or continued case in the patient directory, and it will show up here."
              }
            />
          }
        />
        {!list.loading && list.reports.length > 0 && (
          <LoadMoreTrigger hasMore={list.hasMore} loading={list.loadingMore} onLoadMore={list.loadMore} label="Load more reports" />
        )}
      </Stack>
    </Page>
  );
}
