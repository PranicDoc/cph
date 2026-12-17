import { ArrowLeft, MessageSquareText, Stethoscope } from "lucide-react";
import { SymptomRatingList } from "@/components/feedback/SymptomRatingList";
import { useManualFeedback, type FeedbackType } from "@/hooks/useManualFeedback";
import {
  Banner,
  Button,
  Card,
  Fieldset,
  FormActions,
  Grid,
  LinkButton,
  Page,
  PageHeader,
  SegmentedControl,
  SelectField,
  Stack,
  StatusPill,
  Text,
  TextAreaField,
  TextField,
} from "@/ui-new/ds";

const TYPES = [
  { value: "INTERIM", label: "Interim" },
  { value: "FINAL", label: "Final" },
] satisfies { value: FeedbackType; label: string }[];

/**
 * The healer records what a patient reported, instead of the patient's link: interim feedback per
 * session, and one final feedback per case. Saved feedback opens here to edit.
 */
export default function ManualFeedbackScreen() {
  const fb = useManualFeedback();
  const today = new Date().toLocaleDateString("en-CA");

  return (
    <Page width="default">
      <PageHeader
        eyebrow={
          <LinkButton to="/patients" intent="link" icon={<ArrowLeft />}>
            Patients
          </LinkButton>
        }
        title={fb.patientName ? `Feedback from ${fb.patientName}` : "Patient feedback"}
        description="Record what the patient reported, the same way their feedback link does."
        meta={fb.isEditing && <StatusPill tone="info">Editing saved feedback</StatusPill>}
      />

      <Card title="Which feedback" description="One interim feedback per session and one final feedback per case.">
        <Stack gap="md">
          <SegmentedControl label="Feedback type" value={fb.feedbackType} onChange={fb.setFeedbackType} segments={TYPES} />
          <Grid columns={2} gap="md">
            {!fb.isFinal && (
              <SelectField
                label="Session"
                value={fb.sessionId}
                onChange={fb.setSessionId}
                placeholder="Select a session"
                options={fb.sessions.map((s) => ({
                  value: s.id,
                  label: `Session ${s.sessionNumber ?? "?"}${s.sessionDate ? `, ${s.sessionDate}` : ""}`,
                }))}
              />
            )}
            <TextField
              label="Healing date"
              type="date"
              value={fb.shownDate}
              max={today}
              onChange={(e) => fb.setChosenDate(e.target.value)}
              disabled={!fb.isFinal}
              help={fb.isFinal ? "The date of the final feedback." : "The session's date."}
            />
          </Grid>
          {fb.locked && (
            <Text size="sm" tone="muted" role="note">
              Select the session first, then fill in the feedback.
            </Text>
          )}
        </Stack>
      </Card>

      <Fieldset label="Feedback details" disabled={fb.locked}>
        {!fb.isFinal && (
          <Card title="Symptoms" description="Severity right now: 0 is none, 10 is the worst." icon={<Stethoscope />}>
            <SymptomRatingList symptoms={fb.symptoms} ratings={fb.ratings} onChange={fb.setRating} isNewView loading={fb.symptomsLoading} />
          </Card>
        )}
        <Card title="Comments" icon={<MessageSquareText />}>
          <TextAreaField
            label="Comments"
            hideLabel
            value={fb.feedbackText}
            onChange={(e) => fb.setFeedbackText(e.target.value)}
            maxLength={fb.textLimit}
            labelAside={`${fb.feedbackText.length}/${fb.textLimit}`}
          />
        </Card>
      </Fieldset>

      {fb.error && <Banner tone="danger">{fb.error}</Banner>}
      <FormActions>
        <Button intent="ghost" onClick={fb.backToPatients}>
          Cancel
        </Button>
        <Button intent="primary" onClick={fb.submit} loading={fb.saving} disabled={fb.locked}>
          {fb.isEditing ? "Update feedback" : "Save feedback"}
        </Button>
      </FormActions>
      {fb.approvedEdit.dialog}
    </Page>
  );
}
