import { CalendarPlus, CheckCircle2, ClipboardList, FileDown, FileText, Lock, Pencil, Stethoscope, Trash2 } from "lucide-react";
import { CaseSheetStepButtons, CaseSheetSteps } from "@/components/caseSheet/CaseSheetSteps";
import { ChiefComplaintsView, PresentingIllnessView } from "@/components/caseSheet/CaseSheetViews";
import { LabFindingsView, MedicationsView, ProtocolsView } from "@/components/CaseViewWidgets";
import { HealingSessionWizard } from "@/components/HealingSession";
import type { Protocol } from "@/hooks/admin/useMasterData";
import { useSessionPage } from "@/hooks/useSessionPage";
import type { HealingSession } from "@/interfaces";
import { isLegacyProtocol } from "@/lib/protocolSelection";
import { hasChiefComplaint, hasProtocol, sessionStep0Errors, type SessionStep0Values } from "@/pages/schemas/sessionValidation";
import {
  Button,
  Card,
  DisclosureList,
  EmptyState,
  Form,
  FormActions,
  IconButton,
  Inline,
  KeyValueList,
  LinkButton,
  List,
  ListRow,
  Page,
  ResponsiveTable,
  Skeleton,
  SplitLayout,
  Stack,
  Tag,
  Text,
  type TableColumn,
} from "@/ui-new/ds";
import { CaseHeader } from "./CaseHeader";
import { SessionDialogs } from "./SessionDialogs";

type Reading = { id?: string; chakraName: string; energyLevel?: string; activationLevel?: string };
type PastSession = { id: string | number; sessionNumber?: number; sessionDate?: string; scans: { id: string; scanType: string; readings: Reading[] }[] };

const readingColumns: TableColumn<Reading>[] = [
  { id: "chakra", header: "Chakra", cell: (r) => r.chakraName, phone: "title" },
  { id: "energy", header: "Energy", cell: (r) => r.energyLevel ?? "—", phone: "detail" },
  { id: "activation", header: "Activation", cell: (r) => r.activationLevel ?? "—", phone: "detail" },
];

const formatDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString();

/** The protocols picked for the case, with their book and page, shown above the session's scans. */
function ProtocolsCard({ protocols }: { protocols: Protocol[] }) {
  if (protocols.length === 0) return null;
  return (
    <Card title="Protocols for this session" icon={<ClipboardList />} padding="md">
      <List label="Protocols for this session">
        {protocols.map((p) => (
          <ListRow
            key={p.id}
            title={p.name}
            subtitle={!isLegacyProtocol(p) ? p.sourceBook : undefined}
            trailing={!isLegacyProtocol(p) && p.pageNumber ? <Tag tone="neutral">p. {p.pageNumber}</Tag> : undefined}
          />
        ))}
      </List>
    </Card>
  );
}

function CaseDetailsCard({ healingCase, protocols, onEdit }: { healingCase: HealingSession; protocols: Protocol[]; onEdit: () => void }) {
  const symptoms: string[] = (healingCase.symptoms ?? []).map((s: { symptomName: string }) => s.symptomName).filter(Boolean);
  const pages = [
    healingCase.basicBookPg && `Basic: ${healingCase.basicBookPg}`,
    healingCase.advancedBookPg && `Advanced: ${healingCase.advancedBookPg}`,
    healingCase.psychotherapyPg && `Psychotherapy: ${healingCase.psychotherapyPg}`,
  ].filter(Boolean) as string[];
  const tags = (values: string[]) =>
    values.length ? (
      <Inline gap="xs">
        {values.map((v) => (
          <Tag key={v} tone="brand">{v}</Tag>
        ))}
      </Inline>
    ) : (
      "—"
    );

  return (
    <Card
      title="Patient medical details"
      icon={<Stethoscope />}
      titleLevel={2}
      actions={<IconButton label="Edit session" icon={<Pencil />} onClick={onEdit} />}
    >
      <Stack gap="lg">
        <KeyValueList
          columns={1}
          items={[
            { key: "complaint", label: "Medical diagnosis", value: <ChiefComplaintsView complaints={healingCase.chiefComplaints} /> },
            { key: "illness", label: "Presenting illness", value: <PresentingIllnessView complaints={healingCase.chiefComplaints} /> },
          ]}
        />
        <KeyValueList
          items={[
            { key: "symptoms", label: "Symptoms", value: tags(symptoms) },
            { key: "labs", label: "Lab findings", value: <LabFindingsView keys={healingCase.labFindings ?? []} /> },
            { key: "complementary", label: "Complementary details", value: healingCase.complementaryDetails || "—" },
            { key: "infectious", label: "Infectious illness", value: healingCase.infectiousDetails || "—" },
          ]}
        />
        <KeyValueList
          columns={1}
          items={[
            { key: "medications", label: "Medications", value: <MedicationsView medications={healingCase.medications ?? []} /> },
            {
              key: "protocols",
              label: "Protocols",
              value: (
                <ProtocolsView
                  protocols={protocols}
                  detailed={healingCase.healingDetails?.detailedProtocol}
                  fallback={healingCase.healingDetails?.protocolName || undefined}
                />
              ),
            },
            ...(pages.length ? [{ key: "pages", label: "Book pages", value: tags(pages) }] : []),
          ]}
        />
      </Stack>
    </Card>
  );
}

