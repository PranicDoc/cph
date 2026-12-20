import { CheckCircle2 } from "lucide-react";
import { DynamicFormEngine } from "../components/DynamicFormEngine";
import {
  patientDemographicsSchema,
  patientMedicalHistorySchema,
  consentDeclarationSchema,
} from "./schemas/RegistrationSchemas";
import { Button } from "@/components/ui/button";
import PatientHealthStep from "./PatientHealthStep";
import { useUiVersion } from "../ui-version";
import { useRegistration } from "../hooks/useRegistration";
import { usePhrase } from "../i18n/phrases";

export default function Registration() {
  const { isNewView } = useUiVersion();
  const tr = usePhrase();
  const {
    step,
    setStep,
    steps,
    stepNumber,
    stepTitle,
    isSelfRegister,
    isSubmitting,
    patientFullName,
    createdCaseId,
    setHealth,
    patientForm,
    historyForm,
    consentForm,
    cancel,
    startAnother,
  } = useRegistration();

  return (
    <div className={isNewView ? "hlx" : "max-w-4xl mx-auto space-y-6"}>
      {isNewView ? (
        <>
          <div className="page-head">
            <div>
              <h1>{tr("New patient registration")}</h1>
              <p className="muted" style={{ marginTop: 6 }}>
                {tr(`Step ${stepNumber} of ${steps.length}: ${tr(stepTitle).toLowerCase()}.`)}
              </p>
            </div>
          </div>
          <div className="surface" style={{ padding: "16px 20px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
              <strong>{tr(`Step ${stepNumber} of ${steps.length}`)}</strong>
              <span className="small muted">{tr(stepTitle)}</span>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              {steps.map((name, i) => (
                <div key={name} style={{ height: 6, flex: 1, borderRadius: 99, background: stepNumber > i ? "var(--primary)" : "var(--hair-strong)" }} />
              ))}
            </div>
          </div>
        </>
      ) : (
        <>
      <div className="bg-primary text-white p-4 rounded-xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h1 className="text-xl font-bold flex items-center gap-2">
          👤 {tr("New Patient Registration")}
        </h1>
        <span className="text-sm font-medium bg-white/20 px-3 py-1 rounded-lg">
          {tr(`Step ${stepNumber} of ${steps.length}`)} — {tr(stepTitle)}
        </span>
      </div>

      {/* Progress Bar */}
      <div className="flex gap-2">
        {steps.map((name, i) => (
          <div key={name} className={`h-1.5 flex-1 rounded-full ${stepNumber > i ? "bg-primary" : "bg-border"}`}></div>
        ))}
      </div>

        </>
      )}

      <div className="bg-card border border-border rounded-xl p-6 shadow-sm space-y-6">
        {step === "details" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              patientForm.handleSubmit();
            }}
            className="space-y-6"
          >
            <DynamicFormEngine
              form={patientForm}
              schema={patientDemographicsSchema}
            />

            <div className={`flex justify-end gap-4 pt-6 border-t border-border mt-8${isNewView ? " hl-actions" : ""}`}>
              <Button
                type="button"
                variant="outline"
                onClick={cancel}
                className="px-6 py-2.5 h-auto border-2 text-text"
              >
                {tr("Cancel")}
              </Button>
              <patientForm.Subscribe
                selector={(state) => [state.canSubmit, state.isSubmitting]}
                children={([canSubmit, isFormSubmitting]) => (
                  <Button
                    type="submit"
                    disabled={!canSubmit || isSubmitting || isFormSubmitting}
                    className="px-6 py-2.5 h-auto"
                  >
                    {isSubmitting ? tr("Saving...") : tr("Save & Next")}
                  </Button>
                )}
              />
            </div>
          </form>
        )}

        {step === "history" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              historyForm.handleSubmit();
            }}
            className="space-y-6"
          >
            <DynamicFormEngine
              form={historyForm}
              schema={patientMedicalHistorySchema}
            />

            <div className={`flex justify-end gap-4 pt-6 border-t border-border mt-8${isNewView ? " hl-actions" : ""}`}>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep("details")}
                className="px-6 py-2.5 h-auto border-2 text-text"
              >
                {tr("Back")}
              </Button>
              <historyForm.Subscribe
                selector={(state) => [state.canSubmit, state.isSubmitting]}
                children={([canSubmit, isFormSubmitting]) => (
                  <Button
                    type="submit"
                    disabled={!canSubmit || isSubmitting || isFormSubmitting}
                    className="px-6 py-2.5 h-auto"
                  >
                    {isSubmitting ? tr("Saving...") : tr("Save & Next")}
                  </Button>
                )}
              />
            </div>
          </form>
        )}

        {isSelfRegister && (
          <div hidden={step !== "health"}>
            <PatientHealthStep
              // Once the case exists, the earlier answers are saved with it and can no longer change.
              onBack={createdCaseId ? undefined : () => setStep("history")}
              onContinue={(value) => {
                setHealth(value);
                setStep("consent");
              }}
            />
          </div>
        )}

        {step === "consent" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              consentForm.handleSubmit();
            }}
            className="space-y-6"
          >
            <DynamicFormEngine
              form={consentForm}
              schema={consentDeclarationSchema(patientFullName, { onBehalf: !isSelfRegister })}
            />

            <div className={`flex justify-end gap-4 pt-6 border-t border-border mt-8${isNewView ? " hl-actions" : ""}`}>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(isSelfRegister ? "health" : "history")}
                className="px-6 py-2.5 h-auto border-2 text-text"
              >
                {tr("Back")}
              </Button>
              <consentForm.Subscribe
                selector={(state) => [state.canSubmit, state.isSubmitting]}
                children={([canSubmit, isFormSubmitting]) => (
                  <Button
                    type="submit"
                    disabled={!canSubmit || isSubmitting || isFormSubmitting}
                    className="px-6 py-2.5 h-auto"
                  >
                    {isSubmitting
                      ? tr("Saving...")
                      : isNewView && !isSelfRegister
                        ? tr("Sign & continue")
                        : tr("Complete Registration")}
                  </Button>
                )}
              />
            </div>
          </form>
        )}

        {step === "done" && (
          <div className="text-center py-12 space-y-4">
            <div className="w-20 h-20 bg-success/10 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10 text-success" />
            </div>
            <h2 className="text-2xl font-bold text-primary-dark">
              {tr("Registration Complete!")}
            </h2>
            <p className="text-text-light max-w-md mx-auto">
              {isSelfRegister
                ? tr("Thank you for registering with us. Your healer will review your health details before the session.")
                : tr("The patient demographics, medical history, and consent declaration have been successfully saved.")}
            </p>
            <div className="pt-6">
              {!isSelfRegister && (
                <Button
                  onClick={startAnother}
                  className="px-6 py-2.5 h-auto"
                >
                  {tr("Register Another Patient")}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
