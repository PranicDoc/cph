import { lazy, Suspense } from "react";
import { useUiVersion } from "../ui-version";
import { Pencil, Trash2 } from "lucide-react";
import { CaseSheetStepButtons, CaseSheetSteps } from "../components/caseSheet/CaseSheetSteps";
import { sessionStep0Errors } from "./schemas/sessionValidation";
import { SessionHeader } from "./SessionHeader";
import { isLegacyProtocol } from "../lib/protocolSelection";
import { FieldDisplay } from "../components/FieldDisplay";
import { HealingSessionWizard } from "../components/HealingSession";
import {
  LabFindingsView,
  MedicationsView,
  ProtocolsView,
} from "../components/CaseViewWidgets";
import { ClosurePopup } from "./Closure";
import { SessionDialogs } from "../ui-new/screens/healer/cases/SessionDialogs";
import { useSessionPage } from "../hooks/useSessionPage";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "../components/ui/accordion";
import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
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

export default function Session() {
  const { isNewView } = useUiVersion();
  const frame = isNewView ? "hlx" : "space-y-6";
  const {
    healingCaseId, selectedPatient, navigate, approvedEdit, schema, sessionForm, detailSteps, isSubmitting,
    sessionData, isLocked, isEdit, currentStep, editingSession, isEditingClosure, setIsEditingClosure,
    reconstructSelectedProtocols, goToPreviousStep, handleCancel, reloadCase, generatingPdf, generatePdf,
    canComplete, canGeneratePdf, canEditClosure, suggestedSessionNumber, closeSessionEdit, nextLabel,
    handleNextAction, editCase, editSession, removeSession, editClosure, submitDetails, dialogs,
  } = useSessionPage();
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
            nextLabel={nextLabel}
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
              label="Medical Diagnosis"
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
                {nextLabel}
              </Button>
            </div>
          </div>
        </div>
        {closurePopup}
        <SessionDialogs dialogs={dialogs} />
        {approvedEdit.dialog}
      </div>
    );
  }

  // ---------- EDIT MODE (step 0) ----------
  const editForm = (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitDetails();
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
