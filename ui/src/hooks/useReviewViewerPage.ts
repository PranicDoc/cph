import { useState } from "react";
import { isAxiosError } from "axios";
import { useParams } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { useEventStream } from "@/hooks/useEventStream";
import { useReviewComments } from "@/hooks/useReviewComments";
import { useReviewDecision } from "@/hooks/useReviewDecision";
import { useReviewFileUrl } from "@/hooks/useReviewFileUrl";
import { useReviewerSubmission } from "@/hooks/useReviewSubmission";
import { extractDetail } from "@/lib/utils";
import { pinsForRevision, scrollToThread } from "@/pages/reviews/threads";

/**
 * One submission for the assigned instructor, shared by the review screens: the revision on screen
 * (never switched on its own: the instructor opts in to a newer one), pins and threads, and the
 * approve or request-changes decision on the latest revision.
 */
export function useReviewViewerPage() {
  const { submissionId = "" } = useParams<{ submissionId: string }>();
  // Live events refetch the submission below; the banner is derived from that refetch.
  useEventStream();

  const [chosenRevision, setChosenRevision] = useState<number | null>(null);
  // The newest revision that existed when the page opened; shown until the reviewer picks another.
  const [openedAt, setOpenedAt] = useState<number | null>(null);

  const submission = useReviewerSubmission(submissionId);
  const { user } = useAuth();

  const latest = submission.data?.latestRevisionNo ?? 0;
  if (openedAt === null && latest > 0) setOpenedAt(latest);
  const displayed = chosenRevision ?? openedAt ?? 0;

  const file = useReviewFileUrl("reviewer", submissionId, displayed);

  const decision = useReviewDecision(submissionId);
  // A stale decision (409) stays on screen as a banner; every other failure is toasted by the hook.
  const decisionError =
    isAxiosError(decision.error) && decision.error.response?.status === 409
      ? extractDetail(decision.error) || "Could not save your decision. Try again."
      : null;

  const thread = useReviewComments("reviewer", submissionId);
  const [placing, setPlacing] = useState(false);
  const [draft, setDraft] = useState<{ page: number; x: number; y: number } | null>(null);
  const [activeThread, setActiveThread] = useState<string | null>(null);

  const forbidden = [submission.error, file.error, thread.comments.error].some((e) => isAxiosError(e) && e.response?.status === 403);
  const revisions = submission.data?.revisions ?? [];
  const hasNewer = displayed > 0 && latest > displayed;
  const comments = thread.comments.data ?? [];
  // New pins go on the latest version only; older versions keep the pins they already have.
  const canPin = displayed > 0 && displayed === latest;
  const status = submission.data?.status;
  const canDecide = canPin && (status === "PENDING_REVIEW" || status === "CHANGES_REQUESTED") && !decision.isPending;
  const decide = (kind: "approve" | "request-changes") => decision.mutate({ kind, revisionNo: displayed });
  const pins = [
    ...pinsForRevision(comments, displayed),
    ...(draft ? [{ id: "draft", page: draft.page, x: draft.x, y: draft.y, label: "+", draft: true }] : []),
  ];
  const selectThread = (id: string) => {
    setActiveThread(id);
    scrollToThread(id);
  };
  // A super admin may be here without being the assigned reviewer, including when there is none.
  const actingAsSuperAdmin =
    user?.role === "SUPADM" && !!submission.data && submission.data.reviewerId !== user.id;
  const healerName = submission.data?.healerName;
  const submittedAt = revisions.find((r) => r.revisionNo === latest)?.submittedAt ?? null;

  const showLatest = () => {
    setChosenRevision(latest);
    decision.reset();
  };
  const addPinAt =
    placing && canPin
      ? (page: number, x: number, y: number) => {
          setDraft({ page, x, y });
          setPlacing(false);
        }
      : undefined;
  const submitDraft = async (body: string) => {
    if (!draft) return;
    await thread.add({ revisionNo: displayed, page: draft.page, x: draft.x, y: draft.y, body });
    setDraft(null);
  };

  return {
    submission, file, decision, decisionError, thread, placing, setPlacing, draft, setDraft, activeThread,
    forbidden, revisions, latest, displayed, setChosenRevision, hasNewer, comments, canPin, status, canDecide,
    decide, pins, selectThread, actingAsSuperAdmin, healerName, submittedAt, showLatest, addPinAt, submitDraft,
  };
}
