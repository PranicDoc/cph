import { DatabaseZap, Plus, UserX, Wallet } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { DeletedPatientsPanel } from "@/components/admin/DeletedPatientsPanel";
import { EraseHealerSheet } from "@/components/admin/EraseHealerSheet";
import { RefreshCacheSheet } from "@/components/admin/RefreshCacheSheet";
import { useAuth } from "@/context/AuthContext";
import { useAdminAccounts, type AdminAccount } from "@/hooks/admin/useAdminAccounts";
import CustomPlanSheet from "@/ui-new/admin/CustomPlanSheet";
import { endsSoon, relativeFromNow, shortDate } from "@/ui-new/lib/format";
import {
  Button,
  EmptyState,
  Page,
  PageHeader,
  Pagination,
  ResponsiveTable,
  SegmentedControl,
  Stack,
  StatusPill,
  Text,
  Toolbar,
  type TableColumn,
} from "@/ui-new/ds";

type OwnerFilter = "all" | "HEALER" | "CLINIC";
const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const PLAN_TONE: Record<string, "neutral" | "info" | "brand" | "warning"> = { FREE: "neutral", STARTER: "info", PRO: "brand", ENTERPRISE: "warning" };

const columns: TableColumn<AdminAccount>[] = [
  {
    id: "owner",
    header: "Owner",
    phone: "title",
    width: "26%",
    cell: (a) => (
      <Stack gap="2xs">
        <Text as="span" weight="semibold" className={a.owner_name ? undefined : "font-mono text-xs"}>
          {a.owner_name ?? `${a.owner_id.slice(0, 13)}…`}
        </Text>
        <Text as="span" size="xs" tone="muted">
          {titleCase(a.owner_type)}
        </Text>
      </Stack>
    ),
  },
  { id: "free", header: "Free", align: "end", cell: (a) => <Text as="span" numeric>{a.free_balance}</Text> },
  { id: "paid", header: "Paid", align: "end", cell: (a) => <Text as="span" numeric>{a.paid_balance}</Text> },
  {
    id: "plan",
    header: "Plan",
    phone: "trailing",
    cell: (a) => (
      <StatusPill tone={PLAN_TONE[a.plan_tier] ?? "neutral"} dot={false}>
        {titleCase(a.plan_tier)}
      </StatusPill>
    ),
  },
  {
    id: "ends",
    header: "Plan ends",
    cell: (a) =>
      a.plan_expires_at ? (
        <Stack gap="2xs">
          <Text as="span" size="sm" numeric>
            {shortDate(a.plan_expires_at)}
          </Text>
          <Text as="span" size="xs" tone={endsSoon(a.plan_expires_at) ? "warning" : "muted"}>
            {relativeFromNow(a.plan_expires_at)}
          </Text>
        </Stack>
      ) : (
        <Text as="span" size="sm" tone="muted">
          {a.plan_tier === "FREE" ? "Free plan" : "No plan end"}
        </Text>
      ),
  },
  { id: "payg", header: "Pay as you go", cell: (a) => <Text as="span" size="sm" tone="muted">{a.payg_enabled ? "On" : "Off"}</Text> },
  { id: "created", header: "Created", cell: (a) => <Text as="span" size="sm" tone="muted" numeric>{shortDate(a.created_at)}</Text> },
];

/** Credit balances and plans for every healer and clinic; a row opens its transactions. */
export default function AccountsScreen() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "SUPADM";
  const [sheet, setSheet] = useState<"plan" | "erase" | "cache" | null>(null);
  const [page, setPage] = useState(0);
  const [ownerType, setOwnerType] = useState<OwnerFilter>("all");
  const { data, isLoading, isError, refetch } = useAdminAccounts(ownerType === "all" ? undefined : ownerType, page);

  return (
    <Page>
      <PageHeader
        eyebrow="Billing"
        title="Credit accounts"
        description="Credit balances and plans for every healer and clinic."
        actions={
          isSuperAdmin && (
            <>
              <Button intent="ghost" icon={<DatabaseZap />} onClick={() => setSheet("cache")}>
                Refresh cache
              </Button>
              <Button intent="danger-soft" icon={<UserX />} onClick={() => setSheet("erase")}>
                Erase healer
              </Button>
              <Button intent="primary" icon={<Plus />} onClick={() => setSheet("plan")}>
                Set custom plan
              </Button>
            </>
          )
        }
      />
      <Stack gap="sm">
        <Toolbar label="Filter accounts">
          <SegmentedControl
            label="Account type"
            value={ownerType}
            onChange={(next) => {
              setOwnerType(next);
              setPage(0);
            }}
            segments={[
              { value: "all", label: "All" },
              { value: "HEALER", label: "Healers" },
              { value: "CLINIC", label: "Clinics" },
            ]}
          />
        </Toolbar>
        <ResponsiveTable
          label="Credit accounts"
          columns={columns}
          rows={data?.content ?? []}
          rowKey={(a) => a.id}
          loading={isLoading}
          error={isError ? "Failed to load accounts." : undefined}
          onRetry={() => void refetch()}
          onRowSelect={(a) => navigate(`/admin/accounts/${a.owner_type}/${a.owner_id}/transactions`)}
          rowSelectLabel={(a) => `Open transactions for ${a.owner_name ?? a.owner_id}`}
          empty={<EmptyState icon={<Wallet />} title="No accounts found" description="Accounts show here once healers or clinics sign up." />}
        />
        {data && <Pagination page={page} pageSize={data.size} total={data.totalElements} onPageChange={setPage} label="Account pages" />}
      </Stack>

      {isSuperAdmin && <DeletedPatientsPanel />}

      {sheet === "plan" && <CustomPlanSheet onClose={() => setSheet(null)} />}
      {sheet === "erase" && <EraseHealerSheet onClose={() => setSheet(null)} />}
      {sheet === "cache" && <RefreshCacheSheet onClose={() => setSheet(null)} />}
    </Page>
  );
}
