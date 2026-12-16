import { FileSpreadsheet } from "lucide-react";
import { useProtocolImportJobs, type ProtocolImportJobView } from "@/hooks/admin/useMasterData";
import { Banner, Card, DisclosureList, EmptyState, IconTile, Inline, Skeleton, Stack, StatusPill, Text, type Tone } from "@/ui-new/ds";

const STATUS: Record<ProtocolImportJobView["status"], { tone: Tone; label: string }> = {
  QUEUED: { tone: "neutral", label: "Queued" },
  PROCESSING: { tone: "info", label: "Processing" },
  COMPLETED: { tone: "success", label: "Completed" },
  FAILED: { tone: "danger", label: "Failed" },
};

function JobCard({ job }: { job: ProtocolImportJobView }) {
  const status = STATUS[job.status];
  const errorCount = job.errors.length;
  return (
    <Card padding="md">
      <Inline justify="between" align="start" gap="sm" wrap={false}>
        <Inline gap="sm" wrap={false} className="min-w-0">
          <IconTile icon={<FileSpreadsheet />} tone={job.status === "FAILED" ? "danger" : "brand"} size="sm" />
          <Stack gap="none" className="min-w-0">
            <Text as="span" weight="medium" truncate>{job.originalFilename ?? "—"}</Text>
            <Text as="span" size="xs" tone="muted" numeric>{new Date(job.createdAt).toLocaleString()}</Text>
          </Stack>
        </Inline>
        <StatusPill tone={status.tone}>{status.label}</StatusPill>
      </Inline>
      {job.status === "COMPLETED" && (
        <Text size="sm" tone="muted" numeric>
          {job.totalRows} rows: {job.created} created, {job.updated} updated, {job.skipped} skipped
        </Text>
      )}
      {job.status === "FAILED" && job.failureMessage && <Text size="sm" tone="danger">{job.failureMessage}</Text>}
      {errorCount > 0 && (
        <DisclosureList
          label={`Row errors in ${job.originalFilename ?? "this import"}`}
          items={[
            {
              id: "errors",
              title: `${errorCount} row error${errorCount === 1 ? "" : "s"}`,
              content: (
                <Stack gap="2xs" className="max-h-48 overflow-y-auto">
                  {job.errors.map((err, i) => (
                    <Text key={i} size="xs" tone="danger">{err}</Text>
                  ))}
                </Stack>
              ),
            },
          ]}
        />
      )}
    </Card>
  );
}

export function ImportsTab() {
  const { data, isLoading, isError } = useProtocolImportJobs();
  return (
    <Stack gap="md">
      <Text size="sm" tone="muted">
        Every protocol import you've submitted, newest first. Imports still running refresh by themselves.
      </Text>
      {isLoading && <Skeleton className="h-28 rounded-2xl" />}
      {isError && <Banner tone="danger" title="Failed to load import jobs." />}
      {data?.length === 0 && (
        <EmptyState icon={<FileSpreadsheet />} title="No imports submitted yet" description="Use Import on the Protocols tab to bring in a spreadsheet." />
      )}
      {data && data.length > 0 && (
        <Stack gap="sm">
          {data.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </Stack>
      )}
    </Stack>
  );
}
