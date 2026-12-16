import { useState } from "react";
import { isAxiosError } from "axios";
import { useNavigate, useParams } from "react-router-dom";
import { useEventStream } from "@/hooks/useEventStream";
import { useMySubmissions } from "@/hooks/useMySubmissions";
import { useReviewComments } from "@/hooks/useReviewComments";
import { useReviewFileUrl } from "@/hooks/useReviewFileUrl";
import { useHealerSubmission } from "@/hooks/useReviewSubmission";
import { newestByCase } from "@/pages/reviews/submissions";
import { pinsForRevision, scrollToThread } from "@/pages/reviews/threads";

/**
 * The healer's own submission, shared by the submission screens: the revision on screen with the
 * instructor's pins, the threads, and whether this (newest) submission can be sent again.
 */
export function useSubmissionDetailPage() {
  const { submissionId = "" } = useParams<{ submissionId: string }>();
  useEventStream();
  const navigate = useNavigate();

  const [chosenRevision, setChosenRevision] = useState<number | null>(null);
  const [activeThread, setActiveThread] = useState<string | null>(null);

  const sub = useHealerSubmission(submissionId);
  const mine = useMySubmissions();
  const thread = useReviewComments("healer", submissionId);

  const latest = sub.data?.latestRevisionNo ?? 0;
  const displayed = chosenRevision ?? latest;

  const file = useReviewFileUrl("healer", submissionId, displayed);

  const denied = [sub.error, file.error, thread.comments.error].some(
    (e) => isAxiosError(e) && (e.response?.status === 403 || e.response?.status === 404)
  );
  const revisions = sub.data?.revisions ?? [];
  const comments = thread.comments.data ?? [];
  const pins = pinsForRevision(comments, displayed);
  const selectThread = (id: string) => {
    setActiveThread(id);
    scrollToThread(id);
  };
  const submission = sub.data;
  const status = submission?.status;
  // The server submits by case and acts on its newest submission, so no other one offers a resubmit.
  const isNewest = !!submission && newestByCase(mine.data ?? []).get(submission.caseId)?.id === submission.id;
  const canResubmit = isNewest && (status === "CHANGES_REQUESTED" || status === "DISMISSED");
  const followSubmit = ({ id }: { id: string }) => {
    if (id === submissionId) return;
    // The page stays mounted for the new submission: drop what was chosen on this one.
    setChosenRevision(null);
    setActiveThread(null);
    navigate(`/submissions/${id}`);
  };

  return {
    submissionId, sub, thread, file, latest, displayed, setChosenRevision, activeThread, denied, revisions,
    comments, pins, selectThread, submission, status, canResubmit, followSubmit,
  };
}
