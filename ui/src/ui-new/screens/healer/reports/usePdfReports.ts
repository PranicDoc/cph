import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePatient, type ComputedPatient } from "@/context/PatientContext";
import { useCaseReviewStatuses } from "@/hooks/useCaseReviewStatuses";
import { useEventStream } from "@/hooks/useEventStream";
import api from "@/lib/axios";
import type { CaseReviewStatusResponse } from "@/types/review";

type PdfJob = { healingCaseId: string; fileUrl: string; completedAt: string; review?: CaseReviewStatusResponse | null };

export type PdfReport = {
  healingCaseId: string;
  fileUrl: string;
  completedAt: string;
  patientName: string;
  patient?: ComputedPatient;
};

const PAGE_SIZE = "10";
const SEARCH_DELAY_MS = 500;

/**
 * The healer's generated case PDFs, a page at a time, newest first.
 *
 * Latest request wins, separately for resets (first page) and appends (next page): an older, slower
 * response never overwrites a newer one; a reset always supersedes appends, and no append starts or
 * lands while a reset is in flight. A finished PDF reloads the list from the top with the current
 * search. Once every page is loaded, searching filters on the device instead of asking again.
 */
export function usePdfReports() {
  const { patients } = usePatient();
  const [jobs, setJobs] = useState<PdfJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [search, setSearchState] = useState("");
  const [localFilter, setLocalFilter] = useState("");

  const resetSeq = useRef(0);
  const appendSeq = useRef(0);
  const resetInFlight = useRef(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchPage = useCallback(async (from: string | null, query: string, isReset: boolean) => {
    if (!isReset && resetInFlight.current) return;
    if (isReset) {
      resetSeq.current += 1;
      appendSeq.current += 1;
      resetInFlight.current = true;
      setLoading(true);
      setLoadingMore(false);
      setFailed(false);
    } else {
      appendSeq.current += 1;
      setLoadingMore(true);
    }
    const resetId = resetSeq.current;
    const appendId = appendSeq.current;
    const isCurrent = () => resetId === resetSeq.current && (isReset || appendId === appendSeq.current);

    try {
      const params = new URLSearchParams({ limit: PAGE_SIZE });
      if (from) params.append("scrollPosition", from);
      if (query) params.append("search", query);
      const response = await api.get(`/api/v1/cases/pdfs?${params.toString()}`);
      if (!isCurrent()) return;
      const result = response.data.data;
      const items: PdfJob[] = result.content || [];
      setJobs((prev) => (isReset ? items : [...prev, ...items]));
      const next = result.positionAt || result.pageable?.scrollPosition || null;
      setCursor(next);
      setHasMore(items.length > 0 && next !== null);
    } catch {
      if (!isCurrent()) return;
      if (isReset) setFailed(true);
    } finally {
      if (isCurrent()) {
        if (isReset) {
          resetInFlight.current = false;
          setLoading(false);
        } else {
          setLoadingMore(false);
        }
      }
    }
  }, []);

  useEffect(() => {
    fetchPage(null, "", true);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [fetchPage]);

  useEventStream(undefined, () => {
    fetchPage(null, search, true);
  });

  const setSearch = (value: string) => {
    setSearchState(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!hasMore && !cursor) {
      setLocalFilter(value);
    } else {
      setLocalFilter("");
      searchTimer.current = setTimeout(() => fetchPage(null, value, true), SEARCH_DELAY_MS);
    }
  };

  const reports = useMemo<PdfReport[]>(() => {
    const all = jobs.map((job) => {
      const patient = patients.find((p) => p.healingCaseId === job.healingCaseId);
      return {
        healingCaseId: job.healingCaseId,
        fileUrl: job.fileUrl,
        completedAt: job.completedAt,
        patientName: patient?.fullName || "Unknown patient",
        patient,
      };
    });
    const q = localFilter.trim().toLowerCase();
    return q ? all.filter((r) => r.patientName.toLowerCase().includes(q)) : all;
  }, [jobs, patients, localFilter]);

  // The list already carries each case's review state, so the review buttons arrive with the rows.
  const caseIds = useMemo(() => jobs.map((j) => j.healingCaseId), [jobs]);
  const seed = useMemo(() => {
    const out: Record<string, CaseReviewStatusResponse> = {};
    for (const job of jobs) if (job.review) out[job.healingCaseId] = job.review;
    return out;
  }, [jobs]);
  const { data: reviews } = useCaseReviewStatuses(caseIds, { scope: "pdf-list", seed });

  return {
    reports,
    reviews,
    loading,
    loadingMore,
    failed,
    hasMore,
    search,
    setSearch,
    loadMore: () => fetchPage(cursor, search, false),
    retry: () => fetchPage(null, search, true),
  };
}
