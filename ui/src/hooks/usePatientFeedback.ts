import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import api from "@/lib/axios";
import { persistIsFinalFlag, readIsFinalFlag } from "@/lib/feedbackFlag";
import type { FeedbackSymptom } from "@/components/feedback/SymptomRatingList";
import { toSymptomRating } from "@/lib/symptomRating";
import { TEXT_LIMITS } from "@/lib/textLimits";
import { usePhrase } from "@/i18n/phrases";

/* eslint-disable @typescript-eslint/no-explicit-any -- axios errors are read loosely, as before */

/**
 * The patient's feedback from an emailed link: opens the feedback session, loads the case's
 * symptoms and sends the ratings and comment. Both looks draw the same state.
 */
export function usePatientFeedback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const tr = usePhrase();

  const [sessionReady, setSessionReady] = useState(false);

  const token =
    searchParams.get("token") ?? sessionStorage.getItem("feedbackToken");

  const caseId =
    searchParams.get("caseId") ?? sessionStorage.getItem("feedbackCaseId");

  const isFinal = readIsFinalFlag(searchParams, sessionStorage);
  const textLimit = isFinal ? TEXT_LIMITS.finalFeedback : TEXT_LIMITS.interimFeedback;

  const [isInitializing, setIsInitializing] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [availableSymptoms, setAvailableSymptoms] = useState<FeedbackSymptom[]>([]);
  // The healing being rated: the case's latest session, which the feedback is attached to.
  const [healingDate, setHealingDate] = useState<string | null>(null);
  const [symptomRatings, setSymptomRatings] = useState<Record<string, number>>(
    {}
  );
  const [feedbackText, setFeedbackText] = useState("");

  /**
   * Read token & caseId from URL once,
   * store them in sessionStorage,
   * then remove them from the URL.
   */
  useEffect(() => {
    const tokenFromUrl = searchParams.get("token");
    const caseIdFromUrl = searchParams.get("caseId");

    if (tokenFromUrl && caseIdFromUrl) {
      sessionStorage.setItem("feedbackToken", tokenFromUrl);
      sessionStorage.setItem("feedbackCaseId", caseIdFromUrl);
      persistIsFinalFlag(searchParams, sessionStorage);

      navigate("/feedback", {
        replace: true,
      });

      return;
    }

    setSessionReady(true);
  }, [searchParams, navigate]);

  useEffect(() => {
    if (!sessionReady) {
      return;
    }

    const initAndFetch = async () => {
      if (!token || !caseId) {
        navigate("/unauthorized");
        return;
      }

      try {
        const init = await api.post("/api/v1/auth/init-feedback-session", {
          token,
        });
        setHealingDate(init?.data?.healingDate ?? null);
      } catch (err) {
        navigate("/unauthorized", { state: { error: err } });
        return;
      }

      setIsInitializing(false);
      setIsLoading(true);

      try {
        const res = await api.get("/api/v1/cases/self-service/symptoms", {
          params: {
            caseId,
            page: 0,
            size: 100,
          },
        });

        setAvailableSymptoms(res.data.content ?? res.data);
      } catch (err) {
        console.error("Failed to fetch symptoms:", err);
      } finally {
        setIsLoading(false);
      }
    };

    initAndFetch();
  }, [token, caseId, navigate, sessionReady]);

  const handleSymptomRatingChange = (symptomId: string, rating: number) => {
    setSymptomRatings((prev) => ({
      ...prev,
      [symptomId]: rating,
    }));
  };

  const handleSubmit = async () => {
    if (!caseId) return;

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const symptomPayload = Object.entries(symptomRatings).map(
        ([caseSymptomId, severity]) => ({
          caseSymptomId,
          rating: toSymptomRating(severity),
          notes: "",
        })
      );

      await api.post(
        `/api/v1/sessions/${caseId}/feedback/symptoms`,
        symptomPayload
      );

      // The comment is kept for interim feedback too, like the healer's manual entry.
      if (feedbackText.trim()) {
        await api.post(`/api/v1/sessions/${caseId}/feedback/qualitative`, {
          feedbackType: isFinal ? "FINAL" : "INTERIM",
          feedbackText,
          patientRemarks: "",
        });
      }
      setIsSubmitted(true);
    } catch (err: any) {
      if (
        err?.response?.data?.type ===
        "https://healingark.in/errors/feedback-already-submitted"
      ) {
        setIsSubmitted(true);
        return;
      }
      setSubmitError(tr("Something went wrong while submitting. Please try again."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    isInitializing,
    isLoading,
    isSubmitting,
    isSubmitted,
    submitError,
    isFinal,
    textLimit,
    healingDate,
    availableSymptoms,
    symptomRatings,
    hasRatings: Object.keys(symptomRatings).length > 0,
    setRating: handleSymptomRatingChange,
    feedbackText,
    setFeedbackText,
    submit: handleSubmit,
  };
}
