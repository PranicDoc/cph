import { Download, FileX2 } from "lucide-react";
import { useSubmissionDetailPage } from "@/hooks/useSubmissionDetailPage";
import PdfPinCanvas from "@/pages/reviews/PdfPinCanvas";
import { SubmitForReviewButton } from "@/pages/reviews/SubmitForReviewButton";
import { reviewerLabel } from "@/pages/reviews/submissions";
import ThreadPanel from "@/pages/reviews/ThreadPanel";
import { formatWhen } from "@/pages/reviews/ui";
import { ActionBar, Banner, Button, EmptyState, LinkButton, Page, PageHeader, Skeleton, TextLink, ViewerLayout } from "@/ui-new/ds";
import { ReviewStatusPill } from "@/ui-new/screens/shared/CaseStatusPill";
import { RevisionSelect } from "./parts";

/**
 * The healer's own submission: the case sheet with the instructor's pins beside the comment threads.
 * The healer can reply and, when changes were asked for, edit the case and send it again. Pins,
 * resolving and decisions belong to the instructor.
 */
export default function SubmissionDetailScreen() {
  const {
    sub, thread, file, latest, displayed, setChosenRevision, activeThread, denied, revisions,
    comments, pins, selectThread, submission, status, canResubmit, followSubmit,
  } = useSubmissionDetailPage();

  if (denied) {
    return (
      <Page width="narrow">
        <EmptyState
          icon={<FileX2 />}
          title="This submission is not available."
          description="It may have been replaced by a newer one, or it is no longer shared with you."
          actions={<LinkButton to="/submissions">Back to submissions</LinkButton>}
        />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        eyebrow={<TextLink to="/submissions">My submissions</TextLink>}
        title={submission?.caseTitle ?? "Submission"}
        meta={status && <ReviewStatusPill status={status} label={status === "DISMISSED" ? "Dismissed, submit again" : undefined} />}
        description={
          submission &&
          `${submission.reviewerId != null ? "Instructor: " : ""}${reviewerLabel(submission.reviewerId, submission.reviewerName)}, last updated ${formatWhen(
            submission.updatedAt
          )}`
        }
        actions={
          <>
            <RevisionSelect revisions={revisions} latestRevisionNo={latest} value={displayed} onChange={setChosenRevision} />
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

      {status === "CHANGES_REQUESTED" && (
        <Banner tone="warning" title="Your instructor asked for changes.">
          Read the pinned comments, edit the case, then generate a new PDF and resubmit.
        </Banner>
      )}
      {(sub.isError || file.isError) && <Banner tone="danger">Could not load this submission.</Banner>}

      <ViewerLayout
        documentLabel={`Case sheet PDF, version ${displayed}`}
        document={
          file.data ? (
            <PdfPinCanvas key={file.data} fileUrl={file.data} pins={pins} activePinId={activeThread} onSelectPin={selectThread} />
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
          />
        }
      />

      {submission && canResubmit && (
        <ActionBar
          note={
            status === "CHANGES_REQUESTED"
              ? `If nothing changed since version ${latest}, resubmitting asks your instructor to look again without creating a new version.`
              : undefined
          }
        >
          <LinkButton to={`/session/${submission.caseId}`} size="sm">
            Edit case
          </LinkButton>
          <SubmitForReviewButton caseId={submission.caseId} status={submission.status} variant="default" onSubmitted={followSubmit} />
        </ActionBar>
      )}
    </Page>
  );
}
