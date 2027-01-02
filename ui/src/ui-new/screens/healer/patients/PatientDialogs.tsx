import { useState } from "react";
import type { ComputedPatient } from "@/context/PatientContext";
import { CheckboxRow, ConfirmDialog, Stack, Text } from "@/ui-new/ds";

/** Asks before a locked case is started, since starting spends a credit. */
export function StartCaseDialog({
  patient,
  creditsLeft,
  pending,
  onCancel,
  onConfirm,
}: {
  patient: ComputedPatient | null;
  creditsLeft: number | null;
  pending: boolean;
  onCancel: () => void;
  onConfirm: (dontAskAgain: boolean) => void;
}) {
  const [dontAskAgain, setDontAskAgain] = useState(false);
  return (
    <ConfirmDialog
      open={!!patient}
      onOpenChange={(open) => {
        if (!open) {
          setDontAskAgain(false);
          onCancel();
        }
      }}
      title="Start this case?"
      description={
        <Stack as="span" gap="sm">
          <Text as="span" size="sm" tone="muted">
            Starting {patient?.fullName ? `${patient.fullName}'s case` : "this case"} uses 1 credit
            {creditsLeft !== null ? `. You have ${creditsLeft} left.` : "."}
          </Text>
          <CheckboxRow label="Don't show this again" checked={dontAskAgain} onCheckedChange={setDontAskAgain} />
        </Stack>
      }
      confirmLabel="Use 1 credit and start"
      loading={pending}
      onConfirm={() => onConfirm(dontAskAgain)}
    />
  );
}

/** Asks before a patient and all their cases are moved to the trash. */
export function DeletePatientDialog({
  patient,
  pending,
  onCancel,
  onConfirm,
}: {
  patient: ComputedPatient | null;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      open={!!patient}
      onOpenChange={(open) => !open && onCancel()}
      title="Delete this patient?"
      destructive
      description={
        patient && (
          <Stack as="span" gap="sm">
            <Text as="span" size="sm" tone="muted">
              <Text as="strong" size="sm" weight="semibold">
                {patient.firstName} {patient.lastName}
              </Text>{" "}
              ({patient.patientCode ?? "no ID"}) and all of their cases will be removed from your list.
            </Text>
            <Text as="span" size="sm" tone="muted">
              You cannot undo this yourself. If it was a mistake, contact HealingARK support within 45 days with the
              patient ID above and we can restore it. After 45 days the patient and their cases are erased permanently,
              and only the signed consent is kept.
            </Text>
          </Stack>
        )
      }
      confirmLabel="Delete patient"
      loading={pending}
      onConfirm={onConfirm}
    />
  );
}
