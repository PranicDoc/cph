import { useState } from "react";
import { statusAfterSaving, numbersOf, stepOf, toCheck, type CaseImportDetail, type Step } from "@/lib/caseImport";
import { Banner, BulletList, Button, Card, KeyValueList, SelectField, Stack } from "@/ui-new/ds";
import type { SheetValues } from "./ValueField";

const STATUS_TEXT = {
  CLOSED: "Closed",
  CONTINUED: "Continued",
  ACTIVE: "Active, for you to finish",
};
const NEW_PATIENT = "new";

export type PatientChoice = { patientId: string | null; newPatient: boolean };

/** What saving will do, and the choice of patient when the phone number is already known. */
export function SaveStep({
  detail,
  sheet,
  saving,
  error,
  onOpen,
  onSave,
}: {
  detail: CaseImportDetail;
  sheet: SheetValues;
  saving: boolean;
  error: string | null;
  onOpen: (step: Step) => void;
  onSave: (choice: PatientChoice) => void;
}) {
  const [patient, setPatient] = useState("");
  const value = (field: string) => sheet.values.get(field)?.value ?? "";
  const left = toCheck(sheet.values);
  const firstLeft = left.length > 0 ? stepOf(left[0].field) : null;
  const known = detail.samePhone;
  const status = statusAfterSaving(sheet.values);
  const otherPages = value("sheet.otherPages");

  const notes = [
    "The patient gets no message.",
    "Importing and editing this case is free. Adding a new session or making its PDF uses 1 credit, once for the case.",
    "The uploaded PDF is deleted once the case is saved.",
    ...(value("sheet.protocolTable") ? ["The protocol table on the sheet is not brought over."] : []),
    ...(otherPages ? [`${otherPages === "1" ? "1 page that is" : `${otherPages} pages that are`} not part of the sheet, such as lab reports, will not be brought over.`] : []),
  ];

  return (
    <Stack gap="md">
      {error && (
        <Banner tone="danger" title="Not saved yet">
          {error}
        </Banner>
      )}
      {left.length > 0 && (
        <Banner
          tone="warning"
          title={left.length === 1 ? "1 value still needs your check" : `${left.length} values still need your check`}
          actions={firstLeft && <Button size="sm" onClick={() => onOpen(firstLeft)}>Go to the first one</Button>}
        />
      )}
      <Card title="What will be saved">
        <KeyValueList
          items={[
            { label: "Patient", value: `${value("patient.firstName")} ${value("patient.lastName")}`.trim() || "No name yet" },
            { label: "Phone", value: value("patient.contact") || "No phone yet" },
            { label: "Healings", value: String(numbersOf(sheet.values, "session").length) },
            { label: "Case status", value: STATUS_TEXT[status] },
          ]}
        />
        <BulletList items={notes} />
      </Card>
      {known.length > 0 && (
        <Card title="You already have a patient with this phone number">
          <SelectField
            label="Save the case under"
            required
            value={patient}
            onChange={setPatient}
            placeholder="Choose a patient"
            help="Saving under a patient you have keeps their details as they are."
            options={[
              ...known.map((p) => ({ value: p.patientId, label: p.patientCode ? `${p.name} (${p.patientCode})` : p.name })),
              { value: NEW_PATIENT, label: "A new patient" },
            ]}
          />
        </Card>
      )}
      <Button
        intent="primary"
        size="lg"
        loading={saving}
        disabled={left.length > 0 || (known.length > 0 && !patient)}
        onClick={() => onSave({ patientId: patient && patient !== NEW_PATIENT ? patient : null, newPatient: patient === NEW_PATIENT })}
      >
        Save case
      </Button>
    </Stack>
  );
}
