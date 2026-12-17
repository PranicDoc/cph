import { Users } from "lucide-react";
import type { ComputedPatient } from "@/context/PatientContext";
import type { CaseReviewStatusResponse } from "@/types/review";
import { Button, EmptyState, ResponsiveTable, Text, type TableColumn } from "@/ui-new/ds";
import { CaseStatusPill } from "../../shared/CaseStatusPill";
import { PatientRowActions } from "./PatientRowActions";
import type { PatientCaseActions } from "./usePatientCaseActions";

const formatDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString() : null);
/** "12 Dec", as the phone list shows the latest case. */
const shortDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : null);

function PatientName({ patient }: { patient: ComputedPatient }) {
  return (
    <Text as="span" weight="medium" truncate>
      {patient.fullName}
    </Text>
  );
}

/** Patient ID and latest case date, the line under the name on a phone card. */
function PhoneSummary({ patient }: { patient: ComputedPatient }) {
  const caseDate = shortDate(patient.caseDate);
  return (
    <>
      {patient.patientCode && (
        <Text as="span" size="sm" numeric weight="medium">
          {patient.patientCode}
        </Text>
      )}
      {patient.patientCode && " · "}
      {caseDate ? `Last case ${caseDate}` : "No case yet"}
    </>
  );
}

function Muted({ children }: { children?: string | null }) {
  return children ? (
    <Text as="span" size="sm">
      {children}
    </Text>
  ) : (
    <Text as="span" size="sm" tone="muted">
      —
    </Text>
  );
}

const columns: TableColumn<ComputedPatient>[] = [
  { id: "name", header: "Patient", width: "26%", phone: "title", cell: (p) => <PatientName patient={p} />, sortValue: (p) => p.fullName },
  {
    id: "code",
    header: "Patient ID",
    width: "12%",
    phone: "subtitle",
    cell: (p) => (
      <Text as="span" size="sm" numeric tone="muted">
        {p.patientCode ?? "—"}
      </Text>
    ),
    phoneCell: (p) => <PhoneSummary patient={p} />,
  },
  { id: "dob", phone: "hidden", header: "Born", width: "11%", cell: (p) => <Muted>{p.dob}</Muted> },
  { id: "gender", phone: "hidden", header: "Gender", width: "9%", cell: (p) => <Muted>{p.gender}</Muted> },
  { id: "contact", phone: "hidden", header: "Phone", width: "13%", cell: (p) => <Muted>{p.contact}</Muted> },
  { id: "caseDate", header: "Latest case", width: "12%", phone: "hidden", cell: (p) => <Muted>{formatDate(p.caseDate)}</Muted> },
  { id: "status", header: "Status", width: "10%", phone: "trailing", cell: (p) => <CaseStatusPill status={p.status} /> },
];

/** The patient directory list: a table on desktop, cards on phones. */
export function PatientsTable({
  patients,
  loading,
  actions,
  reviews,
  filtered,
  onClearFilters,
}: {
  patients: ComputedPatient[];
  loading: boolean;
  actions: PatientCaseActions;
  reviews?: Record<string, CaseReviewStatusResponse>;
  /** True when a search or filter is narrowing the list, so the empty state can offer to clear it. */
  filtered: boolean;
  onClearFilters: () => void;
}) {
  return (
    <ResponsiveTable<ComputedPatient>
      label="Patients"
      columns={columns}
      rows={patients}
      rowKey={(p) => p.id}
      loading={loading}
      onRowSelect={actions.open}
      rowSelectLabel={(p) => `Open ${p.fullName}`}
      phoneLayout="list"
      rowActions={(p) => <PatientRowActions patient={p} actions={actions} review={p.healingCaseId ? reviews?.[p.healingCaseId] : undefined} />}
      empty={
        filtered ? (
          <EmptyState
            icon={<Users />}
            title="No patients match"
            description="Try another name or number, or clear the filters."
            actions={
              <Button intent="secondary" onClick={onClearFilters}>
                Clear search and filters
              </Button>
            }
          />
        ) : (
          <EmptyState icon={<Users />} title="No patients yet" description="Patients you register, or who register with your link, appear here." />
        )
      }
    />
  );
}
