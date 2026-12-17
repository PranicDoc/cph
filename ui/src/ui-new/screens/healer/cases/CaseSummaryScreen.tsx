import { ArrowLeft, CalendarDays, FileText, Package, Sparkles, Stethoscope, User } from "lucide-react";
import { useParams } from "react-router-dom";
import { BmiValue, ChiefComplaintsView, HistoriesView, PresentingIllnessView } from "@/components/caseSheet/CaseSheetViews";
import { useCaseSummary } from "@/hooks/useCaseSummary";
import { heightWeightText } from "@/lib/chiefComplaints";
import { exerciseLabels } from "@/lib/exercise";
import {
  LabFindingsList,
  formatDate,
  formatTime,
  yesNo,
  type CaseMedication,
  type CaseSummaryData,
  type ChakraReading,
  type ChakraScan,
  type HealingSession,
} from "@/pages/CaseSummary";
import {
  Banner,
  Card,
  DisclosureList,
  Grid,
  Inline,
  KeyValueList,
  LinkButton,
  Page,
  PageHeader,
  ResponsiveTable,
  Skeleton,
  SplitLayout,
  Stack,
  StatusPill,
  Surface,
  Tag,
  Text,
  type TableColumn,
} from "@/ui-new/ds";

const dash = (v?: string | null) => v || "—";
const when = (m: CaseMedication) =>
  [m.morningDose && "Morning", m.afternoonDose && "Afternoon", m.nightDose && "Night"].filter(Boolean).join(", ") || "—";
const withDetail = (flag: boolean | undefined, detail?: string) => `${yesNo(flag)}${flag && detail ? `: ${detail}` : ""}`;

const readingColumns: TableColumn<ChakraReading>[] = [
  { id: "chakra", header: "Chakra", cell: (r) => r.chakraName, phone: "title" },
  { id: "energy", header: "Energy", cell: (r) => dash(r.energyLevel), phone: "detail" },
  { id: "activation", header: "Activation", cell: (r) => dash(r.activationLevel), phone: "detail" },
];

const medicationColumns: TableColumn<CaseMedication>[] = [
  { id: "name", header: "Medicine", cell: (m) => m.medicationName, phone: "title" },
  { id: "dosage", header: "Dosage", cell: (m) => dash(m.dosage), phone: "subtitle" },
  { id: "when", header: "When", cell: when, phone: "detail" },
  { id: "notes", header: "Notes", cell: (m) => dash(m.notes), phone: "detail" },
];

function ScanBlock({ title, scan }: { title: string; scan?: ChakraScan }) {
  return (
    <Stack gap="xs">
      <Text size="sm" weight="semibold" tone="muted">{title}</Text>
      {scan && scan.readings.length > 0 ? (
        <ResponsiveTable label={title} columns={readingColumns} rows={scan.readings} rowKey={(r) => r.id} />
      ) : (
        <Text size="sm" tone="muted">Not recorded</Text>
      )}
    </Stack>
  );
}

function SessionDetails({ session, data }: { session: HealingSession; data: CaseSummaryData }) {
  const pre = session.scans.find((s) => s.scanType === "PRE");
  const post = session.scans.find((s) => s.scanType === "POST");
  return (
    <Stack gap="md">
      <Grid columns={2}>
        <ScanBlock title={`Session ${session.sessionNumber}, pre scan`} scan={pre} />
        <ScanBlock title={`Session ${session.sessionNumber}, post scan`} scan={post} />
      </Grid>
      {session.symptomFeedbacks.length > 0 && (
        <Stack gap="xs">
          <Text size="sm" weight="semibold" tone="muted">Symptom ratings</Text>
          <Inline gap="xs">
            {session.symptomFeedbacks.map((sf) => (
              <Tag key={sf.id} tone="brand">
                {data.symptoms.find((s) => s.id === sf.caseSymptomId)?.symptomName ?? "Symptom"}: {sf.rating}/10
              </Tag>
            ))}
          </Inline>
        </Stack>
      )}
      {session.qualitativeFeedbacks.map((qf) => (
        <Surface key={qf.id} material="inset" padding="md">
          <Stack gap="xs">
            <Inline gap="sm">
              <StatusPill tone={qf.feedbackType === "FINAL" ? "success" : "info"}>
                {qf.feedbackType === "FINAL" ? "Final feedback" : "Interim feedback"}
              </StatusPill>
              {qf.healingDate && <Text as="span" size="sm" tone="muted">for healing on {formatDate(qf.healingDate)}</Text>}
            </Inline>
            {qf.feedbackText && <Text>{qf.feedbackText}</Text>}
            {qf.patientRemarks && <Text size="sm" tone="muted">Patient: {qf.patientRemarks}</Text>}
          </Stack>
        </Surface>
      ))}
    </Stack>
  );
}

