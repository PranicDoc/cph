import { useMemo, useState } from "react";
import type { PatientListFilters, PatientSortOption } from "@/context/PatientContext";
import type { CaseStatus } from "../../shared/caseStatus";

/** What the backend sorts by when no sort is sent. */
const BACKEND_DEFAULT_SORT: PatientSortOption = "CASE_DATE_DESC";
/** Same key as the classic page, so a healer's saved default carries across views. */
export const SORT_STORAGE_KEY = "patients.defaultSort";

export const SORT_OPTIONS: { value: PatientSortOption; label: string }[] = [
  { value: "CASE_DATE_DESC", label: "Latest case first" },
  { value: "CASE_DATE_ASC", label: "Oldest case first" },
  { value: "NAME_ASC", label: "Name A to Z" },
  { value: "NAME_DESC", label: "Name Z to A" },
];

const isSortOption = (v: string | null): v is PatientSortOption => SORT_OPTIONS.some((o) => o.value === v);

function readStoredSort(): PatientSortOption {
  try {
    const stored = localStorage.getItem(SORT_STORAGE_KEY);
    return isSortOption(stored) ? stored : BACKEND_DEFAULT_SORT;
  } catch {
    return BACKEND_DEFAULT_SORT;
  }
}

export type StatusFilter = "ALL" | CaseStatus;

/**
 * Filter and sort state for the patient directory. Status, case dates and sort go to the backend;
 * the search box filters the loaded page on the client, like the classic view.
 */
export function usePatientFilters() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [defaultSort, setDefaultSort] = useState<PatientSortOption>(readStoredSort);
  const [sort, setSort] = useState<PatientSortOption>(defaultSort);

  const query = useMemo<PatientListFilters>(
    () => ({
      ...(status !== "ALL" && { status }),
      ...(startDate && { startDate }),
      ...(endDate && { endDate }),
      ...(sort !== BACKEND_DEFAULT_SORT && { sort }),
    }),
    [status, startDate, endDate, sort]
  );

  const activeCount = (status !== "ALL" ? 1 : 0) + (startDate ? 1 : 0) + (endDate ? 1 : 0) + (sort !== defaultSort ? 1 : 0);

  return {
    search,
    setSearch,
    status,
    setStatus,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    sort,
    setSort,
    defaultSort,
    isDefaultSort: sort === defaultSort,
    makeSortDefault: () => {
      try {
        localStorage.setItem(SORT_STORAGE_KEY, sort);
      } catch {
        // storage unavailable: the choice lasts for this visit only
      }
      setDefaultSort(sort);
    },
    reset: () => {
      setStatus("ALL");
      setStartDate("");
      setEndDate("");
      setSort(defaultSort);
    },
    activeCount,
    query,
  };
}

export type PatientFilters = ReturnType<typeof usePatientFilters>;
