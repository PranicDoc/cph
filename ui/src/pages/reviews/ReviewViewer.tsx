import { Download } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useFillViewportHeight } from "../../hooks/useFillViewportHeight";
import { useReviewViewerPage } from "../../hooks/useReviewViewerPage";
import { cn } from "../../lib/utils";
import PdfPinCanvas from "./PdfPinCanvas";
import { ReviewStatusBadge } from "./ReviewStatusBadge";
import RevisionPicker from "./RevisionPicker";
import SuperAdminBanner from "./SuperAdminBanner";
import ThreadPanel from "./ThreadPanel";
import { formatWhen, HEAD_BADGE, PAGE, SURFACE, WARN_BOX } from "./ui";

/** Shown in the viewer when the instructor loses the submission (reassigned) while it is open. */
const MOVED_MESSAGE = "This submission was moved to another instructor";
/** The refresh banner shown when a newer revision arrives while one is open. */
const NEW_VERSION_MESSAGE = "New version available — refresh";

/**
 * One submission for the assigned instructor: the PDF of one revision, a download button, and a
 * banner when a newer revision has arrived. The page never switches revision on its own; the
 * instructor opts in by clicking the banner, so a read in progress is not pulled away. Approve and
 * Request changes act on the revision on screen and are offered only when it is the latest; if a
 * newer one reached the server first, its refusal is shown and the submission refetched.
 */
export default function ReviewViewer() {
  const {
    submission, file, decisionError, thread, placing, setPlacing, draft, setDraft, activeThread,
    forbidden, revisions, latest, displayed, setChosenRevision, hasNewer, comments, canPin, status, canDecide,
    decide, pins, selectThread, actingAsSuperAdmin, healerName, submittedAt, showLatest, addPinAt, submitDraft,
  } = useReviewViewerPage();
  // On wide screens the page holds still and only the PDF (and the comment list) scroll.
  const [pageRef, pageStyle] = useFillViewportHeight();
  if (forbidden) {
    return (
      <div className={PAGE}>
        <p role="alert" className={WARN_BOX}>
          {MOVED_MESSAGE}
        </p>
        <Link to="/reviews" className="ongr text-sm underline">
          Back to reviews
        </Link>
      </div>
    );
  }

  return (
    <div ref={pageRef} style={pageStyle} className={PAGE}>
      <div className="page-head flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link to="/reviews" className="ongr text-sm underline">
            Back
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="break-words text-2xl font-semibold">{submission.data?.caseTitle ?? "Review"}</h1>
            {status && (
              <ReviewStatusBadge className={HEAD_BADGE} status={status} label={status === "DISMISSED" ? "Dismissed" : undefined} />
            )}
          </div>
          {submittedAt && (
            <p className="muted mt-1 text-sm text-muted-foreground">
              {healerName ? `${healerName}, submitted ` : "Submitted "}
              {formatWhen(submittedAt)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RevisionPicker revisions={revisions} latestRevisionNo={latest} value={displayed} onChange={setChosenRevision} />
          <Button
            type="button"
            size="sm"
            variant={placing ? "default" : "outline"}
            aria-pressed={placing}
            disabled={!file.data || !canPin}
            onClick={() => setPlacing((v) => !v)}
          >
            {placing ? "Click the PDF to place a pin" : "Add pin"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!file.data}
            onClick={() => file.data && window.open(file.data, "_blank", "noopener")}
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </Button>
        </div>
      </div>

      {actingAsSuperAdmin && <SuperAdminBanner />}

      {decisionError && (
        <p role="alert" className={WARN_BOX}>
          {decisionError}
        </p>
      )}

      {hasNewer && (
        <button
          type="button"
          className="w-full rounded-xl border border-primary bg-primary/10 p-3 text-sm font-medium"
          onClick={showLatest}
        >
          {NEW_VERSION_MESSAGE}
        </button>
      )}

      {(submission.isError || file.isError) && (
        <p role="alert" className="ongr text-sm text-destructive">
          Could not load this submission.
        </p>
      )}
      <div className="grid gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[minmax(0,1fr)]">
        <section aria-label={`Case sheet PDF, revision ${displayed}`} className={cn(SURFACE, "min-w-0 self-start p-2 lg:min-h-0 lg:self-stretch lg:overflow-y-auto lg:[scrollbar-gutter:stable]")}>
          {file.data && (
            <PdfPinCanvas
              key={file.data}
              fileUrl={file.data}
              pins={pins}
              activePinId={activeThread}
              onSelectPin={selectThread}
              onAddPin={addPinAt}
            />
          )}
        </section>
        <div className="lg:min-h-0 lg:overflow-y-auto">
          <ThreadPanel
            comments={comments}
            latestRevisionNo={latest}
            activeThreadId={activeThread}
            onSelectThread={selectThread}
            onReply={(parentId, body) => thread.add({ parentId, body })}
            onResolve={thread.resolve}
            onAddGeneral={displayed > 0 ? (body) => thread.add({ revisionNo: displayed, body }) : undefined}
            draftPin={draft}
            onSubmitDraft={submitDraft}
            onCancelDraft={() => setDraft(null)}
          />
        </div>
      </div>

      <div className={cn(SURFACE, "flex flex-wrap items-center justify-end gap-3 p-3")}>
        <p className="muted min-w-[16rem] flex-1 text-sm text-muted-foreground">
          Approving locks this revision. Any later edit to the case sets the approval aside and asks the healer to submit
          again.
        </p>
        <Button
          type="button"
          variant="outline"
          className="text-[color:var(--warn,var(--color-amber-900))]"
          disabled={!canDecide}
          onClick={() => decide("request-changes")}
        >
          Request changes
        </Button>
        <Button type="button" disabled={!canDecide} onClick={() => decide("approve")}>
          Approve
        </Button>
      </div>
    </div>
  );
}
