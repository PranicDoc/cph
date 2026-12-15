import { useCallback, useMemo, useRef, type ReactNode } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { EventStreamContext, type EventStreamValue } from "../hooks/eventStreamContext";
import { useCaseReviewEnabled } from "../hooks/useCaseReviewEnabled";
import { useMyPermissions } from "../hooks/useMyPermissions";
import {
  useEventStreamConnection,
  type PdfFailedStreamEvent,
  type PdfReadyStreamEvent,
  type ReviewStreamEvent,
} from "../hooks/useEventStream";
import { hasPermission } from "../lib/adminAccess";

/**
 * Opens the one live event stream for the signed-in healer and shares it: the nav dots, the review
 * pages and the PDF list read it through {@link useEventStream}, so the browser holds a single
 * EventSource. A `pdf-ready` event also raises one "PDF ready" toast per job, with a shortcut to the
 * PDFs page; a `pdf-failed` event raises one error toast per job and refreshes the PDF list the same way.
 * With `enabled` false nothing is opened.
 */
export function EventStreamProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const navigate = useNavigate();
  const listeners = useRef(new Set<(e: ReviewStreamEvent) => void>());
  const pdfListeners = useRef(new Set<(e: PdfReadyStreamEvent) => void>());
  const toastedJobs = useRef(new Set<string>());
  const failedJobs = useRef(new Set<string>());

  const onPdfReady = useCallback(
    (event: PdfReadyStreamEvent) => {
      pdfListeners.current.forEach((l) => l(event));
      if (toastedJobs.current.has(event.jobId)) return;
      toastedJobs.current.add(event.jobId);
      toast.success("PDF ready", {
        id: `pdf-ready-${event.jobId}`,
        action: { label: "View PDFs", onClick: () => navigate("/pdf-list") },
      });
    },
    [navigate]
  );

  const onPdfFailed = useCallback(
    (event: PdfFailedStreamEvent) => {
      // The PDF list reloads on either outcome, so the failed job shows as failed without a refresh.
      pdfListeners.current.forEach((l) => l(event));
      if (failedJobs.current.has(event.jobId)) return;
      failedJobs.current.add(event.jobId);
      toast.error("PDF could not be generated", {
        id: `pdf-failed-${event.jobId}`,
        description: "Please try generating it again.",
        action: { label: "View PDFs", onClick: () => navigate("/pdf-list") },
      });
    },
    [navigate]
  );

  const { unreadCount, resetUnread } = useEventStreamConnection(
    (event) => listeners.current.forEach((l) => l(event)),
    enabled,
    onPdfReady,
    onPdfFailed
  );
  const subscribe = useCallback((listener: (e: ReviewStreamEvent) => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);
  const subscribePdfReady = useCallback((listener: (e: PdfReadyStreamEvent) => void) => {
    pdfListeners.current.add(listener);
    return () => {
      pdfListeners.current.delete(listener);
    };
  }, []);
  const value = useMemo<EventStreamValue>(
    () => ({ unreadCount, resetUnread, subscribe, subscribePdfReady }),
    [unreadCount, resetUnread, subscribe, subscribePdfReady]
  );
  return <EventStreamContext.Provider value={value}>{children}</EventStreamContext.Provider>;
}

/**
 * Route element for the healer app. The stream is open for every user who can generate PDFs (PDF:CREATE,
 * which can exist without any CASE grant), so "PDF ready" and "PDF failed" reach them whether case review
 * is on or off. Users who only submit or review cases get it while case review is on.
 */
export function EventStreamRoute() {
  const { data: permissions } = useMyPermissions();
  const caseReviewEnabled = useCaseReviewEnabled();
  const enabled =
    hasPermission(permissions, "PDF", "CREATE") ||
    (caseReviewEnabled &&
      (hasPermission(permissions, "CASE", "UPDATE") || hasPermission(permissions, "CASE", "REVIEW")));
  return (
    <EventStreamProvider enabled={enabled}>
      <Outlet />
    </EventStreamProvider>
  );
}
