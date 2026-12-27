/**
 * Everything the case page (session view) does, shared by the current page and the new look:
 * loading the case, editing its details in steps, sessions, closure and the PDF.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import api from "@/lib/axios";
import { extractDetail } from "@/lib/utils";
import { applyServerErrors, serverFieldErrors } from "@/lib/serverErrors";
import { useCaseSheetSteps } from "@/components/caseSheet/useCaseSheetSteps";
import { buildSessionSchema } from "@/pages/schemas/sessionSchema";
import { sessionStep0Errors } from "@/pages/schemas/sessionValidation";
import type { HealingSession, TreatmentStep } from "@/interfaces";
import { useProtocols, type Protocol } from "@/hooks/admin/useMasterData";
import { toProtocolPicks, reconstructSelectedProtocols as reconstructFromCatalog, type SavedProtocol } from "@/lib/protocolSelection";
import { usePatient } from "@/context/PatientContext";
import { useApprovedEditGuard } from "@/hooks/useApprovedEditGuard";
import {
  type ChiefComplaintRow,
  chiefComplaintsPayload,
  complaintRowsFromResponse,
  emptyComplaintRow,
} from "@/lib/chiefComplaints";

export type SessionFormValues = {
  chiefComplaints: ChiefComplaintRow[];
  symptoms: string[];
  medications: string[];
  labFindings: (File | string)[];
  complementaryDetails: string;
  infectiousDetails: string;
  healingDetails: {
    protocolName: string;
    bookReference: string;
    detailedProtocol: string;
    treatmentSteps: TreatmentStep[];
    protocols: SavedProtocol[];
    selectedProtocols: Protocol[];
  };
};

export function useSessionPage() {
  const { healingCaseId } = useParams();
  const { selectPatient, selectedPatient } = usePatient();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sessionData, setSessionData] = useState<HealingSession | null>(null);
  const [isEdit, setIsEdit] = useState(false);
  // The case was not started (unlocked with a credit) yet: the server refuses it with 423.
  const [isLocked, setIsLocked] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  // A past session being corrected in the wizard, and whether the closure is being edited.
  const [editingSession, setEditingSession] = useState<any | null>(null);
  const [isEditingClosure, setIsEditingClosure] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Every way into editing this case asks first when its review is approved (the edit dismisses it).
  const approvedEdit = useApprovedEditGuard(healingCaseId);

  const { data: protocols = [] } = useProtocols("PROTOCOL");
  const schema = useMemo(
    () => buildSessionSchema(protocols),
    [protocols]
  );

  // Rebuild the multi-select from the stored comma-joined protocolName. A name that is not in the
  // catalog is kept as a "legacy" chip (never dropped), so an already-filled protocol shows up
  // when the case is edited and is not erased when it is saved again.
  const reconstructSelectedProtocols = (protocolNameCsv: string, saved?: SavedProtocol[]): Protocol[] =>
    reconstructFromCatalog(protocolNameCsv, protocols, saved);

  // Persist edit mode per step (only step 0 for now)
  const stepEditModeRef = useRef<Record<number, boolean>>({ 0: false });

  // Snapshot of the last‑fetched form values (used by Cancel)
  const initialFormValuesRef = useRef<SessionFormValues>({
    chiefComplaints: [emptyComplaintRow()],
    symptoms: [],
    medications: [],
    labFindings: [] as (File | string)[],
    complementaryDetails: "",
    infectiousDetails: "",
    healingDetails: {
      protocolName: "",
      bookReference: "",
      detailedProtocol: "",
      treatmentSteps: [],
      protocols: [],
      selectedProtocols: [],
    },
  });

  const sessionForm = useForm({
    defaultValues: {
      chiefComplaints: [emptyComplaintRow()] as ChiefComplaintRow[],
      symptoms: [] as string[],
      medications: [] as string[],
      labFindings: [] as (File | string)[],
      complementaryDetails: "",
      infectiousDetails: "",
      healingDetails: {
        protocolName: "",
        bookReference: "",
        detailedProtocol: "",
        treatmentSteps: [] as TreatmentStep[],
        protocols: [] as SavedProtocol[],
        selectedProtocols: [] as Protocol[],
      },
    },
    onSubmit: async ({ value }) => {
      setIsSubmitting(true);
      try {
        const { labFindings, healingDetails, medications, chiefComplaints, ...rest } = value;
        // The server derives the protocol names and book page numbers from the picked ids.
        const { selectedProtocols, protocolName: _derived, ...restHealingDetails } = healingDetails;
        const files = labFindings.filter((f): f is File => f instanceof File);
        const existingKeys = labFindings.filter(
          (f): f is string => typeof f === "string"
        );
        const filteredMedications = (medications as any[]).filter(
          (m) => typeof m?.medicationName === "string" && m.medicationName.trim() !== ""
        );

        const payload = {
          ...rest,
          chiefComplaints: chiefComplaintsPayload(chiefComplaints),
          medications: filteredMedications,
          healingDetails: {
            ...restHealingDetails,
            protocols: toProtocolPicks(selectedProtocols),
          },
          labFindings: existingKeys,
          healingCaseId,
          complementaryTreatments: !!value.complementaryDetails,
          infectiousIllness: !!value.infectiousDetails,
        };
        const formData = new FormData();
        formData.append(
          "data",
          new Blob([JSON.stringify(payload)], { type: "application/json" })
        );
        files.forEach((file) => formData.append("labFindings", file));
        const { data } = await api.patch("/api/v1/cases", formData, {
          headers: { "Content-Type": undefined },
        });
        setSessionData(data);
        const updatedValues = mapResponseToFormValues(data);
        populateForm(updatedValues);
        initialFormValuesRef.current = updatedValues;
      } catch (err) {
        console.error(err);
        throw err;
      } finally {
        setIsSubmitting(false);
      }
    },
  });

  // The case details are edited in steps; each way into the form starts at the first one.
  const detailSteps = useCaseSheetSteps(sessionForm);

  const mapResponseToFormValues = (data: any): SessionFormValues => ({
    chiefComplaints: complaintRowsFromResponse(data.chiefComplaints),
    symptoms: data.symptoms || [],
    medications: data.medications || [],
    labFindings: data.labFindings || [],
    complementaryDetails: data.complementaryDetails || "",
    infectiousDetails: data.infectiousDetails || "",
    healingDetails: {
      protocolName: data.healingDetails?.protocolName || "",
      bookReference: data.healingDetails?.bookReference || "",
      detailedProtocol: data.healingDetails?.detailedProtocol || "",
      treatmentSteps: data.healingDetails?.treatmentSteps || [],
      protocols: data.healingDetails?.protocols || [],
      selectedProtocols: reconstructSelectedProtocols(data.healingDetails?.protocolName || "", data.healingDetails?.protocols),
    },
  });

  const hasFetched = useRef(false);

  useEffect(() => {
    if (hasFetched.current) return;
    hasFetched.current = true;

    const fetchData = async () => {
      try {
        const { data } = await api.get(`/api/v1/cases/${healingCaseId}`);
        setSessionData(data);
        if (data.patientId) selectPatient(data.patientId);

        const initialEdit = data.status === "DRAFT";
        setIsEdit(initialEdit);
        stepEditModeRef.current[0] = initialEdit;

        const resetValues: SessionFormValues = {
          chiefComplaints: complaintRowsFromResponse(data.chiefComplaints),
          symptoms: data.symptoms || [],
          medications: data.medications || [],
          labFindings: data?.labFindings || [],
          complementaryDetails: data?.complementaryDetails || "",
          infectiousDetails: data?.infectiousDetails || "",
          healingDetails: {
            protocolName: data.healingDetails?.protocolName || "",
            detailedProtocol: data.healingDetails?.detailedProtocol || "",
            bookReference: data.healingDetails?.bookReference || "",
            treatmentSteps: data.healingDetails?.treatmentSteps || [],
            protocols: data.healingDetails?.protocols || [],
            selectedProtocols: reconstructSelectedProtocols(data.healingDetails?.protocolName || "", data.healingDetails?.protocols),
          },
        };

        populateForm(resetValues);
        initialFormValuesRef.current = resetValues;
      } catch (error) {
        if ((error as { response?: { status?: number } })?.response?.status === 423) {
          setIsLocked(true);
          return;
        }
        console.error("Error fetching healing session:", error);
      }
    };

    fetchData();
  }, [healingCaseId]);

  // The protocol catalog loads asynchronously and may not be ready yet when
  // the case data above is first mapped into the form — re-derive the
  // multi-select's value once the catalog arrives so pre-selection isn't lost.
  // The saved snapshot is refreshed too: the edit pencil and Cancel restore it, and a snapshot built
  // before the catalog arrived holds the protocols as page-less "legacy" entries, so the next save
  // would blank the case's book pages.
  useEffect(() => {
    if (!sessionData?.healingDetails?.protocolName) return;
    const reconstructed = reconstructSelectedProtocols(sessionData.healingDetails.protocolName, sessionData.healingDetails.protocols);
    if (reconstructed.length > 0) {
      sessionForm.setFieldValue("healingDetails.selectedProtocols", reconstructed);
      initialFormValuesRef.current = withCurrentCatalog(initialFormValuesRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [protocols, sessionData]);

  /** The values with their protocol selection rebuilt against the catalog as loaded now. */
  const withCurrentCatalog = (values: SessionFormValues): SessionFormValues => ({
    ...values,
    healingDetails: {
      ...values.healingDetails,
      selectedProtocols: reconstructSelectedProtocols(values.healingDetails.protocolName, values.healingDetails.protocols),
    },
  });

  // ---- Navigation handlers ----
  const goToNextStep = () => {
    // Save current edit mode for step 0
    stepEditModeRef.current[0] = isEdit;
    setCurrentStep(1); // Proceed to next step (placeholder)
  };

  const goToPreviousStep = () => {
    if (currentStep > 0) {
      // Go back to step 0 and restore its edit mode
      const savedMode = stepEditModeRef.current[0];
      setIsEdit(savedMode);
      setCurrentStep(0);
    }
  };

  // Cancel editing (only when not DRAFT)
  const handleCancel = () => {
    populateForm(withCurrentCatalog(initialFormValuesRef.current));
    setIsEdit(false);
    stepEditModeRef.current[0] = false;
  };

  // Toggle edit mode manually (via edit icon)
  const toggleEdit = () => {
    detailSteps.goTo(0);
    setIsEdit(true);
    populateForm(withCurrentCatalog(initialFormValuesRef.current));
    stepEditModeRef.current[0] = true;
  };

  // After a past session or the closure is edited, show the saved values.
  const reloadCase = async () => {
    const { data } = await api.get(`/api/v1/cases/${healingCaseId}`);
    setSessionData(data);
  };

  const [generatingPdf, setGeneratingPdf] = useState(false);
  const generatePdf = async () => {
    setGeneratingPdf(true);
    try {
      await api.post("/api/v1/cases/generate-pdf", null, { params: { healingCaseId } });
      toast.success("PDF queued successfully");
    } catch (err) {
      toast.error(extractDetail(err) || "Failed to generate PDF", { duration: 5000 });
    } finally {
      setGeneratingPdf(false);
    }
  };
  const canComplete = sessionData?.status === "ACTIVE";
  const canGeneratePdf = sessionData?.status === "CLOSED" || sessionData?.status === "CONTINUED";

  // Pre-filled (editable) number for the next session; the healer enters the real one.
  const suggestedSessionNumber =
    Math.max(0, ...((sessionData?.healingSession ?? []).map((s: any) => Number(s.sessionNumber) || 0))) + 1;

  // What the page is asking in a popup (SessionDialogs) before it goes on.
  const [sessionToDelete, setSessionToDelete] = useState<any>(null);
  const [askingForCredit, setAskingForCredit] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const deleteSession = async () => {
    const session = sessionToDelete;
    const label = `Session ${session.sessionNumber ?? ""}`.trim();
    setConfirming(true);
    try {
      await api.delete(`/api/v1/sessions/${session.id}`);
      toast.success(`${label} deleted`);
      reloadCase();
    } catch (error) {
      toast.error(extractDetail(error) || "Failed to delete session");
    } finally {
      setConfirming(false);
      setSessionToDelete(null);
    }
  };

  const closeSessionEdit = () => {
    setEditingSession(null);
    reloadCase();
  };

  const canEditClosure = sessionData?.status === "CLOSED" || sessionData?.status === "CONTINUED";

  const populateForm = (data: SessionFormValues) => {
    Object.entries(data).forEach(([key, value]) => {
      sessionForm.setFieldValue(key as keyof SessionFormValues, value);
    });
  };

  // Dynamic label for the next action button — driven by the case's own
  // status (DRAFT | ACTIVE | CLOSED), not any per-session sub-state.
  const getNextButtonLabel = () => {
    if (!sessionData) return "Proceed to Session";
    if (sessionData.status === "DRAFT") return "Start Session";
    if (sessionData.status === "CLOSED") return "Case Summary";
    return "Proceed to Session";
  };

  // For a closed case, "next" means viewing its generated report instead of
  // continuing the session wizard.
  const handleNextAction = () => {
    if (sessionData?.status === "CLOSED") {
      navigate(`/cases/${healingCaseId}/summary`);
      return;
    }
    // The next step records a new session on the case.
    approvedEdit.guard(sessionData?.newSessionNeedsCredit ? () => setAskingForCredit(true) : goToNextStep);
  };

  // Everything that came with an imported case is free; its first new session pays for the case.
  const payThenGoToNextStep = async () => {
    setConfirming(true);
    try {
      const { data } = await api.post(`/api/v1/cases/${healingCaseId}/unlock`);
      setSessionData(data);
      goToNextStep();
    } catch (error) {
      const noCredits = (error as { response?: { status?: number } })?.response?.status === 402;
      toast.error(
        noCredits ? "You have no credits left. Top up to add a session." : extractDetail(error) || "Could not use a credit. Please try again.",
        { duration: 5000 }
      );
    } finally {
      setConfirming(false);
      setAskingForCredit(false);
      queryClient.invalidateQueries({ queryKey: ["credit-account"] });
    }
  };

  const editCase = () => approvedEdit.guard(toggleEdit);
  const editSession = (session: unknown) => approvedEdit.guard(() => setEditingSession(session));
  const removeSession = (session: unknown) => approvedEdit.guard(() => setSessionToDelete(session));
  const editClosure = () => approvedEdit.guard(() => setIsEditingClosure(true));

  /** Saves the case details from the step form; an earlier step moves on instead. */
  const submitDetails = async () => {
        // Enter on an earlier step moves on; only the last step saves.
        if (!detailSteps.isLast) {
          detailSteps.goTo(detailSteps.step + 1);
          return;
        }
        const step0Errors = sessionStep0Errors(sessionForm.state.values);
        let saved = false;
        let saveError: unknown = null;
        try {
          // Always run handleSubmit — on an incomplete form it surfaces the
          // per-field "required" errors instead of persisting an empty case.
          await sessionForm.handleSubmit();
          saved = true;
        } catch (err) {
          // Already logged in onSubmit; kept here for the server's reason (e.g. a refused lab file).
          saveError = err;
        }
        if (Object.keys(step0Errors).length > 0) {
          // Only on the step that is showing, and only error text: danger-coloured buttons are not errors.
          Array.from(document.querySelectorAll('[aria-invalid="true"], p.text-danger'))
            .find((el) => !el.closest("[hidden]"))
            ?.scrollIntoView({ behavior: "smooth", block: "center" });
          return;
        }
        if (!saved) {
          // A rule the server checks marks its own field, on whichever step it sits.
          if (applyServerErrors(sessionForm, serverFieldErrors(saveError)).length > 0) {
            requestAnimationFrame(() =>
              Array.from(document.querySelectorAll('[aria-invalid="true"]'))
                .find((el) => !el.closest("[hidden]"))
                ?.scrollIntoView({ behavior: "smooth", block: "center" })
            );
          }
          toast.error(extractDetail(saveError) || "Could not save the case details. Please try again.");
          return;
        }
        // Saving returns to the view, where the next step (start, proceed, summary) is offered.
        toast.success("Case details saved");
        setIsEdit(false);
        stepEditModeRef.current[0] = false;
  };

  return {
    healingCaseId,
    selectedPatient,
    navigate,
    approvedEdit,
    protocols,
    schema,
    sessionForm,
    detailSteps,
    isSubmitting,
    sessionData,
    isLocked,
    isEdit,
    currentStep,
    editingSession,
    isEditingClosure,
    setIsEditingClosure,
    reconstructSelectedProtocols,
    goToPreviousStep,
    handleCancel,
    reloadCase,
    generatingPdf,
    generatePdf,
    canComplete,
    canGeneratePdf,
    canEditClosure,
    suggestedSessionNumber,
    closeSessionEdit,
    nextLabel: getNextButtonLabel(),
    handleNextAction,
    editCase,
    editSession,
    removeSession,
    dialogs: {
      confirming,
      sessionToDelete,
      deleteSession,
      keepSession: () => setSessionToDelete(null),
      askingForCredit,
      useCredit: payThenGoToNextStep,
      keepCredit: () => setAskingForCredit(false),
    },
    editClosure,
    submitDetails,
  };
}
