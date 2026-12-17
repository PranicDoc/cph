import { BadgeCheck, CalendarCheck, Coins, FileText, Plus, RefreshCw, Users } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CaseListTable } from "@/components/CaseListTable";
import { CreditUsageChart } from "@/components/CreditUsageChart";
import { DateRangeFilter } from "@/components/DateRangeFilter";
import { FollowupTable } from "@/components/FollowupTable";
import { PatientGrowthChart } from "@/components/PatientGrowthChart";
import { PendingReportsTable } from "@/components/PendingReportsTable";
import { SessionTrendChart } from "@/components/SessionTrendChart";
import { useAuth } from "@/context/AuthContext";
import { useDashboardSummary } from "@/hooks/useDashboardSummary";
import { useMyApprovedCount } from "@/hooks/useMyApprovedCount";
import type { ChartPeriod } from "@/types/chart";
import { TopProtocolsList, TopSymptomsList } from "../../dashboard/RankedCard";
import { Banner, Button, Grid, Page, PageHeader, Section, StatCard, Stack, TourTarget } from "../../ds";

function greeting(firstName?: string): string {
  const hour = new Date().getHours();
  const prefix = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return firstName ? `${prefix}, ${firstName}` : "Dashboard";
}

function usePeriodFromUrl() {
  const [params] = useSearchParams();
  const period = (params.get("period") as ChartPeriod["period"]) ?? "30d";
  const from = params.get("from") ?? undefined;
  const to = params.get("to") ?? undefined;
  return { key: [period, from ?? "", to ?? ""].join("-"), initial: { period, from, to } as ChartPeriod };
}

/** Practice figures as a bento row of stat cards. */
function PracticeStats() {
  const { data, isLoading, isError, refetch } = useDashboardSummary();
  const approved = useMyApprovedCount();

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
  return (
    <Grid minColumn="xs" gap="md">
      <StatCard loading={isLoading} label="Active patients" value={fmt(data?.activePatients ?? 0)} icon={<Users />} />
      <StatCard loading={isLoading} label="Sessions this month" value={fmt(data?.sessionsThisMonth ?? 0)} icon={<CalendarCheck />} tone="info" />
      <StatCard
        loading={isLoading}
        label="Credits remaining"
        value={fmt(data?.creditsRemaining)}
        unavailable={data?.creditServiceUnavailable ? "Unavailable" : undefined}
        icon={<Coins />}
        tone="warning"
      />
      <StatCard loading={isLoading} label="PDFs this month" value={fmt(data?.pdfsGeneratedThisMonth ?? 0)} icon={<FileText />} tone="success" />
      {approved.data !== undefined && (
        <StatCard loading={isLoading} label="Approved cases" value={fmt(approved.data)} icon={<BadgeCheck />} valueTestId="approved-cases-value" />
      )}
    </Grid>
  );
}

/** Healer home: today's figures, the work queue, then trends, insights and credit use for the chosen period. */
export default function DashboardScreen() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const firstName = user?.fullName?.split(" ")[0] || undefined;
  const healerId = user?.id ?? "";
  const period = usePeriodFromUrl();

  return (
    <Page>
      <PageHeader
        title={greeting(firstName)}
        description="Here is your practice at a glance."
        actions={
          <Button intent="primary" icon={<Plus />} onClick={() => navigate("/registration")}>
            New patient
          </Button>
        }
      />

      <TourTarget id="stats">
        <PracticeStats />
      </TourTarget>

      <Section id="queue" title="Work queue">
        <Grid columns={2}>
          <CaseListTable healerId={healerId} />
          <PendingReportsTable healerId={healerId} />
        </Grid>
        <FollowupTable healerId={healerId} />
      </Section>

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
        <Section id="insights" title="Insights">
          <Grid columns={2}>
            <TopSymptomsList healerId={healerId} initialPeriod={period.initial} />
            <TopProtocolsList healerId={healerId} initialPeriod={period.initial} />
          </Grid>
        </Section>
        <Section id="credits" title="Credit usage">
          <CreditUsageChart healerId={healerId} initialPeriod={period.initial} />
        </Section>
      </Stack>
    </Page>
  );
}
