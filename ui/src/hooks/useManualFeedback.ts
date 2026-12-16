import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@/lib/axios";
import { extractDetail } from "@/lib/utils";
import { fromSymptomRating, toSymptomRating } from "@/lib/symptomRating";
import { TEXT_LIMITS } from "@/lib/textLimits";
import type { FeedbackSymptom } from "@/components/feedback/SymptomRatingList";
import { useApprovedEditGuard } from "./useApprovedEditGuard";

export type FeedbackType = "INTERIM" | "FINAL";

export interface CaseSession {
  id: string;
  sessionNumber: number | null;
  sessionDate: string | null;
}

/** GET /api/v1/cases/{id}/feedback: what is already recorded, shown again for editing. */
interface RecordedFeedback {
  interims: {
    sessionId: string;
    feedbackText: string | null;
    ratings: { caseSymptomId: string; rating: number }[];
  }[];
  finalFeedbackText: string | null;
  finalFeedbackDate?: string | null;
}

const ALREADY_SUBMITTED = "https://healingark.in/errors/feedback-already-submitted";

/**
 * The healer records or edits a patient's feedback by hand: interim feedback per session, final
 * feedback per case. Both looks draw the same state.
 */
export function useManualFeedback() {
  const navigate = useNavigate();
  const { healingCaseId = "" } = useParams<{ healingCaseId: string }>();
  const patientName = (useLocation().state as { patientName?: string } | null)?.patientName;

  const [feedbackType, setFeedbackType] = useState<FeedbackType>("INTERIM");
  const [sessionId, setSessionId] = useState("");
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [feedbackText, setFeedbackText] = useState("");
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const symptomsQuery = useQuery<FeedbackSymptom[]>({
    queryKey: ["case-feedback-symptoms", healingCaseId],
    queryFn: () =>
      api
        .get("/api/v1/cases/symptoms", { params: { caseId: healingCaseId, page: 0, size: 100 } })
        .then((res) => res.data.content ?? res.data),
    enabled: !!healingCaseId,
  });

  const sessionsQuery = useQuery<CaseSession[]>({
    queryKey: ["case-sessions", healingCaseId],
    queryFn: () => api.get(`/api/v1/sessions/case/${healingCaseId}`).then((res) => res.data),
    enabled: !!healingCaseId,
  });
  const sessions = Array.isArray(sessionsQuery.data) ? sessionsQuery.data : [];

  const queryClient = useQueryClient();
  const recordedQuery = useQuery<RecordedFeedback>({
    queryKey: ["case-feedback", healingCaseId],
    queryFn: () => api.get(`/api/v1/cases/${healingCaseId}/feedback`).then((res) => res.data),
    enabled: !!healingCaseId,
  });
  const recorded = recordedQuery.data;

  const isFinal = feedbackType === "FINAL";
  // Interim feedback belongs to one session: nothing below the picker works until one is picked.
  const locked = !isFinal && !sessionId;
  const recordedInterim = recorded?.interims?.find((i) => i.sessionId === sessionId);
  const isEditing = isFinal ? !!recorded?.finalFeedbackText : !!recordedInterim;
  const textLimit = isFinal ? TEXT_LIMITS.finalFeedback : TEXT_LIMITS.interimFeedback;

  // Picking a session or the final feedback shows what is recorded for it, ready to edit.
  useEffect(() => {
    if (!recorded) return;
    setChosenDate(null);
    if (isFinal) {
      setFeedbackText(recorded.finalFeedbackText ?? "");
      setRatings({});
    } else {
      const interim = recorded.interims?.find((i) => i.sessionId === sessionId);
      setFeedbackText(interim?.feedbackText ?? "");
      setRatings(
        Object.fromEntries(
          (interim?.ratings ?? []).map((r) => [r.caseSymptomId, fromSymptomRating(r.rating)])
        )
      );
    }
    setError(null);
  }, [recorded, isFinal, sessionId]);

  const latestSession = sessions.reduce<CaseSession | null>(
    (latest, s) => (!latest || (s.sessionNumber ?? 0) > (latest.sessionNumber ?? 0) ? s : latest),
    null
  );
  // An interim shows its session's date (read-only). A final's date is the healer's pick, else what is
  // recorded, else the latest session's.
  const shownDate = isFinal
    ? chosenDate ?? recorded?.finalFeedbackDate ?? latestSession?.sessionDate ?? ""
    : sessions.find((s) => s.id === sessionId)?.sessionDate ?? "";

  const backToPatients = () => navigate("/patients");
  // Saving feedback changes the case, so an approved review is dismissed: ask first.
  const approvedEdit = useApprovedEditGuard(healingCaseId);

  const save = useMutation({
    mutationFn: () =>
      api.post(`/api/v1/cases/${healingCaseId}/feedback`, {
        feedbackType,
        ...(!isFinal && sessionId ? { sessionId } : {}),
        symptoms: isFinal ? [] : Object.entries(ratings).map(([caseSymptomId, severity]) => ({
          caseSymptomId,
          rating: toSymptomRating(severity),
          notes: "",
        })),
        feedbackText,
        ...(isFinal && shownDate ? { finalFeedbackDate: shownDate } : {}),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["case-feedback", healingCaseId] });
      // Stays on the page: the refetch shows what was saved, ready for the next session's feedback.
      toast.success(isEditing ? "Feedback updated" : "Feedback saved");
    },
    onError: (err: unknown) =>
      setError(
        (err as { response?: { data?: { type?: string } } })?.response?.data?.type === ALREADY_SUBMITTED
          ? "Feedback for this healing is already recorded."
          : extractDetail(err) || "Failed to save feedback, try again"
      ),
  });

  const submit = () => {
    setError(null);
    if (feedbackText.trim().length > textLimit) {
      setError(`Shorten the comment to ${textLimit} characters.`);
      return;
    }
    if (isFinal) {
      if (!feedbackText.trim()) {
        setError("Add the final feedback comment.");
        return;
      }
    } else if (!sessionId) {
      setError("Pick the session this feedback is for.");
      return;
    } else if (Object.keys(ratings).length === 0 && !feedbackText.trim()) {
      setError("Rate at least one symptom or add a comment.");
      return;
    }
    approvedEdit.guard(() => save.mutate());
  };

  return {
    patientName,
    feedbackType,
    setFeedbackType,
    isFinal,
    sessionId,
    setSessionId,
    sessions,
    locked,
    isEditing,
    textLimit,
    shownDate,
    setChosenDate,
    symptoms: symptomsQuery.data ?? [],
    symptomsLoading: symptomsQuery.isPending,
    ratings,
    setRating: (id: string, severity: number) => setRatings((prev) => ({ ...prev, [id]: severity })),
    feedbackText,
    setFeedbackText,
    error,
    saving: save.isPending,
    submit,
    backToPatients,
    approvedEdit,
  };
}
