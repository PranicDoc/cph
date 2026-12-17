import type { ReactNode } from "react";
import { CircleCheck, ClipboardList, HeartPulse, Signature, UserRound } from "lucide-react";
import { STEP_TITLES, useRegistration, type StepName } from "@/hooks/useRegistration";
import PatientHealthStep from "@/pages/PatientHealthStep";
import {
  consentDeclarationSchema,
  patientDemographicsSchema,
  patientMedicalHistorySchema,
} from "@/pages/schemas/RegistrationSchemas";
import { Button, Card, EmptyState, Form, FormActions, Page, PageHeader, PublicFrame, Stack, StepProgress, Surface } from "@/ui-new/ds";
import { SchemaForm } from "../../shared/SchemaForm";

const STEP_ICONS: Record<StepName, ReactNode> = {
  details: <UserRound />,
  history: <ClipboardList />,
  health: <HeartPulse />,
  consent: <Signature />,
  done: <CircleCheck />,
};

type Registration = ReturnType<typeof useRegistration>;
/* eslint-disable @typescript-eslint/no-explicit-any -- each step owns a differently shaped form */
type AnyForm = any;

/** One step's form: its fields in a card and the step's buttons. */
function StepForm({
  reg,
  form,
  schema,
  label,
  back,
  backLabel = "Back",
  submitLabel = "Save and continue",
}: {
  reg: Registration;
  form: AnyForm;
  schema: Parameters<typeof SchemaForm>[0]["schema"];
  label: string;
  back: () => void;
  backLabel?: string;
  submitLabel?: string;
}) {
  return (
    <Form onSubmit={form.handleSubmit} aria-label={label}>
      <Card title={label} icon={STEP_ICONS[reg.step]}>
        <SchemaForm form={form} schema={schema} />
      </Card>
      <FormActions>
        <Button intent="ghost" onClick={back}>
          {backLabel}
        </Button>
        <form.Subscribe selector={(s: any) => s.isSubmitting}>
          {(submitting: boolean) => (
            <Button type="submit" loading={submitting || reg.isSubmitting}>
              {submitLabel}
            </Button>
          )}
        </form.Subscribe>
      </FormActions>
    </Form>
  );
}

function Steps({ reg }: { reg: Registration }) {
  return (
    <>
      {reg.step === "details" && (
        <StepForm
          reg={reg}
          form={reg.patientForm}
          schema={patientDemographicsSchema}
          label={STEP_TITLES.details}
          back={reg.cancel}
          backLabel="Cancel"
        />
      )}
      {reg.step === "history" && (
        <StepForm reg={reg} form={reg.historyForm} schema={patientMedicalHistorySchema} label={STEP_TITLES.history} back={() => reg.setStep("details")} />
      )}
      {reg.isSelfRegister && (
        <Surface hidden={reg.step !== "health"}>
          <PatientHealthStep
            // Once the case exists, the earlier answers are saved with it and can no longer change.
            onBack={reg.createdCaseId ? undefined : () => reg.setStep("history")}
            onContinue={(value) => {
              reg.setHealth(value);
              reg.setStep("consent");
            }}
          />
        </Surface>
      )}
      {reg.step === "consent" && (
        <StepForm
          reg={reg}
          form={reg.consentForm}
          schema={consentDeclarationSchema(reg.patientFullName, { onBehalf: !reg.isSelfRegister })}
          label={STEP_TITLES.consent}
          back={() => reg.setStep(reg.isSelfRegister ? "health" : "history")}
          submitLabel={reg.isSelfRegister ? "Complete registration" : "Sign and register"}
        />
      )}
      {reg.step === "done" && (
        <Surface>
          <EmptyState
            icon={<CircleCheck />}
            title="Registration complete"
            description={
              reg.isSelfRegister
                ? "Thank you for registering. Your healer will review your health details before the session."
                : "The patient's details, medical history and signed declaration are saved."
            }
            actions={!reg.isSelfRegister && <Button intent="primary" onClick={reg.startAnother}>Register another patient</Button>}
          />
        </Surface>
      )}
    </>
  );
}

/** New patient registration, by the healer in the app or by the patient from a link. */
export default function RegistrationScreen() {
  const reg = useRegistration();
  const content = (
    <Page width="default">
      <PageHeader
        title={reg.isSelfRegister ? "Register with your healer" : "New patient"}
        description={reg.isSelfRegister ? "Your details stay with your healer." : "Details, medical history and the signed declaration."}
      />
      <Stack gap="md">
        <StepProgress steps={reg.steps.map((s) => STEP_TITLES[s])} current={reg.stepNumber - 1} />
        <Steps reg={reg} />
      </Stack>
    </Page>
  );
  return reg.isSelfRegister ? <PublicFrame>{content}</PublicFrame> : content;
}
