import { Download, MapPin, UserRoundX } from "lucide-react";
import { useReviewViewerPage } from "@/hooks/useReviewViewerPage";
import PdfPinCanvas from "@/pages/reviews/PdfPinCanvas";
import SuperAdminBanner from "@/pages/reviews/SuperAdminBanner";
import ThreadPanel from "@/pages/reviews/ThreadPanel";
import { formatWhen } from "@/pages/reviews/ui";
import { ActionBar, Banner, Button, EmptyState, LinkButton, Page, PageHeader, Skeleton, TextLink, ViewerLayout } from "@/ui-new/ds";
import { ReviewStatusPill } from "@/ui-new/screens/shared/CaseStatusPill";
import { RevisionSelect } from "./parts";

/**
 * One submission for the assigned instructor: the case sheet beside its comment threads, with pins
 * placed on the latest version, and Approve or Request changes at the end. The screen never moves
 * to a newer version on its own; a banner offers it, so a read in progress is not pulled away.
 */
export default function ReviewViewerScreen() {
  const {
    submission, file, decisionError, thread, placing, setPlacing, draft, setDraft, activeThread,
    forbidden, revisions, latest, displayed, setChosenRevision, hasNewer, comments, canPin, status, canDecide,
    decide, pins, selectThread, actingAsSuperAdmin, healerName, submittedAt, showLatest, addPinAt, submitDraft,
  } = useReviewViewerPage();

  if (forbidden) {
    return (
      <Page width="narrow">
        <EmptyState
          icon={<UserRoundX />}
          title="This submission was moved to another instructor"
          description="It is no longer in your queue, so you can't open or decide it."
          actions={<LinkButton to="/reviews">Back to reviews</LinkButton>}
        />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        eyebrow={<TextLink to="/reviews">Review queue</TextLink>}
        title={submission.data?.caseTitle ?? "Review"}
        meta={status && <ReviewStatusPill status={status} />}
        description={submittedAt && `${healerName ? `${healerName}, submitted ` : "Submitted "}${formatWhen(submittedAt)}`}
        actions={
          <>
            <RevisionSelect revisions={revisions} latestRevisionNo={latest} value={displayed} onChange={setChosenRevision} />
            <Button
              size="sm"
              intent={placing ? "primary" : "secondary"}
              icon={<MapPin />}
              aria-pressed={placing}
              disabled={!file.data || !canPin}
              onClick={() => setPlacing((v) => !v)}
            >
              {placing ? "Click the PDF to place a pin" : "Add pin"}
            </Button>
            <Button
              size="sm"
              icon={<Download />}
              disabled={!file.data}
              onClick={() => file.data && window.open(file.data, "_blank", "noopener")}
            >
              Download
            </Button>
          </>
        }
      />

      {actingAsSuperAdmin && <SuperAdminBanner />}
      {decisionError && <Banner tone="warning">{decisionError}</Banner>}
      {hasNewer && (
        <Banner
          tone="brand"
          title="A new version is available."
          actions={
            <Button size="sm" intent="primary" onClick={showLatest}>
              Show version {latest}
            </Button>
          }
        >
          The healer sent version {latest} while you were reading version {displayed}.
        </Banner>
      )}
      {(submission.isError || file.isError) && <Banner tone="danger">Could not load this submission.</Banner>}

      <ViewerLayout
        documentLabel={`Case sheet PDF, version ${displayed}`}
        document={
          file.data ? (
            <PdfPinCanvas
              key={file.data}
              fileUrl={file.data}
              pins={pins}
              activePinId={activeThread}
              onSelectPin={selectThread}
              onAddPin={addPinAt}
            />
          ) : (
            <Skeleton className="aspect-[1/1.414] w-full rounded-xl" />
          )
        }
        sideLabel="Comments"
        side={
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
        }
      />

      <ActionBar note="Approving locks this version. Any later edit to the case sets the approval aside and asks the healer to submit again.">
        <Button intent="secondary" className="text-[var(--color-warning)]" disabled={!canDecide} onClick={() => decide("request-changes")}>
          Request changes
        </Button>
        <Button intent="primary" disabled={!canDecide} onClick={() => decide("approve")}>
          Approve
        </Button>
      </ActionBar>
    </Page>
  );
}
