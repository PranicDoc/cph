import { useState } from "react";
import { useUiVersion } from "../ui-version";
import { Skeleton } from "../components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Send, CheckCircle2 } from "lucide-react";
import { SymptomRatingList } from "../components/feedback/SymptomRatingList";
import { usePatientFeedback } from "../hooks/usePatientFeedback";
import { CharacterCount } from "../components/form/CharacterCount";
import { usePhrase } from "../i18n/phrases";
import { useTranslation } from "react-i18next";

export default function PatientFeedback() {
  const { isNewView } = useUiVersion();
  const tr = usePhrase();
  const { i18n } = useTranslation();
  const {
    isInitializing,
    isLoading,
    isSubmitting,
    isSubmitted,
    submitError,
    textLimit,
    healingDate,
    availableSymptoms,
    symptomRatings,
    hasRatings,
    setRating: handleSymptomRatingChange,
    feedbackText,
    setFeedbackText,
    submit,
  } = usePatientFeedback();

  const [ratingAsked, setRatingAsked] = useState(false);
  const handleSubmit = () => {
    if (!hasRatings) {
      setRatingAsked(true);
      return;
    }
    return submit();
  };

  if (isInitializing) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="space-y-3 w-full max-w-2xl mx-auto px-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (isSubmitted) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen space-y-4 px-4">
        <CheckCircle2 className="w-16 h-16 text-green-500" />
        <h2 className="text-2xl font-bold text-primary-dark">{tr("Thank You!")}</h2>
        <p className="text-text-light text-center max-w-md">
          {tr("Your feedback has been successfully submitted. We appreciate you taking the time to update us on your condition.")}
        </p>
      </div>
    );
  }

  return (
    <div className={isNewView ? "hlx mx-auto max-w-3xl px-4 pb-10 pt-8" : "max-w-3xl mx-auto space-y-8 pb-10 pt-8 px-4"}>
      <div>
        <h1 className="text-2xl font-bold text-primary-dark">
          {tr("Healing Feedback")}
        </h1>
        <p className="text-text-light text-sm mt-1">
          {tr("Please rate the symptoms you are currently experiencing.")}
        </p>
        {healingDate && (
          <p className="text-sm text-text mt-2">
            {tr("Healing date:")}{" "}
            <span className="font-medium">
              {new Date(`${healingDate}T00:00:00`).toLocaleDateString(i18n.language === "en" ? undefined : i18n.language)}
            </span>
          </p>
        )}
      </div>

      <div className="bg-card border border-border rounded-xl shadow-sm p-6 space-y-8">
        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-primary-dark">
              {tr("1. Current Symptoms")}
            </h2>
            <p className="text-sm text-text-light">
              {tr("Rate each symptom based on how severe it feels right now.")}
            </p>
          </div>

          <SymptomRatingList
            symptoms={availableSymptoms}
            ratings={symptomRatings}
            onChange={handleSymptomRatingChange}
            isNewView={isNewView}
            loading={isLoading}
          />
        </section>

        <hr className="border-border" />

        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-primary-dark">
              {tr("2. Additional Comments")}
            </h2>
            <p className="text-sm text-text-light">
              {tr("Is there anything else you'd like us to know? (Optional)")}
            </p>
          </div>

          <Textarea
            value={feedbackText}
            onChange={(e) => setFeedbackText(e.target.value)}
            placeholder={tr("Type your feedback here...")}
            maxLength={textLimit}
            className="min-h-[120px] p-3 border text-text resize-y"
          />
          <CharacterCount value={feedbackText} max={textLimit} />
        </section>
      </div>

      {ratingAsked && !hasRatings && (
        <p role="alert" className="text-sm text-red-500 text-right">{tr("Please rate at least one symptom.")}</p>
      )}
      {submitError && (
        <p className="text-sm text-red-500 text-right">{submitError}</p>
      )}

      <div className="flex justify-end">
        <Button
          onClick={handleSubmit}
          disabled={isSubmitting || isLoading}
          className="gap-2 px-6 py-2.5 h-auto"
        >
          {isSubmitting ? (
            tr("Submitting...")
          ) : (
            <>
              {tr("Submit Feedback")}
              <Send className="w-4 h-4" />
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