function StatusCard({ data }: { data: CaseSummaryData }) {
  const closed = !!data.closure?.closureDate;
  return (
    <Card title="Case status" titleLevel={2} padding="md" actions={<StatusPill tone={closed ? "neutral" : "success"}>{closed ? "Closed" : "Open"}</StatusPill>}>
      <KeyValueList
        items={[
          { key: "opened", label: "Opened", value: formatDate(data.declarationDate ?? data.caseCreatedAt) },
          { key: "closed", label: "Closed", value: formatDate(data.closure?.closureDate) },
          { key: "count", label: "Total healings", value: data.closure?.healingCount ?? data.sessions.length },
          { key: "continued", label: "Healing continued", value: yesNo(data.closure?.isHealingContinued) },
        ]}
      />
    </Card>
  );
}

function ClosureCard({ data }: { data: CaseSummaryData }) {
  if (!data.closure) return null;
  return (
    <Card title="Case closure" titleLevel={2} padding="md">
      <KeyValueList
        columns={1}
        items={[
          { key: "last", label: "Last feedback", value: formatDate(data.closure.lastFeedbackDate) },
          ...(data.closure.additionalComments ? [{ key: "comments", label: "Additional comments", value: data.closure.additionalComments }] : []),
        ]}
      />
    </Card>
  );
}

