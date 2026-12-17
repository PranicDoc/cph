import { useState } from "react";
import { CalendarDays, CircleCheck, MessageSquareText, Send, Stethoscope } from "lucide-react";
import { SymptomRatingList } from "@/components/feedback/SymptomRatingList";
import { usePatientFeedback } from "@/hooks/usePatientFeedback";
import { Banner, Button, Card, EmptyState, FormActions, Page, PageHeader, PublicFrame, Skeleton, Stack, Surface, Tag, TextAreaField } from "@/ui-new/ds";

const formatDay = (isoDay: string) => new Date(`${isoDay}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** The patient rates their symptoms after a healing, from the link their healer sent. */
export default function PatientFeedbackScreen() {
  const fb = usePatientFeedback();
  const [nothingRated, setNothingRated] = useState(false);

  const send = () => {
    if (!fb.hasRatings) {
      setNothingRated(true);
      return;
    }
    setNothingRated(false);
    void fb.submit();
  };

  let body;
  if (fb.isInitializing) {
    body = (
      <Stack gap="sm" aria-busy="true" aria-label="Opening your feedback form">
        <Skeleton className="h-8 w-48 rounded-lg" />
        <Skeleton className="h-48 w-full rounded-2xl" />
      </Stack>
    );
  } else if (fb.isSubmitted) {
    body = (
      <Surface>
        <EmptyState
          icon={<CircleCheck />}
          title="Thank you"
          description="Your feedback is with your healer. We appreciate you taking the time to tell us how you feel."
        />
      </Surface>
    );
  } else {
    body = (
      <Stack gap="md">
        <PageHeader
          title={fb.isFinal ? "Final feedback" : "How are you feeling?"}
          description="Rate the symptoms you feel right now. It takes about a minute."
          meta={
            fb.healingDate && (
              <Tag tone="brand">
                <CalendarDays className="size-3.5" aria-hidden="true" /> Healing on {formatDay(fb.healingDate)}
              </Tag>
            )
          }
        />
        <Card title="Your symptoms" description="How strong each one feels today." icon={<Stethoscope />}>
          <SymptomRatingList symptoms={fb.availableSymptoms} ratings={fb.symptomRatings} onChange={fb.setRating} isNewView loading={fb.isLoading} />
        </Card>
        <Card title="Anything else?" description="Optional. Tell your healer whatever you'd like them to know." icon={<MessageSquareText />}>
          <TextAreaField
            label="Comments"
            hideLabel
            value={fb.feedbackText}
            onChange={(e) => fb.setFeedbackText(e.target.value)}
            placeholder="Type your feedback here"
            maxLength={fb.textLimit}
            labelAside={`${fb.feedbackText.length}/${fb.textLimit}`}
            className="min-h-32"
          />
        </Card>
        {nothingRated && <Banner tone="warning">Rate at least one symptom to send your feedback.</Banner>}
        {fb.submitError && <Banner tone="danger">{fb.submitError}</Banner>}
        <FormActions>
          <Button intent="primary" trailingIcon={<Send />} loading={fb.isSubmitting} disabled={fb.isLoading} onClick={send}>
            Send feedback
          </Button>
        </FormActions>
      </Stack>
    );
  }

  return (
    <PublicFrame>
      <Page width="narrow">{body}</Page>
    </PublicFrame>
  );
}
