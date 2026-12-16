import { useRef } from "react";
import { toast } from "sonner";
import api from "@/lib/axios";
import { saveAndViewFile } from "@/lib/saveAndViewFile";
import type { PdfReport } from "./usePdfReports";

const SAFETY_MS = 60_000;

/**
 * Downloads a report through a short-lived signed link, reusing a link until a minute before it
 * expires. The new tab opens inside the tap, because phones block tabs opened after a wait.
 */
export function useReportDownload() {
  const cache = useRef<Record<string, { url: string; expiresAt: number }>>({});

  return async (report: PdfReport) => {
    const tab = window.open("", "_blank");
    try {
      const cached = cache.current[report.fileUrl];
      let url: string;
      if (cached && cached.expiresAt - SAFETY_MS > Date.now()) {
        url = cached.url;
      } else {
        const res = await api.get("/api/v1/cases/download", { params: { fileUrl: report.fileUrl } });
        const fresh = res.data.data as { url: string; expiresAt: string };
        url = fresh.url;
        cache.current[report.fileUrl] = { url: fresh.url, expiresAt: new Date(fresh.expiresAt).getTime() };
      }
      await saveAndViewFile(tab, report.fileUrl, url, `${report.patientName.replace(/\s+/g, "_")}_Case.pdf`);
    } catch {
      try {
        if (tab && tab.location.href === "about:blank") tab.close();
      } catch {
        // the tab already shows the file from another origin: leave it open
      }
      toast.error("Could not download the PDF. Please try again.");
    }
  };
}
