import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useUiVersion } from "../ui-version";
import { useForm } from "@tanstack/react-form";
import { useParams, useNavigate } from "react-router-dom";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import api from "../lib/axios";
import { extractDetail } from "../lib/utils";
import { CaseSheetStepButtons, CaseSheetSteps } from "../components/caseSheet/CaseSheetSteps";
import { useCaseSheetSteps } from "../components/caseSheet/useCaseSheetSteps";
import { buildSessionSchema } from "./schemas/sessionSchema";
import { sessionStep0Errors } from "./schemas/sessionValidation";
import { SessionHeader } from "./SessionHeader";
import { HealingSession, TreatmentStep } from "../interfaces";
import { useProtocols, type Protocol } from "../hooks/admin/useMasterData";
import { isLegacyProtocol, toSavedProtocols, reconstructSelectedProtocols as reconstructFromCatalog, type SavedProtocol } from "../lib/protocolSelection";
import { FieldDisplay } from "../components/FieldDisplay";
import { HealingSessionWizard } from "../components/HealingSession";
import {
  LabFindingsView,
  MedicationsView,
  ProtocolsView,
} from "../components/CaseViewWidgets";
import { usePatient } from "../context/PatientContext";
import { ClosurePopup } from "./Closure";
import { useApprovedEditGuard } from "../hooks/useApprovedEditGuard";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "../components/ui/accordion";
import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import {
  type ChiefComplaintRow,
  chiefComplaintsPayload,
  complaintRowsFromResponse,
  emptyComplaintRow,
} from "../lib/chiefComplaints";
import { ChiefComplaintsView, PresentingIllnessView } from "../components/caseSheet/CaseSheetViews";
import type { ColumnDef } from "@tanstack/react-table";

const ProtocolStrip = lazy(() => import("../ui-new/session/ProtocolStrip"));
const NewSessionView = lazy(() => import("../ui-new/session/NewSessionView"));
const BeforeYouContinue = lazy(() => import("../ui-new/session/BeforeYouContinue").then((m) => ({ default: m.BeforeYouContinue })));

const scanReadingColumns: ColumnDef<
  { id?: string; chakraName: string; energyLevel?: string; activationLevel?: string },
  unknown
>[] = [
  { accessorKey: "chakraName", header: "Chakra" },
  { accessorKey: "energyLevel", header: "Energy" },
  { accessorKey: "activationLevel", header: "Activation" },
];

// Which of the 3 legacy page-number fields a protocol's source book buckets into.
const BOOK_FIELD_MAP: Record<string, "basicBookPg" | "advancedBookPg" | "psychotherapyPg"> = {
  "Advanced Pranic Healing": "advancedBookPg",
  "The Ancient Science and Art of Pranic Healing": "basicBookPg",
  "Pranic Psychotherapy": "psychotherapyPg",
  "Practical Psychic Self-Defense for Home and Office": "basicBookPg",
};
const bookToField = (book: string) => BOOK_FIELD_MAP[book] ?? "basicBookPg";

