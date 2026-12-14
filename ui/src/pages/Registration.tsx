import { useEffect, useRef, useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import api from "../lib/axios";
import { toast } from "sonner";
import { extractDetail } from "../lib/utils";
import { CheckCircle2 } from "lucide-react";
import { DynamicFormEngine } from "../components/DynamicFormEngine";
import {
  patientDemographicsSchema,
  patientMedicalHistorySchema,
  consentDeclarationSchema,
} from "./schemas/RegistrationSchemas";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { serializeExercise } from "../lib/exercise";
import { numberOrNull } from "../lib/patientUpdate";
import { buildDeclaration, todayAsDate } from "../lib/declaration";
import { healthFormData, type HealthValues } from "../lib/patientHealth";
import PatientHealthStep from "./PatientHealthStep";
import { useUiVersion } from "../ui-version";

/** The medical history as the API takes it: exercise as one string, height and weight as numbers or null. */
const historyPayload = (value: {
  exercise: string[];
  heightCm: string | null;
  weightKg: string | null;
  [key: string]: unknown;
}) => ({
  ...value,
  exercise: serializeExercise(value.exercise),
  heightCm: numberOrNull(value.heightCm),
  weightKg: numberOrNull(value.weightKg),
});

type StepName = "details" | "history" | "health" | "consent" | "done";

const STEP_TITLES: Record<StepName, string> = {
  details: "Personal details",
  history: "Medical history",
  health: "Health details",
  consent: "Consent",
  done: "Complete",
};

/** A healer records the health details later, on the case sheet; a patient gives them before signing. */
const HEALER_STEPS: StepName[] = ["details", "history", "consent", "done"];
const SELF_REGISTER_STEPS: StepName[] = ["details", "history", "health", "consent", "done"];

export default function Registration() {
  const { isNewView } = useUiVersion();
  const [step, setStep] = useState<StepName>("details");
  // Self-registration: the health details wait here until the declaration is signed.
  const [health, setHealth] = useState<HealthValues | null>(null);
  // Set once the case exists, so that a retry only sends the health details.
  const [createdCaseId, setCreatedCaseId] = useState<string | null>(null);
  const [patientFullName, setPatientFullName] = useState<string>("");
  const [pendingHistory, setPendingHistory] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { healerId, uuid } = useParams();
  const location = useLocation();
  const hasCalled = useRef(false);
  const [isSelfRegister, setIsSelfRegister] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    if (!location.pathname.startsWith("/self-register")) {
      setIsSelfRegister(false);
      return;
    }
    setIsSelfRegister(true);
    if (!uuid) return;
    if (hasCalled.current) return;
    hasCalled.current = true;

    const initSession = async () => {
      try {
        // NOTE: backend InitSessionRequest is still (uuid, clinicId)-shaped until 26-11 lands
        // (same wave, 26-11 owns the DTO rename) — sending `healerId` here matches 26-11's
        // target contract but the self-register init-session call will not fully complete
        // end-to-end until 26-11 executes.
        const res = await api.post("/api/v1/auth/init-session", {
          healerId: healerId,
          uuid: uuid,
        });
        sessionStorage.setItem("role", res.data?.data);
        window.history.replaceState({}, "", "/self-register");
      } catch {
        navigate("/unauthorized");
      }
    };

    initSession();
  }, [uuid, location.pathname]);

  // --- Step 1: Patient Demographics Form ---
  const patientForm = useForm({
    defaultValues: {
      firstName: "",
      lastName: "",
      dob: null,
      gender: null,
      maritalStatus: null,
      email: null,
      contact: null,
      occupation: null,
      addressLine1: null,
      addressLine2: null,
      city: null,
      state: null,
      zip: null,
    },
    onSubmit: async () => setStep("history"),
  });

  // --- Step 2: Patient Medical History Form ---
  const historyForm = useForm({
    defaultValues: {
      generalHealth: null,
      diet: null,
      exercise: [] as string[],
      exerciseFrequency: null,
      hypertension: false,
      giIssues: false,
      stressDepressionAnxiety: false,
      pregnant: false,
      cancer: false,
      cancerLocation: null,
      cancerDetails: null,
      additionalNotes: null,
      heightCm: null as string | null,
      weightKg: null as string | null,
      pastHistory: null,
      surgicalHistory: null,
      familyHistory: null,
      psychosocialHistory: null,
    },
    onSubmit: async ({ value }) => {
      setPendingHistory(historyPayload(value));
      setPatientFullName(
        patientForm.state.values.firstName.trim() +
          " " +
          patientForm.state.values.lastName.trim()
      );
      setStep(isSelfRegister ? "health" : "consent");
    },
  });

  // --- Last step: Consent Declaration Form ---
  const consentForm = useForm({
    defaultValues: {
      consent1: false,
      consent2: false,
      consent3: false,
      healerConsentAttestation: false,
      patientSignature: "",
      declarationDate: todayAsDate(),
    },
    onSubmit: async ({ value }) => {
      setIsSubmitting(true);
      try {
        const declaration = buildDeclaration(value, !isSelfRegister);
        if (isSelfRegister) {
          await submitSelfRegistration(declaration);
        } else {
          await api.post("/api/v1/patients/register", {
            patient: {
              ...patientForm.state.values,
              medicalHistory: pendingHistory,
            },
            declaration,
          });
          toast.success("Registration complete");
          await qc.invalidateQueries({ queryKey: ["patients"] });
          navigate("/patients");
        }
      } catch (error) {
        toast.error(
          extractDetail(error) ||
            (isSelfRegister
              ? "We couldn't complete your registration — please try again"
              : "Failed to save declaration — please try again"),
          { duration: 6000 }
        );
      } finally {
        setIsSubmitting(false);
      }
    },
  });

  // The patient, the case with its declaration and the health details are saved together, once signed.
  // A failed case step discards the patient on the server, so until the case exists a retry starts over.
  const submitSelfRegistration = async (declaration: ReturnType<typeof buildDeclaration>) => {
    let caseId = createdCaseId;
    if (!caseId) {
      const patient = await api.post("/api/v1/patients/self-register", {
        ...patientForm.state.values,
        firstName: patientForm.state.values.firstName.trim(),
        lastName: patientForm.state.values.lastName.trim(),
        medicalHistory: pendingHistory,
      });
      const res = await api.post("/api/v1/cases", { patientId: patient.data.id, declaration });
      caseId = res.data.id as string;
      setCreatedCaseId(caseId);
    }
    await api.patch("/api/v1/cases/self-service", healthFormData(health!, caseId), {
      headers: { "Content-Type": undefined },
    });
    // Everything is saved by now; a session that fails to clear just expires.
    await api.post("/api/v1/auth/clear-patient-session").catch(() => {});
    setStep("done");
  };

  // A healer registering the patient: the signature is the patient's name, filled in automatically.
  useEffect(() => {
    if (step === "consent" && !isSelfRegister && patientFullName) {
      consentForm.setFieldValue("patientSignature", patientFullName);
    }
  }, [step, isSelfRegister, patientFullName]);

  const steps = isSelfRegister ? SELF_REGISTER_STEPS : HEALER_STEPS;
  const stepNumber = steps.indexOf(step) + 1;
  const stepTitle = STEP_TITLES[step];

  return (
    <div className={isNewView ? "hlx" : "max-w-4xl mx-auto space-y-6"}>
      {isNewView ? (
        <>
          <div className="page-head">
            <div>
              <h1>New patient registration</h1>
              <p className="muted" style={{ marginTop: 6 }}>
                Step {stepNumber} of {steps.length}: {stepTitle.toLowerCase()}.
              </p>
            </div>
          </div>
          <div className="surface" style={{ padding: "16px 20px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
              <strong>Step {stepNumber} of {steps.length}</strong>
              <span className="small muted">{stepTitle}</span>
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
          👤 New Patient Registration
        </h1>
        <span className="text-sm font-medium bg-white/20 px-3 py-1 rounded-lg">
          Step {stepNumber} of {steps.length} — {stepTitle}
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
                onClick={() => {
                  if (!isSelfRegister) navigate("/patients");
                }}
                className="px-6 py-2.5 h-auto border-2 text-text"
              >
                Cancel
              </Button>
              <patientForm.Subscribe
                selector={(state) => [state.canSubmit, state.isSubmitting]}
                children={([canSubmit, isFormSubmitting]) => (
                  <Button
                    type="submit"
                    disabled={!canSubmit || isSubmitting || isFormSubmitting}
                    className="px-6 py-2.5 h-auto"
                  >
                    {isSubmitting ? "Saving..." : "Save & Next"}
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
                Back
              </Button>
              <historyForm.Subscribe
                selector={(state) => [state.canSubmit, state.isSubmitting]}
                children={([canSubmit, isFormSubmitting]) => (
                  <Button
                    type="submit"
                    disabled={!canSubmit || isSubmitting || isFormSubmitting}
                    className="px-6 py-2.5 h-auto"
                  >
                    {isSubmitting ? "Saving..." : "Save & Next"}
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
                Back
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
                      ? "Saving..."
                      : isNewView && !isSelfRegister
                        ? "Sign & continue"
                        : "Complete Registration"}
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
              Registration Complete!
            </h2>
            <p className="text-text-light max-w-md mx-auto">
              {isSelfRegister
                ? "Thank you for registering with us. Your healer will review your health details before the session."
                : "The patient demographics, medical history, and consent declaration have been successfully saved."}
            </p>
            <div className="pt-6">
              {!isSelfRegister && (
                <Button
                  onClick={() => {
                    patientForm.reset();
                    historyForm.reset();
                    consentForm.reset();
                    setStep("details");
                  }}
                  className="px-6 py-2.5 h-auto"
                >
                  Register Another Patient
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
