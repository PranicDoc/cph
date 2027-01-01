import { FileText, Plus, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CaseListTable } from "@/components/CaseListTable";
import { CreditUsageChart } from "@/components/CreditUsageChart";
import { DateRangeFilter } from "@/components/DateRangeFilter";
import { FollowupTable } from "@/components/FollowupTable";
import { PatientGrowthChart } from "@/components/PatientGrowthChart";
import { PendingReportsTable } from "@/components/PendingReportsTable";
import { SessionTrendChart } from "@/components/SessionTrendChart";
import { useAuth } from "@/context/AuthContext";
import { useCreditAccount } from "@/hooks/useCreditAccount";
import { useDashboardCases } from "@/hooks/useDashboardCases";
import { useDashboardSummary } from "@/hooks/useDashboardSummary";
import { useFollowups } from "@/hooks/useFollowups";
import { useMyApprovedCount } from "@/hooks/useMyApprovedCount";
import { usePendingReports } from "@/hooks/usePendingReports";
import { useSessionTrends } from "@/hooks/useSessionTrends";
import { useTopProtocols } from "@/hooks/useTopProtocols";
import type { ChartPeriod } from "@/types/chart";
import type { DashboardCase } from "@/types/workqueue";
import { CertificationStrip } from "../../components/Certification";
import { TopSymptomsList } from "../../dashboard/RankedCard";
import {
  Banner,
  Button,
  Card,
  ColumnChart,
  CompactSelect,
  CompactTile,
  EmptyState,
  Grid,
  Heading,
  Inline,
  LinkButton,
  Page,
  PageHeader,
  QueueList,
  RankBars,
  ResponsiveSheet,
  Section,
  Skeleton,
  StatCard,
  StatusPill,
  Stack,
  Surface,
  Text,
  TourTarget,
  type QueueItem,
} from "../../ds";
import { dayColumns, greeting, lastSessionLine, todayLine } from "./dashboardText";

const SEVEN_DAYS: ChartPeriod = { period: "7d" };

function usePeriodFromUrl() {
  const [params] = useSearchParams();
  const period = (params.get("period") as ChartPeriod["period"]) ?? "30d";
  const from = params.get("from") ?? undefined;
  const to = params.get("to") ?? undefined;
  return { key: [period, from ?? "", to ?? ""].join("-"), initial: { period, from, to } as ChartPeriod };
}

const fullName = (c: { patientFirstName: string; patientLastName: string }) => `${c.patientFirstName} ${c.patientLastName}`.trim();

/** The case to pick up next: the most recent active case, with the two after it as small tiles. */
function UpNext({ healerId }: { healerId: string }) {
  const navigate = useNavigate();
  const { data, isLoading } = useDashboardCases(healerId, "", 0);
  const [first, ...rest] = data?.content ?? [];
  const open = (c: DashboardCase) => navigate(`/cases/${c.caseId}/summary`);
  const session = (c: DashboardCase) => navigate(`/session/${c.caseId}`);

  return (
    <TourTarget id="up-next" className="lg:col-span-2">
      <Surface material="hero" className="h-full">
        {isLoading ? (
          <Stack gap="sm" aria-hidden="true">
            <Skeleton className="h-6 w-40 rounded-full" />
            <Skeleton className="h-8 w-64 rounded" />
            <Skeleton className="h-4 w-48 rounded" />
          </Stack>
        ) : !first ? (
          <EmptyState
            title="No active cases"
            description="Register a patient, or start a draft case from Patients. It will show here once it's active."
            compact
            actions={<Button intent="primary" icon={<Plus />} onClick={() => navigate("/registration")}>New patient</Button>}
          />
        ) : (
          <Stack gap="md">
            <Inline justify="between" gap="sm">
              <StatusPill tone="brand" dot={false}>Up next</StatusPill>
              <Text as="span" size="sm" tone="muted">{lastSessionLine(first.lastSessionDate)}</Text>
            </Inline>
            <Inline justify="between" align="end" gap="md">
              <Stack gap="xs" className="min-w-0">
                <Heading level={2} size="xl" className="truncate !text-[24px] md:!text-[30px] !leading-tight">{fullName(first)}</Heading>
                <Inline gap="xs">
                  <StatusPill tone={first.status === "ACTIVE" ? "success" : "warning"}>
                    {first.status === "ACTIVE" ? "Case in progress" : "Draft case"}
                  </StatusPill>
                </Inline>
              </Stack>
              <Inline gap="xs" className="max-sm:w-full max-sm:[&>*]:flex-1">
                <Button intent="secondary" onClick={() => open(first)}>Open case</Button>
                <Button intent="primary" onClick={() => session(first)}>
                  {first.status === "ACTIVE" ? "Continue session" : "Finish draft"}
                </Button>
              </Inline>
            </Inline>
            {rest.length > 0 && (
              <Grid columns={2} gap="sm" className="max-sm:hidden">
                {rest.slice(0, 2).map((c) => (
                  <CompactTile
                    key={c.caseId}
                    title={fullName(c)}
                    meta={`${c.status === "ACTIVE" ? "In progress" : "Draft"} · ${lastSessionLine(c.lastSessionDate)}`}
                    onClick={() => open(c)}
                    ariaLabel={`Open ${fullName(c)}'s case`}
                  />
                ))}
              </Grid>
            )}
          </Stack>
        )}
      </Surface>
    </TourTarget>
  );
}

