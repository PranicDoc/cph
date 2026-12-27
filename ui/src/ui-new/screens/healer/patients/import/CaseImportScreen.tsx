import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, FileSearch, HeartPulse, User } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { useProtocols } from "@/hooks/admin/useMasterData";
import { useCaseImport, useConfirmCaseImport, useCorrectCaseImport } from "@/hooks/useCaseImports";
import { failureText, protocolsIn, SECTIONS, toCheck, withEdits, type CaseImportDetail, type FieldInfo, type Step } from "@/lib/caseImport";
import { extractDetail } from "@/lib/utils";
import { ActionBar, Banner, Button, Card, EmptyState, Grid, LinkButton, Page, PageHeader, Skeleton, Stack, StepProgress } from "@/ui-new/ds";
import { CaseStep } from "./CaseStep";
import { SaveStep, type PatientChoice } from "./SaveStep";
import { SessionsStep } from "./SessionsStep";
import { ValueField, type SheetValues } from "./ValueField";

const STEPS: { step: Step; name: string }[] = [
  { step: "patient", name: "Patient" },
  { step: "case", name: "Case" },
  { step: "sessions", name: "Healings" },
  { step: "closing", name: "Closing" },
  { step: "save", name: "Save" },
];

function Fields({ sheet, fields }: { sheet: SheetValues; fields: Record<string, FieldInfo> }) {
  return (
    <Grid minColumn="md">
      {Object.entries(fields).map(([field, info]) => (
        <ValueField key={field} sheet={sheet} field={field} info={info} />
      ))}
    </Grid>
  );
}

/** The five steps from what was read to a saved case. Changes are kept whenever the healer moves on. */
function CheckImport({ detail, onSaved }: { detail: CaseImportDetail; onSaved: (caseId: string) => void }) {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("patient");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const correct = useCorrectCaseImport(detail.id);
  const confirm = useConfirmCaseImport(detail.id);
  const { data: catalog } = useProtocols("PROTOCOL");

  const values = useMemo(() => withEdits(detail.values, edits), [detail.values, edits]);
  const sheet: SheetValues = {
    values,
    pageImages: detail.pageImages,
    set: (field, value) => setEdits((before) => ({ ...before, [field]: value })),
  };

  // The app's own PDFs print the picked protocols above the healing details: pick them again, once.
  const details = values.get("case.details")?.value;
  const needsProtocols = !values.has("case.protocols");
  useEffect(() => {
    if (!catalog || !needsProtocols) return;
    const found = protocolsIn(details ?? "", catalog);
    if (found.ids.length > 0) {
      setEdits((before) => ({ ...before, "case.protocols": found.ids.join(","), "case.details": found.rest }));
    }
  }, [catalog, needsProtocols, details]);

  /** Sends the changes to the server; false when that failed, and they stay on the screen. */
  const keep = async () => {
    if (Object.keys(edits).length === 0) return true;
    try {
      await correct.mutateAsync(edits);
      setEdits({});
      return true;
    } catch (e) {
      toast.error(extractDetail(e) || "Could not keep your changes. Check your connection and try again.", { duration: 6000 });
      return false;
    }
  };
  const open = async (next: Step) => {
    if (!(await keep())) return;
    setError(null);
    setStep(next);
    window.scrollTo({ top: 0 });
  };
  const save = async (choice: PatientChoice) => {
    if (!(await keep())) return;
    setError(null);
    confirm.mutate(choice, {
      onSuccess: (saved) => onSaved(saved.caseId),
      onError: (e) => {
        setError(extractDetail(e) || "The case could not be saved. Please try again.");
        window.scrollTo({ top: 0 });
      },
    });
  };

  const position = STEPS.findIndex((s) => s.step === step);
  const before = STEPS[position - 1];
  const after = STEPS[position + 1];
  const left = toCheck(values, step).length;
  const age = values.get("patient.age")?.value;
  const total = values.get("closing.total")?.value;
  const patientFields: Record<string, FieldInfo> = SECTIONS.patient;

  return (
    <Stack gap="md">
      <StepProgress steps={STEPS.map((s) => s.name)} current={position} />
      {step === "patient" && (
        <>
          <Card title="Patient" icon={<User />} description={age ? `The sheet says the age is ${age}. It has no date of birth, so add it if you know it.` : undefined}>
            <Fields sheet={sheet} fields={patientFields} />
          </Card>
          <Card title="Medical history" icon={<HeartPulse />}>
            <Fields sheet={sheet} fields={SECTIONS.history} />
          </Card>
        </>
      )}
      {step === "case" && <CaseStep sheet={sheet} />}
      {step === "sessions" && <SessionsStep sheet={sheet} />}
      {step === "closing" && (
        <Card title="Closing" description={total ? `The sheet says ${total} healings in total.` : undefined}>
          <Fields sheet={sheet} fields={SECTIONS.closing} />
        </Card>
      )}
      {step === "save" && (
        <SaveStep detail={detail} sheet={sheet} saving={confirm.isPending || correct.isPending} error={error} onOpen={open} onSave={save} />
      )}
      <ActionBar note={left > 0 ? (left === 1 ? "1 value to check in this step" : `${left} values to check in this step`) : undefined}>
        <Button intent="ghost" disabled={correct.isPending} onClick={async () => (await keep()) && navigate("/case-imports")}>
          Finish later
        </Button>
        {before && (
          <Button disabled={correct.isPending} onClick={() => open(before.step)}>
            Back
          </Button>
        )}
        {after && (
          <Button intent="primary" loading={correct.isPending} trailingIcon={<ArrowRight />} onClick={() => open(after.step)}>
            Next: {after.name}
          </Button>
        )}
      </ActionBar>
    </Stack>
  );
}

/** Check what was read from an old healing sheet, then save it as a patient and a case. */
export default function CaseImportScreen() {
  const { importId } = useParams();
  const { data, isLoading, isError } = useCaseImport(importId);
  const [savedCase, setSavedCase] = useState<string | null>(null);
  const caseId = savedCase ?? data?.caseId;

  return (
    <Page width="default">
      <PageHeader
        eyebrow={<LinkButton to="/case-imports" intent="link" icon={<ArrowLeft />}>Old case imports</LinkButton>}
        title="Import an old case"
        description={!caseId && data?.status === "READY" ? "Compare each value with the piece of the sheet under it, and correct what is wrong." : undefined}
      />
      {isError ? (
        <Banner tone="danger" title="Could not load this import">
          It may have been removed. Go back to your imports and try again.
        </Banner>
      ) : isLoading || !data ? (
        <Stack gap="sm" aria-busy="true" aria-label="Loading the import">
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-60 w-full rounded-2xl" />
        </Stack>
      ) : caseId ? (
        <EmptyState
          icon={<CheckCircle2 />}
          title="The case is saved"
          description="You can open it like any other case."
          actions={
            <>
              <LinkButton to={`/cases/${caseId}/summary`} intent="primary">Open the case</LinkButton>
              <LinkButton to="/patients">Back to patients</LinkButton>
            </>
          }
        />
      ) : data.status === "READY" ? (
        <CheckImport key={data.id} detail={data} onSaved={setSavedCase} />
      ) : data.status === "FAILED" ? (
        <Banner tone="danger" title="This PDF can't be imported">
          {failureText(data.failureReason)}
        </Banner>
      ) : (
        <EmptyState icon={<FileSearch />} title="Reading the sheet" description="This page changes by itself when the values are ready to check." />
      )}
    </Page>
  );
}
