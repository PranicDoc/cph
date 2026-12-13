import { createColumnHelper } from "@tanstack/react-table";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { ComputedPatient, usePatient } from "../context/PatientContext";
import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Search, Download } from "lucide-react";
import { toast } from "sonner";
import api from "../lib/axios";
import { useUiVersion } from "../ui-version";
import { saveAndViewFile } from "../lib/saveAndViewFile";
import { useEventStream } from "../hooks/useEventStream";
import { useCaseReviewStatuses } from "../hooks/useCaseReviewStatuses";
import { ReviewStatusBadge } from "./reviews/ReviewStatusBadge";
import { SubmitForReviewButton } from "./reviews/SubmitForReviewButton";
import type { CaseReviewStatusResponse } from "../types/review";

type PDFJob = ComputedPatient & {
  healingCaseId: string;
  fileUrl: string;
  completedAt: string;
};

export function PdfList() {
  const { isNewView } = useUiVersion();
  const [pdfJobs, setPdfJobs] = useState<
    { healingCaseId: string; fileUrl: string; completedAt: string; review?: CaseReviewStatusResponse | null }[]
  >([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const { patients } = usePatient();
  const [isFetchingMore, setIsFetchingMore] = useState<boolean>(false);

  const [scrollPosition, setScrollPosition] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [localFilter, setLocalFilter] = useState<string>("");
  const urlCache = useRef<Record<string, { url: string; expiresAt: number }>>(
    {}
  );

  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const data = useMemo<PDFJob[]>(() => {
    return pdfJobs.map((job) => {
      console.log(patients);
      const patientData = patients.find(
        (p) => p.healingCaseId === job.healingCaseId
      );
      return {
        ...(patientData as ComputedPatient),
        healingCaseId: job.healingCaseId,
        fileUrl: job.fileUrl,
        completedAt: job.completedAt,
        fullName: patientData?.fullName || "Unknown Patient",
      };
    });
  }, [pdfJobs, patients]);

  // Latest request wins, separately for resets (first page) and appends (load more): a slower, older
  // response must not overwrite a newer one; a reset always supersedes appends, and no append may
  // start (or land) while a reset is in flight, so a load-more never lands on a pre-reset list.
  const resetSeq = useRef(0);
  const appendSeq = useRef(0);
  const resetInFlight = useRef(false);

  const fetchPdfRecords = async (
    cursor: string | null = null,
    searchQuery: string = "",
    isReset: boolean = false
  ) => {
    if (!isReset && resetInFlight.current) return;
    if (isReset) {
      resetSeq.current += 1;
      appendSeq.current += 1;
      resetInFlight.current = true;
      setIsLoading(true);
      setIsFetchingMore(false);
    } else {
      appendSeq.current += 1;
      setIsFetchingMore(true);
    }
    const resetId = resetSeq.current;
    const appendId = appendSeq.current;
    const isCurrent = () =>
      resetId === resetSeq.current && (isReset || appendId === appendSeq.current);

    try {
      const params = new URLSearchParams({ limit: "10" });
      if (cursor) params.append("scrollPosition", cursor);
      if (searchQuery) params.append("search", searchQuery);

      const response = await api.get(
        `/api/v1/cases/pdfs?${params.toString()}`
      );
      if (!isCurrent()) return;
      const result = response.data.data;
      const newItems = result.content || [];
      setPdfJobs((prev) => (isReset ? newItems : [...prev, ...newItems]));
      const nextCursor =
        result.positionAt || result.pageable?.scrollPosition || null;
      setScrollPosition(nextCursor);
      setHasMore(newItems.length > 0 && nextCursor !== null);
    } catch (error) {
      if (!isCurrent()) return;
      console.error("Failed to fetch PDF records:", error);
    } finally {
      if (isCurrent()) {
        if (isReset) {
          resetInFlight.current = false;
          setIsLoading(false);
        } else {
          setIsFetchingMore(false);
        }
      }
    }
  };

  useEffect(() => {
    fetchPdfRecords(null, "", true);
  }, []);

  // A finished PDF shows up without a refresh; the list reloads from the top with the current search.
  useEventStream(undefined, () => {
    fetchPdfRecords(null, searchTerm, true);
  });

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchTerm(value);

    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);

    if (!hasMore && !scrollPosition) {
      setLocalFilter(value);
    } else {
      setLocalFilter("");
      searchTimeoutRef.current = setTimeout(() => {
        fetchPdfRecords(null, value, true);
      }, 500);
    }
  };

  const observer = useRef<IntersectionObserver | null>(null);
  const sentinelRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (isLoading || isFetchingMore) return;
      if (observer.current) observer.current.disconnect();

      observer.current = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting && hasMore) {
          fetchPdfRecords(scrollPosition, searchTerm, false);
        }
      });

      if (node) observer.current.observe(node);
    },
    [isLoading, isFetchingMore, hasMore, scrollPosition, searchTerm]
  );

  const handleDownloadPdf = async (record: PDFJob) => {
    // Opened now, inside the tap: a tab opened after the awaits below would be blocked on phones.
    const tab = window.open("", "_blank");
    try {
      let presignedUrl = "";
      const now = Date.now();
      const SAFETY_BUFFER_MS = 60 * 1000; // 1 minute buffer

      // 1. Check if we already have a valid link in React memory
      const cachedData = urlCache.current[record.fileUrl];

      if (cachedData && cachedData.expiresAt - SAFETY_BUFFER_MS > now) {
        // 🟢 CACHE HIT: The link is still valid. Skip the API call.
        presignedUrl = cachedData.url;
      } else {
        // 🔴 CACHE MISS: It's missing or expired. Hit the backend.
        const response = await api.get("/api/v1/cases/download", {
          params: {
            fileUrl: record.fileUrl,
            // Optional: Send the old data to the backend if your Java logic requires it
            // existingUrl: cachedData?.url,
            // existingExpiryTime: cachedData?.expiresAt
          },
        });

        // Assuming your backend now returns the object we discussed earlier:
        // { url: "https...", expiresAt: "2026-05-24T13:16:49Z" }
        const { url, expiresAt } = response.data.data;
        presignedUrl = url;

        // 2. Save the fresh link and time to our React cache for next time
        urlCache.current[record.fileUrl] = {
          url: url,
          // Convert the backend's ISO time string into a JavaScript timestamp
          expiresAt: new Date(expiresAt).getTime(),
        };
      }

      // 3. Save it to the device and show it
      const fileName = `${record.fullName.replace(/\s+/g, "_")}_Case.pdf`;
      await saveAndViewFile(tab, record.fileUrl, presignedUrl, fileName);
    } catch (error) {
      try {
        if (tab && tab.location.href === "about:blank") tab.close(); // never got a page
      } catch {
        // it already shows the file (another origin): leave it open
      }
      toast.error("Could not download the PDF. Please try again.");
      console.error("Failed to generate or download PDF:", error);
    }
  };

  // Empty (and nothing is asked for) while case review is off.
  const caseIds = useMemo(() => pdfJobs.map((job) => job.healingCaseId), [pdfJobs]);
  // The list response already carries each case's review state, so the buttons come with the rows.
  const seed = useMemo(() => {
    const out: Record<string, CaseReviewStatusResponse> = {};
    for (const job of pdfJobs) if (job.review) out[job.healingCaseId] = job.review;
    return out;
  }, [pdfJobs]);
  const { data: reviewStatuses } = useCaseReviewStatuses(caseIds, { scope: "pdf-list", seed });

  // --- Table Configuration ---

  const columnHelper = createColumnHelper<PDFJob>();

  const columns = [
    columnHelper.accessor("fullName", {
      header: () => <div className="text-left">Patient Name</div>,
      cell: (info) => (
        <span className="font-medium text-left block">{info.getValue()}</span>
      ),
    }),
    columnHelper.accessor("completedAt", {
      header: () => <div className="text-left">Created</div>,
      cell: (info) => {
        const value = info.getValue();
        return (
          <span className="text-left block">
            {value ? new Date(value).toLocaleDateString() : "—"}
          </span>
        );
      },
    }),
    columnHelper.display({
      id: "actions",
      header: () => <div className="text-right">{reviewStatuses ? "Actions" : "Download PDF"}</div>,
      cell: (info) => {
        const record = info.row.original;
        const review = reviewStatuses?.[record.healingCaseId];
        return (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {review && <ReviewStatusBadge status={review.status} />}
            {review?.eligible && <SubmitForReviewButton caseId={record.healingCaseId} status={review.status} />}
            <Button onClick={() => handleDownloadPdf(record)}>
              <Download className="w-4 h-4" />
              Download
            </Button>
          </div>
        );
      },
    }),
  ];

  const filteredData = useMemo(
    () =>
      localFilter
        ? data.filter((d) =>
            d.fullName.toLowerCase().includes(localFilter.toLowerCase())
          )
        : data,
    [data, localFilter]
  );

  const card = (
    <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
      {/* Search Header */}
      <div className="p-4 border-b border-border flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-light" />
          <Input
            type="text"
            value={searchTerm}
            onChange={handleSearchChange}
            placeholder="Search patients..."
            className="pl-9 pr-4 py-2 border"
          />
        </div>
      </div>

      {/* Table Content */}
      <div className="overflow-x-auto">
        <DataTable<PDFJob>
          columns={columns}
          data={filteredData}
          isLoading={isLoading}
          loadingRowCount={5}
          enableSorting={false}
          emptyMessage={
            searchTerm
              ? "No matching patients found."
              : "No PDFs generated yet."
          }
          className="rounded-none border-0"
          headerRowClassName={isNewView ? undefined : "bg-primary hover:bg-primary"}
          headCellClassName={isNewView ? "px-6 py-4 font-semibold text-sm normal-case tracking-normal" : "px-6 py-4 font-semibold text-white text-sm normal-case tracking-normal"}
          cellClassName="px-6 py-4"
          rowClassName="hover:bg-primary/5"
        />

        {/* Infinite-scroll sentinel: observed instead of the last table row */}
        {!isLoading && filteredData.length > 0 && <div ref={sentinelRef} />}

        {/* Infinite Scroll Loading Indicator */}
        {isFetchingMore && (
          <div className="flex justify-center items-center p-4 text-primary">
            <Spinner className="mr-2" />
            <span className="text-sm font-medium">Loading more...</span>
          </div>
        )}
      </div>
    </div>
  );

  if (!isNewView) return card;
  return (
    <div className="hlx">
      <div className="page-head">
        <div>
          <h1>PDF reports</h1>
          <p className="muted" style={{ marginTop: 6 }}>Download the reports generated for your cases.</p>
        </div>
      </div>
      {card}
    </div>
  );
}
