import type { Tone } from "@/ui-new/ds";
import type { CaseReviewStatus } from "@/types/review";

/** The states a healing case moves through, in the order a healer meets them. */
export type CaseStatus = "LOCKED" | "DRAFT" | "ACTIVE" | "CLOSED" | "CONTINUED";

export const CASE_STATUS: Record<CaseStatus, { label: string; tone: Tone; hint: string }> = {
  LOCKED: { label: "Locked", tone: "warning", hint: "Starting it uses one credit" },
  DRAFT: { label: "Draft", tone: "neutral", hint: "Registered, no healing yet" },
  ACTIVE: { label: "Active", tone: "success", hint: "Healing in progress" },
  CLOSED: { label: "Closed", tone: "brand", hint: "Case completed" },
  CONTINUED: { label: "Continued", tone: "info", hint: "Closed and carried on as a new case" },
};

export const CASE_STATUS_ORDER: CaseStatus[] = ["LOCKED", "DRAFT", "ACTIVE", "CLOSED", "CONTINUED"];

export const isCaseStatus = (value: string | null | undefined): value is CaseStatus =>
  !!value && value in CASE_STATUS;

export const REVIEW_STATUS: Record<CaseReviewStatus, { label: string; tone: Tone }> = {
  NOT_SUBMITTED: { label: "Not submitted", tone: "neutral" },
  NOT_SUBMITTED_NO_REVIEWER: { label: "No instructor linked", tone: "neutral" },
  PENDING_REVIEW: { label: "In review", tone: "brand" },
  CHANGES_REQUESTED: { label: "Changes requested", tone: "warning" },
  APPROVED: { label: "Approved", tone: "success" },
  DISMISSED: { label: "Dismissed", tone: "danger" },
};
