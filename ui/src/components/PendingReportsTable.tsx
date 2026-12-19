import { createColumnHelper } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";
import { format, parseISO } from "date-fns";
import { CheckCircle } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DashboardPager } from "./DashboardPager";
import { useDebouncedSearch } from "../hooks/useDebouncedSearch";
import { usePendingReports } from "../hooks/usePendingReports";
import type { PendingReport } from "../types/workqueue";
import { useDateLocale } from "../i18n/dates";

interface Props {
  healerId: string;
}

export function PendingReportsTable({ healerId }: Props) {
  const { t } = useTranslation("dashboard");
  const locale = useDateLocale();
  const { search, setSearch, q, page, setPage } = useDebouncedSearch();
  const { data, isLoading, isError, refetch } = usePendingReports(healerId, q, page);

  const columnHelper = createColumnHelper<PendingReport>();

  const columns = [
    columnHelper.accessor(
      (row) => `${row.patientFirstName} ${row.patientLastName}`,
      { id: "patient", header: t("cases.col_patient") }
    ),
    columnHelper.accessor("closureDate", {
      header: t("reports.col_closed_on"),
      cell: (info) => {
        const v = info.getValue();
        return v ? format(parseISO(v), "dd MMM yyyy", { locale }) : "—";
      },
    }),
    columnHelper.display({
      id: "reportStatus",
      header: t("reports.col_report_status"),
      cell: () => <Badge variant="destructive">{t("reports.pdf_missing")}</Badge>,
    }),
  ];

  return (
    <div className="rounded-2xl shadow-lg shadow-primary/20 bg-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <p className="text-sm font-semibold text-text">{t("reports.title")}</p>
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("cases.search_placeholder")}
          aria-label={t("reports.search_label")}
          className="h-8 w-full sm:w-56"
        />
      </div>
      <DataTable<PendingReport>
        columns={columns}
        data={data?.content ?? []}
        isLoading={isLoading}
        isError={isError}
        refetch={refetch}
        emptyIcon={CheckCircle}
        emptyMessage={q ? t("reports.empty_search") : t("reports.empty")}
      />
      {data && (
        <DashboardPager page={page} totalPages={data.totalPages} last={data.last} onPageChange={setPage} />
      )}
    </div>
  );
}
