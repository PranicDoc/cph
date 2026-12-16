import { useParams } from "react-router-dom";
import { DynamicFormEngine } from "../components/DynamicFormEngine";
import { Button } from "@/components/ui/button";
import { useUiVersion } from "../ui-version";
import {
  usePatientEditData,
  usePatientEditForm,
  type DeclarationDateDetails,
  type MedicalHistoryDetails,
  type PatientDetails,
} from "../hooks/usePatientEdit";

export type { DeclarationDateDetails, MedicalHistoryDetails, PatientDetails };

function PatientEditForm({
  patient,
  history,
  declaration,
}: {
  patient: PatientDetails;
  history: MedicalHistoryDetails | null;
  declaration: DeclarationDateDetails | null;
}) {
  const { isNewView } = useUiVersion();
  const { form, schema, approvedEdit, submit, cancel } = usePatientEditForm({ patient, history, declaration });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        submit();
      }}
      className="space-y-6"
    >
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-text">Medical history</h2>
        <DynamicFormEngine form={form} schema={schema} />
      </section>

      <div className={`flex justify-end gap-4 pt-6 border-t border-border mt-8${isNewView ? " hl-actions" : ""}`}>
        <Button
          type="button"
          variant="outline"
          onClick={cancel}
          className="px-6 py-2.5 h-auto border-2 text-text"
        >
          Cancel
        </Button>
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <Button type="submit" disabled={isSubmitting} className="px-6 py-2.5 h-auto">
              {isSubmitting ? "Saving…" : "Save changes"}
            </Button>
          )}
        </form.Subscribe>
      </div>
      {approvedEdit.dialog}
    </form>
  );
}

export default function PatientEdit() {
  const { id } = useParams();
  const { isNewView } = useUiVersion();
  const { patient, isLoading, isError, history, declaration, detailsLoading } = usePatientEditData(id);

  return (
    <div className={isNewView ? "hlx" : "space-y-6"}>
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-text">Edit medical history</h1>
      </div>
      <div className="bg-card border border-border rounded-xl p-6 shadow-sm space-y-6">
        {(isLoading || (!!patient && detailsLoading)) && <p className="text-text-light">Loading patient…</p>}
        {isError && <p className="text-red-500">Could not load this patient.</p>}
        {patient && !detailsLoading && (
          <PatientEditForm
            key={patient.id}
            patient={patient}
            history={history ?? null}
            declaration={declaration ?? null}
          />
        )}
      </div>
    </div>
  );
}
