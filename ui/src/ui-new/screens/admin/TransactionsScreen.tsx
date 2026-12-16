import { ReceiptText } from "lucide-react";
import { useState } from "react";
import { useParams } from "react-router-dom";
import { useAdminTransactions, type AdminTransaction } from "@/hooks/admin/useAdminTransactions";
import { shortDate } from "@/ui-new/lib/format";
import { EmptyState, Page, PageHeader, Pagination, ResponsiveTable, SegmentedControl, Stack, StatusPill, Text, TextLink, Toolbar, type TableColumn } from "@/ui-new/ds";

type Filter = "all" | "credits" | "debits";
const TONE: Record<string, "success" | "warning" | "neutral" | "info"> = {
  PURCHASE: "success",
  GRANT: "warning",
  REFUND: "success",
  TOPUP_AUTO: "info",
  ADJUSTMENT: "info",
  DEDUCT: "neutral",
  MONTHLY_RESET: "neutral",
};
const typeLabel = (t: string) => t.charAt(0) + t.slice(1).toLowerCase().replace(/_/g, " ");

const columns: TableColumn<AdminTransaction>[] = [
  { id: "date", header: "Date", phone: "subtitle", cell: (t) => <Text as="span" size="sm" numeric>{shortDate(t.created_at)}</Text> },
  {
    id: "type",
    header: "Type",
    phone: "title",
    cell: (t) => (
      <StatusPill tone={TONE[t.type] ?? "neutral"} dot={false}>
        {typeLabel(t.type)}
      </StatusPill>
    ),
  },
  { id: "notes", header: "Description", width: "36%", cell: (t) => <Text as="span" size="sm">{t.notes ?? "—"}</Text> },
  {
    id: "amount",
    header: "Credits",
    align: "end",
    phone: "trailing",
    cell: (t) => (
      <Text as="span" weight="semibold" numeric tone={t.amount >= 0 ? "success" : "default"}>
        {t.amount >= 0 ? "+" : ""}
        {t.amount}
      </Text>
    ),
  },
  { id: "balance", header: "Balance after", align: "end", cell: (t) => <Text as="span" numeric>{t.balance_after}</Text> },
];

/** One account's credit history. The All, Credits and Debits filter applies to the page on screen. */
export default function TransactionsScreen() {
  const { ownerType = "", ownerId = "" } = useParams<{ ownerType: string; ownerId: string }>();
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const { data, isLoading, isError, refetch } = useAdminTransactions(ownerType, ownerId, page);
  const rows = (data?.content ?? []).filter((t) => (filter === "credits" ? t.amount >= 0 : filter === "debits" ? t.amount < 0 : true));

  return (
    <Page>
      <PageHeader
        eyebrow={<TextLink to="/admin/accounts">Credit accounts</TextLink>}
        title="Transactions"
        description={
          <Text as="span" size="sm" tone="muted" className="break-all">
            {ownerType.charAt(0) + ownerType.slice(1).toLowerCase()} · {ownerId}
          </Text>
        }
      />
      <Stack gap="sm">
        <Toolbar label="Filter transactions">
          <SegmentedControl
            label="Show"
            value={filter}
            onChange={setFilter}
            segments={[
              { value: "all", label: "All" },
              { value: "credits", label: "Credits" },
              { value: "debits", label: "Debits" },
            ]}
          />
        </Toolbar>
        <ResponsiveTable
          label="Transactions"
          columns={columns}
          rows={rows}
          rowKey={(t) => t.id}
          loading={isLoading}
          error={isError ? "Failed to load transactions." : undefined}
          onRetry={() => void refetch()}
          empty={<EmptyState icon={<ReceiptText />} title="No transactions found" description={filter === "all" ? "Credits and debits for this account show here." : "None of this kind on this page."} />}
        />
        {data && <Pagination page={page} pageSize={data.size} total={data.totalElements} onPageChange={setPage} label="Transaction pages" />}
      </Stack>
    </Page>
  );
}