type SessionFormValues = {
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

export default function Session() {
  const { isNewView } = useUiVersion();
  const frame = isNewView ? "hlx" : "space-y-6";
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
        const { selectedProtocols, ...restHealingDetails } = healingDetails;
        const files = labFindings.filter((f): f is File => f instanceof File);
        const existingKeys = labFindings.filter(
          (f): f is string => typeof f === "string"
        );
        const filteredMedications = (medications as any[]).filter(
          (m) => typeof m?.medicationName === "string" && m.medicationName.trim() !== ""
        );

        const protocolName = selectedProtocols.map((p) => p.name).join(", ");
        const buckets: Record<"basicBookPg" | "advancedBookPg" | "psychotherapyPg", string[]> = {
          basicBookPg: [],
          advancedBookPg: [],
          psychotherapyPg: [],
        };
        selectedProtocols.forEach((p) => {
          if (isLegacyProtocol(p)) return; // free-text name: no book/page to record
          buckets[bookToField(p.sourceBook)].push(String(p.pageNumber));
        });

        const payload = {
          ...rest,
          chiefComplaints: chiefComplaintsPayload(chiefComplaints),
          medications: filteredMedications,
          healingDetails: {
            ...restHealingDetails,
            protocolName,
            protocols: toSavedProtocols(selectedProtocols),
          },
          basicBookPg: buckets.basicBookPg.join(","),
          advancedBookPg: buckets.advancedBookPg.join(","),
          psychotherapyPg: buckets.psychotherapyPg.join(","),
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

  const deleteSession = async (session: any) => {
    const label = `Session ${session.sessionNumber ?? ""}`.trim();
    if (!window.confirm(`Delete ${label} permanently? Its scans, protocol and feedback are removed and this cannot be undone.`)) return;
    try {
      await api.delete(`/api/v1/sessions/${session.id}`);
      toast.success(`${label} deleted`);
      reloadCase();
    } catch (error) {
      toast.error(extractDetail(error) || "Failed to delete session");
    }
  };

  const closeSessionEdit = () => {
    setEditingSession(null);
    reloadCase();
  };

  const canEditClosure = sessionData?.status === "CLOSED" || sessionData?.status === "CONTINUED";
  const closurePopup = isEditingClosure && selectedPatient && healingCaseId && (
    <ClosurePopup
      patient={{ ...selectedPatient, healingCaseId }}
      onClose={() => setIsEditingClosure(false)}
      onSuccess={() => {
        setIsEditingClosure(false);
        reloadCase();
      }}
    />
  );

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
    approvedEdit.guard(goToNextStep);
  };

  const editCase = () => approvedEdit.guard(toggleEdit);
  const editSession = (session: unknown) => approvedEdit.guard(() => setEditingSession(session));
  const removeSession = (session: unknown) => approvedEdit.guard(() => deleteSession(session));
  const editClosure = () => approvedEdit.guard(() => setIsEditingClosure(true));

  if (isLocked) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[300px] gap-4 px-4 text-center">
        <h2 className="text-xl font-bold text-primary-dark">This case is locked</h2>
        <p className="text-text-light max-w-md">
          Start it from the patient list. Starting a case uses 1 credit.
        </p>
        <Button onClick={() => navigate("/patients")}>Back to patients</Button>
      </div>
    );
  }

  // ----------------- Loading state -----------------
  if (!sessionData) {
    return <div className="p-6 text-center">Loading session...</div>;
  }

  // ---------- Correcting a past session ----------
  if (editingSession && healingCaseId) {
    return (
      <div className={frame}>
        <SessionHeader healingSession={sessionData} />
        <HealingSessionWizard
          caseId={healingCaseId}
          symptoms={sessionData?.symptoms}
          onClose={closeSessionEdit}
          session={editingSession}
        />
      </div>
    );
  }

  // ---------- STEP 1 (placeholder for future step) ----------
  if (currentStep === 1) {
    const step1Protocols = reconstructSelectedProtocols(
      sessionData?.healingDetails?.protocolName || "", sessionData?.healingDetails?.protocols
    );
    return (
      <div className={frame}>
        <SessionHeader healingSession={sessionData} />
        {isNewView && (
          <Suspense fallback={null}>
            <ProtocolStrip protocols={step1Protocols} />
          </Suspense>
        )}
        {healingCaseId && (
          <HealingSessionWizard
            caseId={healingCaseId}
            symptoms={sessionData?.symptoms}
            onClose={goToPreviousStep}
            suggestedSessionNumber={suggestedSessionNumber}
            protocolIds={step1Protocols.filter((p) => !isLegacyProtocol(p)).map((p) => p.id)}
          />
        )}
      </div>
    );
  }

  // ---------- VIEW MODE (step 0) ----------
  if (!isEdit && isNewView) {
    const closeCase = () =>
      approvedEdit.guard(() =>
        navigate(`/cases/${healingCaseId}/close`, { state: { patient: { ...selectedPatient, healingCaseId } } })
      );
    return (
      <div className="hlx">
        <SessionHeader healingSession={sessionData} />
        <Suspense fallback={null}>
          <NewSessionView
            sessionData={sessionData}
            protocols={reconstructSelectedProtocols(sessionData.healingDetails?.protocolName || "", sessionData.healingDetails?.protocols)}
            onEdit={editCase}
            onEditSession={editSession}
            onDeleteSession={sessionData?.status === "CLOSED" ? undefined : removeSession}
            onEditClosure={canEditClosure ? closeCase : undefined}
            onComplete={canComplete ? closeCase : undefined}
            onGeneratePdf={canGeneratePdf ? generatePdf : undefined}
            generatingPdf={generatingPdf}
            onBack={() => navigate("/patients")}
            onNext={handleNextAction}
            nextLabel={getNextButtonLabel()}
          />
        </Suspense>
        {approvedEdit.dialog}
      </div>
    );
  }

  if (!isEdit) {
    return (
      <div className="space-y-6">
        <SessionHeader healingSession={sessionData} />

        <div className="bg-card border border-border rounded-xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold">Patient Medical Details</h2>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={editCase}
              className="hover:bg-background"
              aria-label="Edit session"
            >
              <Pencil className="w-5 h-5 text-primary" />
            </Button>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FieldDisplay
              label="Chief Complaint"
              value={<ChiefComplaintsView complaints={sessionData.chiefComplaints} />}
            />
            <div className="space-y-1 sm:col-span-2">
              <dt className="text-sm font-medium text-muted-foreground">Presenting Illness</dt>
              <dd><PresentingIllnessView complaints={sessionData.chiefComplaints} /></dd>
            </div>
            <FieldDisplay
              label="Symptoms"
              value={sessionData.symptoms
                ?.map((s: any) => s.symptomName)
                .join(", ")}
            />
            <div className="space-y-1">
              <dt className="text-sm font-medium text-muted-foreground">
                Medications
              </dt>
              <dd>
                <MedicationsView medications={sessionData.medications ?? []} />
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-sm font-medium text-muted-foreground">
                Lab Findings
              </dt>
              <dd>
                <LabFindingsView keys={sessionData.labFindings ?? []} />
              </dd>
            </div>
            <FieldDisplay
              label="Complementary Details"
              value={sessionData.complementaryDetails}
            />
            <FieldDisplay
              label="Infectious Details"
              value={sessionData.infectiousDetails}
            />
            <FieldDisplay
              label="Protocol Details"
              value={
                sessionData.healingDetails ? (
                  <div>
                    <ProtocolsView
                      detailed={sessionData.healingDetails.detailedProtocol}
                      protocols={reconstructSelectedProtocols(sessionData.healingDetails.protocolName || "", sessionData.healingDetails.protocols)}
                    />
                    {sessionData?.basicBookPg && (
                      <p>Basic book pg: {sessionData?.basicBookPg}</p>
                    )}
                    {sessionData?.advancedBookPg && (
                      <p>Advanced book pg: {sessionData?.advancedBookPg}</p>
                    )}
                    {sessionData?.psychotherapyPg && (
                      <p>
                        Psychotherapy book pg: {sessionData?.psychotherapyPg}
                      </p>
                    )}
                  </div>
                ) : null
              }
            />
            {sessionData?.healingSession?.length > 0 && (
              <div className="sm:col-span-2">
                <Accordion type="multiple">
                  {sessionData.healingSession.map((session) => (
                    <AccordionItem
                      key={session.id}
                      value={`session-${session.id}`}
                    >
                      <AccordionTrigger>
                        Session {session.sessionNumber}
                        {session.sessionDate
                          ? ` · ${new Date(`${session.sessionDate}T00:00:00`).toLocaleDateString()}`
                          : ""}
                      </AccordionTrigger>

                      <AccordionContent className="space-y-6">
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => editSession(session)}
                          >
                            <Pencil className="w-4 h-4" />
                            Edit
                          </Button>
                          {sessionData?.status !== "CLOSED" && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => removeSession(session)}
                            >
                              <Trash2 className="w-4 h-4" />
                              Delete
                            </Button>
                          )}
                        </div>
                        {session.scans.map((scan) => (
                          <div key={scan.id}>
                            <h4 className="font-semibold mb-2">
                              {scan.scanType} Scan
                            </h4>

                            <DataTable
                              columns={scanReadingColumns}
                              data={scan.readings}
                              enableSorting={false}
                              className="rounded-lg"
                              headerRowClassName="bg-muted hover:bg-muted"
                              headCellClassName="px-3 py-2 text-sm font-semibold text-text normal-case tracking-normal"
                              cellClassName="px-3 py-2"
                            />
                          </div>
                        ))}
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </div>
            )}
          </dl>

          {/* Navigation buttons */}
          <div className="flex flex-col sm:flex-row justify-between items-center gap-4 pt-4 mt-6 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate("/patients")}
              className="w-full sm:w-auto px-6 py-2.5 h-auto border-2 text-text"
            >
              Back to Patients
            </Button>
            <div className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto">
              {canComplete && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={editClosure}
                  className="w-full sm:w-auto px-6 py-2.5 h-auto border-2 text-text"
                >
                  Complete case
                </Button>
              )}
              {canGeneratePdf && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={generatePdf}
                  disabled={generatingPdf}
                  className="w-full sm:w-auto px-6 py-2.5 h-auto border-2 text-text"
                >
                  {generatingPdf ? "Generating…" : "Generate PDF"}
                </Button>
              )}
              {canEditClosure && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={editClosure}
                  className="w-full sm:w-auto px-6 py-2.5 h-auto border-2 text-text"
                >
                  Edit closure
                </Button>
              )}
              <Button
                type="button"
                onClick={handleNextAction}
                className="flex-1 sm:flex-none px-6 py-2.5 h-auto"
              >
                {getNextButtonLabel()}
              </Button>
            </div>
          </div>
        </div>
        {closurePopup}
        {approvedEdit.dialog}
      </div>
    );
  }

  // ---------- EDIT MODE (step 0) ----------
  const editForm = (
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          // Enter on an earlier step moves on; only the last step saves.
          if (!detailSteps.isLast) {
            detailSteps.goTo(detailSteps.step + 1);
            return;
          }
          const step0Errors = sessionStep0Errors(sessionForm.state.values);
          let saved = false;
          try {
            // Always run handleSubmit — on an incomplete form it surfaces the
            // per-field "required" errors instead of persisting an empty case.
            await sessionForm.handleSubmit();
            saved = true;
          } catch {
            // error already logged in onSubmit
          }
          if (Object.keys(step0Errors).length > 0) {
            // Only on the step that is showing, and only error text: danger-coloured buttons are not errors.
            Array.from(document.querySelectorAll('[aria-invalid="true"], p.text-danger'))
              .find((el) => !el.closest("[hidden]"))
              ?.scrollIntoView({ behavior: "smooth", block: "center" });
            return;
          }
          if (!saved) {
            toast.error("Could not save the case details. Please try again.");
            return;
          }
          // Saving returns to the view, where the next step (start, proceed, summary) is offered.
          toast.success("Case details saved");
          setIsEdit(false);
          stepEditModeRef.current[0] = false;
        }}
        className={`bg-card border border-border rounded-xl p-6 shadow-sm space-y-6${isNewView ? " session-form" : ""}`}
      >
        <CaseSheetSteps form={sessionForm} schema={schema} step={detailSteps.step} onSelect={detailSteps.goTo} patternCheck={detailSteps.patternCheck} />

        {/* <sessionForm.Field name="healingDetails">
          {(field) => (
            <TreatmentSteps
              value={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </sessionForm.Field> */}

        {/* Navigation buttons */}
        <div className="flex flex-col sm:flex-row justify-between items-center gap-4 pt-4 border-t border-border">
          <div className="flex w-full sm:w-auto gap-3">
            <Button
              type="button"
              variant="outline"
              // A new case has no saved view to go back to, so cancelling leaves for the patient list.
              onClick={sessionData.status === "DRAFT" ? () => navigate("/patients") : handleCancel}
              className="w-full sm:w-auto px-6 py-2.5 h-auto border-2 text-text"
            >
              Cancel
            </Button>
          </div>

          <CaseSheetStepButtons
            step={detailSteps.step}
            onSelect={detailSteps.goTo}
            submit={
              <sessionForm.Subscribe
                selector={(state: any) => state.values}
                children={(values: any) => {
                  const incomplete =
                    isEdit && Object.keys(sessionStep0Errors(values)).length > 0;
                  return (
                    <Button
                      type="submit"
                      disabled={isSubmitting}
                      aria-disabled={incomplete || undefined}
                      title={
                        incomplete
                          ? "Fill all required fields to save"
                          : undefined
                      }
                      className={`flex-1 sm:flex-none px-6 py-2.5 h-auto gap-2 ${
                        incomplete ? "opacity-50" : ""
                      }`}
                    >
                      Save
                    </Button>
                  );
                }}
              />
            }
          />
        </div>
      </form>
  );

  return (
    <div className={frame}>
      <SessionHeader healingSession={sessionData} />
      {isNewView ? (
        <div className="grid2" style={{ alignItems: "start" }}>
          {editForm}
          <div className="stk">
            <sessionForm.Subscribe
              selector={(state: any) => state.values}
              children={(values: any) => (
                <Suspense fallback={null}>
                  <BeforeYouContinue values={values} />
                </Suspense>
              )}
            />
          </div>
        </div>
      ) : (
        editForm
      )}
    </div>
  );
}
