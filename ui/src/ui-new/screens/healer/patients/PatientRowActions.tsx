import { BookText, CircleCheck, ClipboardList, CreditCard, Eye, MessageSquareText, Pencil, Play, Send, Trash2 } from "lucide-react";
import type { ComputedPatient } from "@/context/PatientContext";
import type { CaseReviewStatusResponse } from "@/types/review";
import { ActionMenu, Inline, type ActionMenuItem } from "@/ui-new/ds";
import { ReviewStatusPill } from "../../shared/CaseStatusPill";
import type { PatientCaseActions } from "./usePatientCaseActions";

/**
 * The review pill and the "more" menu on a patient row. Which items show depends on the case's
 * status, with the same rules as the classic directory.
 */
export function PatientRowActions({
  patient,
  actions,
  review,
}: {
  patient: ComputedPatient;
  actions: PatientCaseActions;
  review?: CaseReviewStatusResponse;
}) {
  const hasCase = !!patient.healingCaseId;
  const status = patient.status;
  const items: ActionMenuItem[] = [];

  if (hasCase && status === "LOCKED") {
    items.push({
      label: actions.outOfCredits ? "Buy credits to start" : "Start case",
      icon: actions.outOfCredits ? <CreditCard /> : <Play />,
      disabled: actions.isStarting(patient),
      onSelect: () => actions.open(patient),
    });
  }
  if (hasCase && status !== "LOCKED") {
    items.push({
      label: status === "DRAFT" ? "Start case" : "Open case",
      icon: status === "DRAFT" ? <Play /> : <Eye />,
      onSelect: () => actions.open(patient),
    });
  }
  if (hasCase && status === "ACTIVE") {
    items.push({ label: "Complete case", icon: <CircleCheck />, onSelect: () => actions.complete(patient) });
  }
  if (hasCase && (status === "CLOSED" || status === "CONTINUED")) {
    items.push({
      label: "Generate PDF",
      icon: <BookText />,
      disabled: actions.isGeneratingPdf(patient),
      onSelect: () => actions.generatePdf(patient),
    });
  }
  // Feedback can be recorded on any started case; a draft has had no healing yet.
  if (hasCase && status !== "LOCKED" && status !== "DRAFT") {
    items.push({ label: "Record feedback", icon: <MessageSquareText />, onSelect: () => actions.feedback(patient) });
    items.push({ label: "Share feedback link", icon: <Send />, onSelect: () => actions.shareFeedback.ask(patient) });
  }
  if (hasCase && status === "CLOSED") {
    items.push({ label: "Case summary", icon: <ClipboardList />, onSelect: () => actions.summary(patient) });
  }
  if (items.length > 0) items.push({ kind: "separator" });
  items.push({ label: "Edit details", icon: <Pencil />, onSelect: () => actions.edit(patient) });
  items.push({ label: "Delete patient", icon: <Trash2 />, danger: true, onSelect: () => actions.remove.ask(patient) });

  const showReview = review && (review.eligible || !review.status.startsWith("NOT_SUBMITTED"));

  return (
    <Inline gap="xs" wrap={false} justify="end">
      {showReview && <ReviewStatusPill status={review.status} />}
      <ActionMenu label={`Actions for ${patient.firstName} ${patient.lastName}`} items={items} />
    </Inline>
  );
}