function PastSessionsCard({
  sessions,
  onEdit,
  onDelete,
}: {
  sessions: PastSession[];
  onEdit: (session: PastSession) => void;
  onDelete?: (session: PastSession) => void;
}) {
  if (sessions.length === 0) return null;
  return (
    <Card
      title="Past sessions"
      icon={<CalendarPlus />}
      titleLevel={2}
      description={`${sessions.length} session${sessions.length === 1 ? "" : "s"}`}
    >
      <DisclosureList
        label="Past sessions"
        items={sessions.map((session) => ({
          id: String(session.id),
          title: `Session ${session.sessionNumber ?? ""}`.trim(),
          subtitle: session.sessionDate ? formatDate(session.sessionDate) : undefined,
          content: (
            <Stack gap="md">
              <Inline gap="xs" justify="end">
                <Button size="sm" icon={<Pencil />} onClick={() => onEdit(session)}>
                  Edit
                </Button>
                {onDelete && (
                  <Button size="sm" intent="danger-soft" icon={<Trash2 />} onClick={() => onDelete(session)}>
                    Delete
                  </Button>
                )}
              </Inline>
              {session.scans.map((scan) => (
                <Stack key={scan.id} gap="xs">
                  <Text size="sm" weight="semibold" tone="muted">{scan.scanType} scan</Text>
                  <ResponsiveTable
                    label={`${scan.scanType} scan, session ${session.sessionNumber ?? ""}`}
                    columns={readingColumns}
                    rows={scan.readings}
                    rowKey={(r) => r.id ?? r.chakraName}
                  />
                </Stack>
              ))}
            </Stack>
          ),
        }))}
      />
    </Card>
  );
}

function NextStepCard({
  nextLabel,
  onNext,
  onComplete,
  onGeneratePdf,
  generatingPdf,
  onEditClosure,
}: {
  nextLabel: string;
  onNext: () => void;
  onComplete?: () => void;
  onGeneratePdf?: () => void;
  generatingPdf: boolean;
  onEditClosure?: () => void;
}) {
  return (
    <Card title="Next step" titleLevel={2} padding="md">
      <Stack gap="sm">
        <Button intent="primary" size="lg" block onClick={onNext}>
          {nextLabel}
        </Button>
        {onComplete && (
          <Button block icon={<CheckCircle2 />} onClick={onComplete}>
            Complete case
          </Button>
        )}
        {onGeneratePdf && (
          <Button block icon={<FileDown />} loading={generatingPdf} onClick={onGeneratePdf}>
            Generate PDF
          </Button>
        )}
        {onEditClosure && (
          <Button block icon={<FileText />} onClick={onEditClosure}>
            Edit closure
          </Button>
        )}
        <LinkButton to="/patients" intent="ghost" block>
          Back to patients
        </LinkButton>
      </Stack>
    </Card>
  );
}

/** What the case needs before it can be saved: the same checks the form enforces. */
function ChecklistCard({ values }: { values: SessionStep0Values & { labFindings?: unknown[] | null } }) {
  const items = [
    { label: "Medical diagnosis", done: hasChiefComplaint(values), note: "Required" },
    { label: "At least one protocol", done: hasProtocol(values), note: "Required" },
    { label: "Lab findings", done: (values.labFindings?.length ?? 0) > 0, note: "Optional" },
  ];
  return (
    <Card title="Before you continue" titleLevel={2} padding="md">
      <List label="Before you continue">
        {items.map((i) => (
          <ListRow
            key={i.label}
            leading={<CheckCircle2 aria-hidden="true" className={i.done ? "size-5 text-[var(--color-success)]" : "size-5 text-[var(--color-text-light)] opacity-50"} />}
            title={i.label}
            subtitle={i.done ? "Done" : i.note}
          />
        ))}
      </List>
    </Card>
  );
}

