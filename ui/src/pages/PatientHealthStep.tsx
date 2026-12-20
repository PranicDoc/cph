import { useForm } from "@tanstack/react-form";
import { CaseSheetStepButtons, CaseSheetSteps } from "../components/caseSheet/CaseSheetSteps";
import { useCaseSheetSteps } from "../components/caseSheet/useCaseSheetSteps";
import { patientSessionSchema } from "./schemas/patientSessionSchema";
import { Button } from "@/components/ui/button";
import { emptyHealthValues, type HealthValues } from "../lib/patientHealth";
import { usePhrase } from "../i18n/phrases";

/**
 * The health details step of self-registration. It saves nothing: the values go back to the registration,
 * which sends them once the declaration (the last step) is signed. Keep it mounted so they survive Back.
 */
export default function PatientHealthStep({
  onContinue,
  onBack,
}: {
  onContinue: (value: HealthValues) => void;
  onBack?: () => void;
}) {
  const form = useForm({
    defaultValues: emptyHealthValues(),
    onSubmit: ({ value }) => onContinue(value),
  });

  const steps = useCaseSheetSteps(form);
  const tr = usePhrase();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        // Enter on an earlier step moves on; only the last step submits.
        if (!steps.isLast) {
          steps.goTo(steps.step + 1);
          return;
        }
        form.handleSubmit();
      }}
      className="space-y-6 session-form"
    >
      <CaseSheetSteps form={form} schema={patientSessionSchema} step={steps.step} onSelect={steps.goTo} patternCheck={steps.patternCheck} />
      <div className="flex flex-wrap justify-end gap-4 pt-4 border-t border-border">
        {steps.step === 0 && onBack && (
          <Button type="button" variant="outline" onClick={onBack} className="px-6 py-2.5 h-auto">
            {tr("Back to medical history")}
          </Button>
        )}
        <CaseSheetStepButtons
          step={steps.step}
          onSelect={steps.goTo}
          submit={
            <Button type="submit" className="px-6 py-2.5 h-auto gap-2">
              {tr("Next: declaration")}
            </Button>
          }
        />
      </div>
    </form>
  );
}
