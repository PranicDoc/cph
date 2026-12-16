import { ArrowLeft, HeartPulse } from "lucide-react";
import { useParams } from "react-router-dom";
import {
  usePatientEditData,
  usePatientEditForm,
  type DeclarationDateDetails,
  type MedicalHistoryDetails,
  type PatientDetails,
} from "@/hooks/usePatientEdit";
import { Banner, Button, Card, EmptyState, Form, FormActions, LinkButton, Page, PageHeader, PersonAvatar, Skeleton, Stack } from "@/ui-new/ds";
import { SchemaForm } from "../../shared/SchemaForm";

function HistoryForm(props: { patient: PatientDetails; history: MedicalHistoryDetails | null; declaration: DeclarationDateDetails | null }) {
  const { form, schema, approvedEdit, submit, cancel } = usePatientEditForm(props);
  return (
    <Form onSubmit={submit} aria-label="Medical history">
      <Card title="Medical history" icon={<HeartPulse />} description="Saved to every case of this patient.">
        <SchemaForm form={form} schema={schema} />
      </Card>
      <FormActions>
        <Button intent="ghost" onClick={cancel}>
          Cancel
        </Button>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Button type="submit" loading={submitting}>
              Save changes
            </Button>
          )}
        </form.Subscribe>
      </FormActions>
      {approvedEdit.dialog}
    </Form>
  );
}

/** Edit a patient's medical history and, while it can change, the declaration date. */
export default function PatientEditScreen() {
  const { id } = useParams();
  const { patient, isLoading, isError, history, declaration, detailsLoading } = usePatientEditData(id);
  const name = patient ? `${patient.firstName} ${patient.lastName}`.trim() : "";

  return (
    <Page width="default">
      <PageHeader
        eyebrow={<LinkButton to="/patients" intent="link" icon={<ArrowLeft />}>Patients</LinkButton>}
        title="Edit medical history"
        meta={patient && <PersonAvatar name={name} size="sm" />}
        description={name || undefined}
      />
      {isError ? (
        <Banner tone="danger" title="Could not load this patient">
          Check your connection and open the patient again.
        </Banner>
      ) : isLoading || (patient && detailsLoading) ? (
        <Stack gap="sm" aria-busy="true" aria-label="Loading patient">
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
        </Stack>
      ) : patient ? (
        <HistoryForm key={patient.id} patient={patient} history={history ?? null} declaration={declaration ?? null} />
      ) : (
        <EmptyState title="Patient not found" actions={<LinkButton to="/patients">Back to patients</LinkButton>} />
      )}
    </Page>
  );
}
