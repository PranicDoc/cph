import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { createColumnHelper } from "@tanstack/react-table";
import { format, parseISO } from "date-fns";
import { FolderOpen } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DashboardPager } from "./DashboardPager";
import { useDashboardCases } from "../hooks/useDashboardCases";
import { useDebouncedSearch } from "../hooks/useDebouncedSearch";
import type { DashboardCase } from "../types/workqueue";
import { useDateLocale } from "../i18n/dates";

interface Props {
  healerId: string;
}

const columnHelper = createColumnHelper<DashboardCase>();

/** Active and draft cases with a name search and paging; a row opens the case to continue it. */
export function CaseListTable({ healerId }: Props) {
  const { t } = useTranslation("dashboard", { keyPrefix: "cases" });
  const locale = useDateLocale();
  const navigate = useNavigate();
  const { search, setSearch, q, page, setPage } = useDebouncedSearch();

  const columns = useMemo(
    () => [
      columnHelper.accessor((row) => `${row.patientFirstName} ${row.patientLastName}`, {
        id: "patient",
        header: t("col_patient"),
      }),
      columnHelper.accessor("status", {
        header: t("col_status"),
        cell: (info) => (
          <Badge variant={info.getValue() === "DRAFT" ? "secondary" : "default"}>
            {info.getValue() === "DRAFT" ? t("status_draft") : t("status_active")}
          </Badge>
        ),
      }),
      columnHelper.accessor("lastSessionDate", {
        header: t("col_last_session"),
        cell: (info) => {
          const v = info.getValue();
          return v ? format(parseISO(v), "dd MMM yyyy", { locale }) : "—";
        },
      }),
    ],
    [t, locale],
  );

  const { data, isLoading, isError, refetch } = useDashboardCases(healerId, q, page);

  return (
    <div className="rounded-2xl shadow-lg shadow-primary/20 bg-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <p className="text-sm font-semibold text-text">{t("title")}</p>
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("search_placeholder")}
          aria-label={t("search_label")}
          className="h-8 w-full sm:w-56"
        />
      </div>
      <DataTable<DashboardCase>
        columns={columns}
        data={data?.content ?? []}
        isLoading={isLoading}
        isError={isError}
        refetch={refetch}
        emptyIcon={FolderOpen}
        emptyMessage={q ? t("empty_search") : t("empty")}
        onRowClick={(row) => navigate(`/session/${row.original.caseId}`)}
      />
      {data && (
        <DashboardPager page={page} totalPages={data.totalPages} last={data.last} onPageChange={setPage} />
      )}
    </div>
  );
}