type QueueSheet = "cases" | "reports" | "followups";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Counts of work waiting, each opening the full list in a sheet. */
function WorkQueue({ healerId, onOpen }: { healerId: string; onOpen: (sheet: QueueSheet) => void }) {
  const cases = useDashboardCases(healerId, "", 0);
  const reports = usePendingReports(healerId, "", 0);
  const followups = useFollowups(healerId);
  const loading = cases.isLoading || reports.isLoading || followups.isLoading;

  const reportCount = reports.data?.totalElements ?? 0;
  const caseCount = cases.data?.totalElements ?? 0;
  const followupCount = followups.data?.length ?? 0;

  const items: QueueItem[] = [];
  if (reportCount > 0)
    items.push({
      id: "reports",
      tone: "warning",
      text: plural(reportCount, "closed case needs a PDF", "closed cases need a PDF"),
      action: { label: "View", ariaLabel: "View closed cases that need a PDF", onClick: () => onOpen("reports") },
    });
  if (caseCount > 0)
    items.push({
      id: "cases",
      tone: "brand",
      text: plural(caseCount, "case in progress", "cases in progress"),
      action: { label: "Review", ariaLabel: "Review cases in progress", onClick: () => onOpen("cases") },
    });
  if (followupCount > 0)
    items.push({
      id: "followups",
      tone: "info",
      text: plural(followupCount, "feedback request sent", "feedback requests sent"),
      action: { label: "Plan", ariaLabel: "Plan follow-ups", onClick: () => onOpen("followups") },
    });

  return (
    <TourTarget id="section-queue">
      <Card title="Work queue" titleLevel={2} className="h-full">
        {loading ? (
          <Stack gap="sm" aria-hidden="true">
            <Skeleton className="h-5 w-full rounded" />
            <Skeleton className="h-5 w-4/5 rounded" />
            <Skeleton className="h-5 w-3/5 rounded" />
          </Stack>
        ) : (
          <QueueList items={items} empty={<Text size="sm" tone="muted">Nothing is waiting. Every closed case has its PDF.</Text>} />
        )}
      </Card>
    </TourTarget>
  );
}

/** The four figures from the mockup, each with a true caption under it. */
function PracticeStats() {
  const { data, isLoading, isError, refetch } = useDashboardSummary();
  const approved = useMyApprovedCount();
  const { data: account } = useCreditAccount();

  if (isError) {
    return (
      <Banner
        tone="danger"
        title="The dashboard figures didn't load"
        actions={<Button size="sm" intent="primary" icon={<RefreshCw />} onClick={() => refetch()}>Refresh dashboard</Button>}
      >
        Try refreshing. Your patients and sessions are safe.
      </Banner>
    );
  }

  const fmt = (n: number | null | undefined) => (n == null ? null : n.toLocaleString());
  const pdfs = data?.pdfsGeneratedThisMonth ?? 0;
  return (
    <Grid columns={4} gap="md">
      <StatCard loading={isLoading} label="Active patients" value={fmt(data?.activePatients ?? 0)} hint="in your practice" />
      <StatCard loading={isLoading} label="Sessions this month" value={fmt(data?.sessionsThisMonth ?? 0)} hint={plural(pdfs, "PDF made", "PDFs made")} />
      {approved.data !== undefined ? (
        <StatCard loading={isLoading} label="Approved cases" value={fmt(approved.data)} hint="approved by a reviewer" valueTestId="approved-cases-value" />
      ) : (
        <StatCard loading={isLoading} label="PDFs this month" value={fmt(pdfs)} hint="reports made" />
      )}
      <StatCard
        loading={isLoading}
        label="Credits remaining"
        value={fmt(data?.creditsRemaining)}
        unavailable={data?.creditServiceUnavailable ? "Unavailable" : undefined}
        hint={account?.plan_tier ? `${account.plan_tier.toUpperCase()} plan` : undefined}
      />
    </Grid>
  );
}