/** A closed case read end to end: patient, case, history at the start, symptoms, medicines and every session. */
export default function CaseSummaryScreen() {
  const { healingCaseId } = useParams<{ healingCaseId: string }>();
  const { data, isLoading, isError } = useCaseSummary(healingCaseId);
  const back = <LinkButton to="/patients" intent="link" icon={<ArrowLeft />}>Patients</LinkButton>;

  if (isLoading) {
    return (
      <Page>
        <Stack gap="md" aria-busy="true" aria-label="Loading case summary">
          <Skeleton className="h-12 w-64 rounded-xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
        </Stack>
      </Page>
    );
  }

  if (isError || !data) {
    return (
      <Page width="default">
        <PageHeader eyebrow={back} title="Case summary" />
        <Banner tone="danger" title="Could not load the case summary">
          Check your connection and open the case again.
        </Banner>
      </Page>
    );
  }

  const name = `${data.patientFirstName} ${data.patientLastName}`.trim();
  const snap = data.medicalSnapshot;
  const sessions = [...data.sessions].sort((a, b) => b.sessionNumber - a.sessionNumber);
  const pages = [
    data.basicBookPg && `Basic book p. ${data.basicBookPg}`,
    data.advancedBookPg && `Advanced book p. ${data.advancedBookPg}`,
    data.psychotherapyPg && `Psychotherapy p. ${data.psychotherapyPg}`,
  ].filter(Boolean) as string[];
  const exercise = snap ? exerciseLabels(snap.exercise) : [];

  return (
    <Page>
      <PageHeader
        eyebrow={back}
        title="Case summary"
        description={[
          name,
          `Opened ${formatDate(data.declarationDate ?? data.caseCreatedAt)}`,
          data.closure?.closureDate && `Closed ${formatDate(data.closure.closureDate)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      />
      <SplitLayout
        asideLabel="Case status"
        aside={
          <>
            <StatusCard data={data} />
            <ClosureCard data={data} />
          </>
        }
      >
        <Card title="Patient information" icon={<User />} titleLevel={2}>
          <KeyValueList
            items={[
              { key: "name", label: "Full name", value: name },
              { key: "dob", label: "Date of birth", value: formatDate(data.dob) },
              { key: "gender", label: "Gender", value: dash(data.gender) },
              { key: "marital", label: "Marital status", value: dash(data.maritalStatus) },
              { key: "contact", label: "Contact", value: dash(data.contact) },
              { key: "occupation", label: "Occupation", value: dash(data.occupation) },
            ]}
          />
        </Card>

        <Card title="Case details" icon={<FileText />} titleLevel={2}>
          <Stack gap="lg">
            <KeyValueList
              columns={1}
              items={[
                { key: "complaints", label: "Medical diagnosis", value: <ChiefComplaintsView complaints={data.chiefComplaints} /> },
                { key: "illness", label: "Presenting illness", value: <PresentingIllnessView complaints={data.chiefComplaints} /> },
              ]}
            />
            <KeyValueList
              items={[
                { key: "complementary", label: "Complementary treatments", value: withDetail(data.complementaryTreatments, data.complementaryDetails) },
                { key: "infectious", label: "Infectious illness", value: withDetail(data.infectiousIllness, data.infectiousDetails) },
              ]}
            />
            {(pages.length > 0 || (data.labFindings?.length ?? 0) > 0) && (
              <KeyValueList
                columns={1}
                items={[
                  ...(pages.length
                    ? [{ key: "pages", label: "Book pages", value: <Inline gap="xs">{pages.map((p) => <Tag key={p} tone="neutral">{p}</Tag>)}</Inline> }]
                    : []),
                  ...(data.labFindings?.length ? [{ key: "labs", label: "Lab findings", value: <LabFindingsList keys={data.labFindings} /> }] : []),
                ]}
              />
            )}
          </Stack>
        </Card>

        {snap && (
          <Card title="Medical history at case start" icon={<Sparkles />} titleLevel={2}>
            <Stack gap="lg">
              <KeyValueList
                items={[
                  { key: "health", label: "General health", value: dash(snap.generalHealth) },
                  { key: "hw", label: "Height, weight", value: heightWeightText(snap.heightCm, snap.weightKg) },
                  { key: "bmi", label: "BMI", value: <BmiValue bmi={snap.bmi} category={snap.bmiCategory} /> },
                  { key: "diet", label: "Diet", value: dash(snap.diet) },
                  {
                    key: "exercise",
                    label: "Exercise",
                    value: `${exercise.join(", ") || (snap.exercise ? "None" : "—")}${exercise.length && snap.exerciseFrequency ? `, ${snap.exerciseFrequency}` : ""}`,
                  },
                  { key: "bp", label: "Hypertension", value: yesNo(snap.hypertension) },
                  { key: "gi", label: "GI issues", value: yesNo(snap.giIssues) },
                  { key: "stress", label: "Stress or anxiety", value: yesNo(snap.stressDepressionAnxiety) },
                  { key: "pregnant", label: "Pregnant", value: yesNo(snap.pregnant) },
                  { key: "cancer", label: "Cancer", value: withDetail(snap.cancer, snap.cancerLocation) },
                ]}
              />
              <KeyValueList
                columns={1}
                items={[
                  ...(snap.cancer && snap.cancerDetails ? [{ key: "cancerDetails", label: "Cancer details", value: snap.cancerDetails }] : []),
                  ...(snap.additionalNotes ? [{ key: "notes", label: "Additional notes", value: snap.additionalNotes }] : []),
                  { key: "histories", label: "Histories", value: <HistoriesView snapshot={snap} /> },
                ]}
              />
            </Stack>
          </Card>
        )}

        {data.symptoms.length > 0 && (
          <Card title="Symptoms" icon={<Stethoscope />} titleLevel={2}>
            <Inline gap="xs">
              {data.symptoms.map((s) => (
                <Tag key={s.id} tone={s.resolved ? "success" : "brand"}>
                  {s.symptomName}
                  {s.resolved ? ", resolved" : ""}
                </Tag>
              ))}
            </Inline>
          </Card>
        )}

        {data.medications.length > 0 && (
          <Card title="Medications" icon={<Package />} titleLevel={2}>
            <ResponsiveTable label="Medications" columns={medicationColumns} rows={data.medications} rowKey={(m) => m.id} />
          </Card>
        )}

        {sessions.length > 0 && (
          <Card title={`Sessions (${sessions.length})`} icon={<CalendarDays />} titleLevel={2}>
            <DisclosureList
              label="Sessions"
              items={sessions.map((s) => ({
                id: s.id,
                title: `Session ${s.sessionNumber}`,
                subtitle: `${formatDate(s.sessionDate)}${s.startTime ? `, ${formatTime(s.startTime)} to ${formatTime(s.endTime)}` : ""}${s.status === "COMPLETED" ? " · Completed" : ` · ${s.status}`}`,
                content: <SessionDetails session={s} data={data} />,
              }))}
            />
          </Card>
        )}
      </SplitLayout>
    </Page>
  );
}
