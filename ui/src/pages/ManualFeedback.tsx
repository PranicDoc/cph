import { SingleSelect } from "@/components/ui/single-select";
import { ArrowLeft } from "lucide-react";
import { useUiVersion } from "@/ui-version";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CharacterCount } from "@/components/form/CharacterCount";
import { SymptomRatingList } from "@/components/feedback/SymptomRatingList";
import { useManualFeedback } from "../hooks/useManualFeedback";

/**
 * The healer records or edits a patient's feedback by hand, as an alternative to the WhatsApp link:
 * the same symptom sliders and comment the patient's form collects. Interim feedback is one per
 * session, for the session the healer picks (its date is shown for reference, not editable); final
 * feedback is one comment per case, kept on the latest session, with a date the healer can set. Picking one that is already recorded
 * opens it for editing. A full page rather than a dialog, so it renders inside the new view's styles
 * like every other page.
 */
export default function ManualFeedback() {
  const { isNewView } = useUiVersion();
  const {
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
    symptoms,
    symptomsLoading,
    ratings,
    setRating,
    feedbackText,
    setFeedbackText,
    error,
    saving,
    submit,
    backToPatients,
    approvedEdit,
  } = useManualFeedback();

  return (
    <div className={isNewView ? "hlx mx-auto max-w-3xl pb-10" : "max-w-3xl mx-auto space-y-6 pb-10"}>
      <div className="space-y-2">
        <Button type="button" variant="ghost" onClick={backToPatients} className="h-auto px-0 gap-1.5 text-sm">
          <ArrowLeft className="w-4 h-4" />
          Patients
        </Button>
        <h1 className="text-xl md:text-2xl font-bold text-primary-dark">
          Patient feedback{patientName ? ` — ${patientName}` : ""}
        </h1>
        <p className="text-sm text-text-light">
          Record what the patient reported, the same way the WhatsApp feedback form does. One interim
          feedback per session and one final feedback per case; saved feedback opens here to edit.
        </p>
      </div>

      <div className="bg-card border border-border rounded-xl shadow-sm p-4 md:p-6 space-y-6 mt-4">
        <div className="flex flex-wrap items-end gap-4">
          {!isFinal && (
            <div className="space-y-1.5">
              <Label htmlFor="manual-feedback-session">Session</Label>
              <SingleSelect
                id="manual-feedback-session"
                value={sessionId}
                onChange={setSessionId}
                placeholder="Select a session"
                options={sessions.map((s) => ({
                  value: s.id,
                  label: `Session ${s.sessionNumber ?? "?"}${s.sessionDate ? ` — ${s.sessionDate}` : ""}`,
                }))}
                className="flex h-9 w-56 items-center justify-between gap-2 rounded-md border border-border bg-card px-2 text-sm"
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="manual-feedback-date">Healing date</Label>
            <Input
              id="manual-feedback-date"
              type="date"
              value={shownDate}
              max={new Date().toLocaleDateString("en-CA")}
              onChange={(e) => setChosenDate(e.target.value)}
              disabled={!isFinal}
              className="w-44"
            />
          </div>
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Feedback type</span>
            <div role="group" aria-label="Feedback type" className="flex rounded-lg border border-border p-0.5">
              {(["INTERIM", "FINAL"] as const).map((type) => (
                <Button
                  key={type}
                  type="button"
                  aria-pressed={feedbackType === type}
                  variant={feedbackType === type ? "secondary" : "ghost"}
                  onClick={() => setFeedbackType(type)}
                  className="px-3 py-1.5 h-auto text-sm"
                >
                  {type === "INTERIM" ? "Interim" : "Final"}
                </Button>
              ))}
            </div>
          </div>
        </div>

        {locked && (
          <p role="note" className="text-sm text-text-light">Select the session first, then fill in the feedback.</p>
        )}

        {/* inert also blocks the sliders, which are not form controls a disabled fieldset reaches. */}
        <fieldset aria-label="Feedback details" disabled={locked} inert={locked} className={`m-0 min-w-0 border-0 p-0 space-y-6 ${locked ? "opacity-50" : ""}`}>
        {!isFinal && (
        <section className="space-y-3">
          <div>
            <h2 className="font-semibold text-primary-dark">Symptoms</h2>
            <p className="text-sm text-text-light">Severity right now: 0 is none, 10 is the worst.</p>
          </div>
          <SymptomRatingList
            symptoms={symptoms}
            ratings={ratings}
            onChange={setRating}
            isNewView={isNewView}
            loading={symptomsLoading}
          />
        </section>
        )}

        <section className="space-y-2">
          <Label htmlFor="manual-feedback-text">Comments</Label>
          <Textarea
            id="manual-feedback-text"
            value={feedbackText}
            onChange={(e) => setFeedbackText(e.target.value)}
            maxLength={textLimit}
            className="min-h-[100px] p-3"
          />
          <CharacterCount value={feedbackText} max={textLimit} />
        </section>
        </fieldset>
      </div>

      {error && <p className="text-sm text-red-500 text-right mt-3">{error}</p>}

      <div className="flex justify-end gap-2 mt-4">
        <Button type="button" variant="outline" onClick={backToPatients}>
          Cancel
        </Button>
        <Button type="button" onClick={submit} disabled={saving || locked}>
          {saving ? "Saving…" : isEditing ? "Update feedback" : "Save feedback"}
        </Button>
      </div>
      {approvedEdit.dialog}
    </div>
  );
}