/** Sessions per day for the last week, as columns. */
function SessionsPerDay({ healerId }: { healerId: string }) {
  const { data, isLoading, isError, refetch } = useSessionTrends(healerId, SEVEN_DAYS);
  return (
    <Card title="Sessions per day" titleLevel={2} actions={<Text as="span" size="sm" tone="muted">Last 7 days</Text>} className="lg:col-span-2">
      {isLoading ? (
        <Skeleton className="h-40 w-full rounded-xl" />
      ) : isError ? (
        <Inline justify="between" gap="sm">
          <Text size="sm" tone="danger">The session counts didn't load.</Text>
          <Button size="sm" intent="secondary" onClick={() => refetch()}>Try again</Button>
        </Inline>
      ) : (
        <ColumnChart label="Sessions per day, last 7 days" data={dayColumns(data ?? [], 7)} />
      )}
    </Card>
  );
}

/** The protocols used most in the last 7, 30 or 90 days (30 to start). */
function TopProtocols({ healerId }: { healerId: string }) {
  const [period, setPeriod] = useState<ChartPeriod["period"]>("30d");
  const { data, isLoading, isError, refetch } = useTopProtocols(healerId, { period });
  const rows = (data ?? []).slice(0, 5).map((d) => ({ label: d.protocol, value: d.count }));
  return (
    <Card title="Top protocols" titleLevel={2} actions={<CompactSelect label="Last" value={period} onChange={(v) => setPeriod(v as ChartPeriod["period"])} options={PERIODS} />}>
      {isLoading ? (
        <Stack gap="sm" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-6 w-full rounded" />)}
        </Stack>
      ) : isError ? (
        <Inline justify="between" gap="sm">
          <Text size="sm" tone="danger">The protocols didn't load.</Text>
          <Button size="sm" intent="secondary" onClick={() => refetch()}>Try again</Button>
        </Inline>
      ) : rows.length === 0 ? (
        <Text size="sm" tone="muted">No protocols used in this period.</Text>
      ) : (
        <RankBars label="Top protocols" rows={rows} />
      )}
    </Card>
  );
}

const PERIODS = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
];

const SHEET_TITLES: Record<QueueSheet, string> = { cases: "Cases in progress", reports: "Closed cases that need a PDF", followups: "Follow-ups" };

/** Healer home, laid out as the mockup: next case and work queue, four figures, the week and top protocols, then longer trends. */
export default function DashboardScreen() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const firstName = user?.fullName?.split(" ")[0] || undefined;
  const healerId = user?.id ?? "";
  const period = usePeriodFromUrl();
  const [sheet, setSheet] = useState<QueueSheet | null>(null);

  return (
    <Page>
      <PageHeader
        eyebrow={<Text size="sm" tone="muted">{todayLine()}</Text>}
        title={greeting(firstName)}
        actions={
          <>
            <LinkButton to="/pdf-list" intent="secondary" icon={<FileText />}>Generated PDFs</LinkButton>
            <Button intent="primary" icon={<Plus />} onClick={() => navigate("/registration")}>
              New patient
            </Button>
          </>
        }
      />

      <CertificationStrip />

      <Grid gap="md" className="grid-cols-1 lg:grid-cols-3">
        <UpNext healerId={healerId} />
        <WorkQueue healerId={healerId} onOpen={setSheet} />
      </Grid>

      <TourTarget id="stats">
        <PracticeStats />
      </TourTarget>

      <Grid gap="md" className="grid-cols-1 lg:grid-cols-3">
        <SessionsPerDay healerId={healerId} />
        <TopProtocols healerId={healerId} />
      </Grid>

      <Stack gap="lg" key={period.key}>
        <TourTarget id="date-range">
          <DateRangeFilter />
        </TourTarget>
        <Section id="trends" title="Trends">
          <Grid columns={2}>
            <SessionTrendChart healerId={healerId} initialPeriod={period.initial} />
            <PatientGrowthChart healerId={healerId} initialPeriod={period.initial} />
          </Grid>
        </Section>
        <Section id="insights" title="Symptoms and credit use">
          <Grid columns={2}>
            <TopSymptomsList healerId={healerId} initialPeriod={period.initial} />
            <CreditUsageChart healerId={healerId} initialPeriod={period.initial} />
          </Grid>
        </Section>
      </Stack>

      <ResponsiveSheet open={sheet !== null} onOpenChange={(o) => !o && setSheet(null)} title={sheet ? SHEET_TITLES[sheet] : ""} size="lg">
        {sheet === "cases" && <CaseListTable healerId={healerId} />}
        {sheet === "reports" && <PendingReportsTable healerId={healerId} />}
        {sheet === "followups" && <FollowupTable healerId={healerId} />}
      </ResponsiveSheet>
    </Page>
  );
}
