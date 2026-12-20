import { useEffect, useRef, useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { applyServerErrors, serverFieldErrors } from "@/lib/serverErrors";
import api from "@/lib/axios";
import { extractDetail } from "@/lib/utils";
import { serializeExercise } from "@/lib/exercise";
import { numberOrNull } from "@/lib/patientUpdate";
import { buildDeclaration, todayAsDate } from "@/lib/declaration";
import { healthFormData, type HealthValues } from "@/lib/patientHealth";
import { usePhrase } from "@/i18n/phrases";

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

export type StepName = "details" | "history" | "health" | "consent" | "done";

export const STEP_TITLES: Record<StepName, string> = {
  details: "Personal details",
  history: "Medical history",
  health: "Health details",
  consent: "Consent",
  done: "Complete",
};

/** A healer records the health details later, on the case sheet; a patient gives them before signing. */
const HEALER_STEPS: StepName[] = ["details", "history", "consent", "done"];
const SELF_REGISTER_STEPS: StepName[] = ["details", "history", "health", "consent", "done"];

/**
 * Patient registration, by a healer or by the patient from a self-registration link: the steps,
 * the three forms and the save at the end. Both looks draw the same state.
 */
export function useRegistration() {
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
  const tr = usePhrase();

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
          toast.success(tr("Registration complete"));
          await qc.invalidateQueries({ queryKey: ["patients"] });
          navigate("/patients");
        }
      } catch (error) {
        showFieldErrors(serverFieldErrors(error));
        toast.error(
          extractDetail(error) ||
            tr(
              isSelfRegister
                ? "We couldn't complete your registration — please try again"
                : "Failed to save declaration — please try again"
            ),
          { duration: 6000 }
        );
      } finally {
        setIsSubmitting(false);
      }
    },
  });

  // The server's field errors go on the step that holds each field, and the earliest such step opens.
  const showFieldErrors = (errors: Record<string, string>) => {
    const pick = (paths: string[]) => Object.fromEntries(paths.map((p) => [p, errors[p]]));
    const paths = Object.keys(errors);
    const history = paths.filter((p) => p.includes("medicalHistory."));
    const consent = paths.filter((p) => p.startsWith("declaration."));
    const details = paths.filter((p) => !history.includes(p) && !consent.includes(p));
    const onDetails = applyServerErrors(patientForm, pick(details));
    const onHistory = applyServerErrors(historyForm, pick([...history, ...details.filter((p) => !onDetails.includes(p))]));
    const onConsent = applyServerErrors(consentForm, pick(consent));
    if (onDetails.length > 0) setStep("details");
    else if (onHistory.length > 0) setStep("history");
    else if (onConsent.length > 0) setStep("consent");
  };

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

  return {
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
    cancel: () => {
      if (!isSelfRegister) navigate("/patients");
    },
    startAnother: () => {
      patientForm.reset();
      historyForm.reset();
      consentForm.reset();
      setStep("details");
    },
  };
}