/** A case: its details, past sessions and the next step; editing the details; recording a session. */
export default function SessionScreen() {
  const page = useSessionPage();
  const { sessionData: healingCase, healingCaseId, approvedEdit, sessionForm, detailSteps } = page;

  if (page.isLocked) {
    return (
      <Page width="narrow">
        <EmptyState
          icon={<Lock />}
          title="This case is locked"
          description="Start it from the patient list. Starting a case uses 1 credit."
          actions={<LinkButton to="/patients" intent="primary">Back to patients</LinkButton>}
        />
      </Page>
    );
  }

  if (!healingCase || !healingCaseId) {
    return (
      <Page>
        <Stack gap="md" aria-busy="true" aria-label="Loading case">
          <Skeleton className="h-16 w-full rounded-2xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </Stack>
      </Page>
    );
  }

  const protocols = page.reconstructSelectedProtocols(healingCase.healingDetails?.protocolName || "", healingCase.healingDetails?.protocols);

  if (page.editingSession) {
    return (
      <Page>
        <CaseHeader healingCase={healingCase} title={`Edit session ${page.editingSession.sessionNumber ?? ""}`.trim()} />
        <Card padding="md">
          <HealingSessionWizard caseId={healingCaseId} symptoms={healingCase.symptoms} onClose={page.closeSessionEdit} session={page.editingSession} />
        </Card>
      </Page>
    );
  }

  if (page.currentStep === 1) {
    return (
      <Page>
        <CaseHeader healingCase={healingCase} title="New session" />
        <ProtocolsCard protocols={protocols} />
        <Card padding="md">
          <HealingSessionWizard
            caseId={healingCaseId}
            symptoms={healingCase.symptoms}
            onClose={page.goToPreviousStep}
            suggestedSessionNumber={page.suggestedSessionNumber}
            protocolIds={protocols.filter((p) => !isLegacyProtocol(p)).map((p) => p.id)}
          />
        </Card>
      </Page>
    );
  }

  if (!page.isEdit) {
    const closeCase = () =>
      approvedEdit.guard(() =>
        page.navigate(`/cases/${healingCaseId}/close`, { state: { patient: { ...page.selectedPatient, healingCaseId } } })
      );
    return (
      <Page>
        <CaseHeader healingCase={healingCase} />
        <SessionDialogs dialogs={page.dialogs} />
        <SplitLayout
          asideLabel="Next step"
          aside={
            <NextStepCard
              nextLabel={page.nextLabel}
              onNext={page.handleNextAction}
              onComplete={page.canComplete ? closeCase : undefined}
              onGeneratePdf={page.canGeneratePdf ? page.generatePdf : undefined}
              generatingPdf={page.generatingPdf}
              onEditClosure={page.canEditClosure ? closeCase : undefined}
            />
          }
        >
          <CaseDetailsCard healingCase={healingCase} protocols={protocols} onEdit={page.editCase} />
          <PastSessionsCard
            sessions={healingCase.healingSession ?? []}
            onEdit={page.editSession}
            onDelete={healingCase.status === "CLOSED" ? undefined : page.removeSession}
          />
        </SplitLayout>
        {approvedEdit.dialog}
      </Page>
    );
  }

  return (
    <Page>
      <CaseHeader healingCase={healingCase} title={healingCase.status === "DRAFT" ? "New case" : "Edit case details"} />
      <sessionForm.Subscribe selector={(state) => state.values}>
        {(values) => (
          <SplitLayout asideLabel="Before you continue" aside={<ChecklistCard values={values} />}>
            <Form aria-label="Case details" onSubmit={() => void page.submitDetails()}>
              <Card padding="lg">
                <CaseSheetSteps
                  form={sessionForm}
                  schema={page.schema}
                  step={detailSteps.step}
                  onSelect={detailSteps.goTo}
                  patternCheck={detailSteps.patternCheck}
                />
              </Card>
              <FormActions>
                <Button intent="ghost" onClick={healingCase.status === "DRAFT" ? () => page.navigate("/patients") : page.handleCancel}>
                  Cancel
                </Button>
                <CaseSheetStepButtons
                  step={detailSteps.step}
                  onSelect={detailSteps.goTo}
                  submit={
                    <Button
                      type="submit"
                      intent="primary"
                      loading={page.isSubmitting}
                      aria-disabled={Object.keys(sessionStep0Errors(values)).length > 0 || undefined}
                    >
                      Save
                    </Button>
                  }
                />
              </FormActions>
            </Form>
          </SplitLayout>
        )}
      </sessionForm.Subscribe>
    </Page>
  );
}
