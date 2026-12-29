import type { Protocol } from "../hooks/admin/useMasterData";
import type { PageBox } from "../ui-new/ds/data/PageCrop";
import { EXERCISE_OPTIONS } from "./exercise";

export type CaseImportStatus = "QUEUED" | "READING" | "READY" | "SAVED" | "FAILED";
export type Sure = "CLEAR" | "UNSURE" | "EMPTY" | "CHECKED";

export interface ReadValue {
  field: string;
  value: string | null;
  sure: Sure;
  box: PageBox | null;
}

export interface CaseImportSummary {
  id: string;
  fileName: string;
  status: CaseImportStatus;
  failureReason: string | null;
  toCheck: number;
  createdAt: string;
}

export interface CaseImportDetail {
  id: string;
  fileName: string | null;
  status: CaseImportStatus;
  failureReason: string | null;
  caseId: string | null;
  pageImages: string[];
  values: ReadValue[];
  samePhone: { patientId: string; name: string; patientCode: string | null }[];
}

const FAILURES: Record<string, string> = {
  UNKNOWN_LAYOUT: "This isn't the app's healing data sheet, so it can't be read.",
  LOCKED: "This PDF needs a password. Save a copy without one and upload that.",
  SCANNED: "No page with the patient's details was found in this scan. Scan the whole healing data sheet, flat and in good light, and upload it again.",
  SEVERAL_SHEETS: "There is more than one patient in this PDF. Upload one PDF for each patient.",
  UNREADABLE: "This PDF is damaged and can't be opened. Try saving it again.",
  NO_ANSWER: "Reading didn't finish. Please upload the PDF again.",
};

export const failureText = (reason: string | null): string => FAILURES[reason ?? ""] ?? FAILURES.UNREADABLE;

export type FieldKind = "text" | "area" | "date" | "number" | "choice" | "yesNo";
export interface FieldInfo {
  label: string;
  kind: FieldKind;
  options?: { value: string; label: string }[];
  required?: boolean;
}

const choice = (label: string, options: [string, string][], required?: boolean): FieldInfo => ({
  label,
  kind: "choice",
  options: options.map(([value, text]) => ({ value, label: text })),
  required,
});
const text = (label: string, required?: boolean): FieldInfo => ({ label, kind: "text", required });
const area = (label: string): FieldInfo => ({ label, kind: "area" });
const yesNo = (label: string): FieldInfo => ({ label, kind: "yesNo" });
const date = (label: string, required?: boolean): FieldInfo => ({ label, kind: "date", required });

/** The boxes that are on the sheet once, in the order the check screen shows them. */
export const SECTIONS = {
  patient: {
    "patient.firstName": text("First name", true),
    "patient.lastName": text("Last name", true),
    "patient.contact": text("Phone", true),
    "patient.email": text("Email"),
    "patient.gender": choice("Gender", [["F", "Female"], ["M", "Male"]]),
    "patient.dob": date("Date of birth"),
    "patient.maritalStatus": choice("Marital status", [["SINGLE", "Single"], ["MARRIED", "Married"], ["OTHERS", "Others"]]),
    "patient.occupation": text("Occupation"),
    "patient.address": text("Address"),
    "patient.city": text("City"),
    "patient.state": text("State"),
    "patient.zip": text("Pincode"),
  },
  history: {
    "history.generalHealth": choice("General health", [["GOOD", "Good"], ["POOR", "Poor"], ["EXCELLENT", "Excellent"]]),
    "history.diet": choice("Diet", [["VEGETARIAN", "Vegetarian"], ["NON_VEGETARIAN", "Non-vegetarian"], ["VEGAN", "Vegan"]]),
    "history.exercise": choice("Exercise", [["yes", "Yes"], ["no", "No"], ...EXERCISE_OPTIONS.filter((o) => o.value !== "NONE").map((o): [string, string] => [o.value, o.label])]),
    "history.exerciseFrequency": text("Exercise frequency"),
    "history.hypertension": yesNo("Hypertension"),
    "history.giIssues": yesNo("Gastrointestinal"),
    "history.stress": yesNo("Stress, depression or anxiety"),
    "history.pregnant": yesNo("Pregnant"),
    "history.cancer": yesNo("Cancer"),
    "history.cancerLocation": text("Cancer location"),
    "history.cancerDetails": area("More about the answers above"),
    "history.notes": area("Additional notes"),
  },
  case: {
    "case.condition": area("Medical condition"),
    "case.details": area("Healing details"),
    "case.basicPg": text("Basic book page"),
    "case.advancedPg": text("Advanced book page"),
    "case.psychotherapyPg": text("Psychotherapy page"),
    "case.complementary": yesNo("Other treatments"),
    "case.complementaryDetails": area("Other treatments, details"),
    "case.infectious": yesNo("Infectious illness"),
    "case.infectiousDetails": area("Infectious illness, details"),
    "case.labFindings": area("Lab, X-ray and other findings"),
    "case.otherInfo": area("Other information"),
    "case.signedOn": date("Declaration date"),
    "case.signed": yesNo("Signed by the patient"),
  },
  closing: {
    "closing.continued": yesNo("Is the healing still continued?"),
    "closing.lastFeedbackDate": date("Last feedback date"),
    "closing.comments": area("Healer's comments"),
  },
} satisfies Record<string, Record<string, FieldInfo>>;

export type Step = "patient" | "case" | "sessions" | "closing" | "save";

/** The step a value is checked in, or null for one that is only for information. */
export function stepOf(field: string): Exclude<Step, "save"> | null {
  const kind = field.split(".")[0];
  if (kind === "patient") return field === "patient.age" ? null : "patient";
  if (kind === "history") return "patient";
  if (kind === "case" || kind === "symptom" || kind === "medication") return "case";
  if (kind === "session" || kind === "scan" || kind === "feedback" || kind === "final") return "sessions";
  if (kind === "closing") return field === "closing.total" || field === "closing.lastHealingDate" ? null : "closing";
  return null;
}

/** What was read with the healer's changes over it. A changed or confirmed value counts as checked. */
export function withEdits(values: ReadValue[], edits: Record<string, string>): Map<string, ReadValue> {
  const merged = new Map(values.map((v) => [v.field, v]));
  for (const [field, value] of Object.entries(edits)) {
    merged.set(field, { field, value, sure: "CHECKED", box: merged.get(field)?.box ?? null });
  }
  return merged;
}

export const toCheck = (values: Map<string, ReadValue>, step?: Step): ReadValue[] =>
  [...values.values()].filter((v) => v.sure === "UNSURE" && (!step || stepOf(v.field) === step));

/** The numbers in use for a kind of value, in order: `session.3.date` gives 3. */
export function numbersOf(values: Map<string, ReadValue>, kind: string): number[] {
  const found = new Set<number>();
  for (const { field, value, sure } of values.values()) {
    const [name, number] = field.split(".");
    // A row whose values were all emptied is one the healer removed.
    if (name === kind && /^\d+$/.test(number ?? "") && (value || sure === "UNSURE")) found.add(Number(number));
  }
  return [...found].sort((a, b) => a - b);
}

/** One box around several, when they are on the same page: a whole row of the sessions table. */
export function around(boxes: (PageBox | null | undefined)[]): PageBox | null {
  const known = boxes.filter((b): b is PageBox => !!b);
  if (known.length === 0) return null;
  const same = known.filter((b) => b.page === known[0].page);
  const x = Math.min(...same.map((b) => b.x));
  const y = Math.min(...same.map((b) => b.y));
  return {
    page: known[0].page,
    x,
    y,
    w: Math.max(...same.map((b) => b.x + b.w)) - x,
    h: Math.max(...same.map((b) => b.y + b.h)) - y,
  };
}

const plain = (name: string) => name.trim().toLowerCase();

/**
 * Finds the protocols the app prints on top of the healing details ("1. Headache - Advanced Pranic Healing")
 * in the catalog, and gives the details without those lines. A line that is no protocol stays as it is.
 */
export function protocolsIn(details: string, catalog: Protocol[]): { ids: string[]; rest: string } {
  const ids: string[] = [];
  const rest = details.split("\n").filter((line) => {
    const printed = /^\d+\.\s+(.+)$/.exec(line.trim())?.[1];
    if (!printed) return true;
    const match = catalog.find(
      (p) => plain(printed) === plain(p.name) || (!!p.sourceBook && plain(printed) === plain(`${p.name} - ${p.sourceBook}`)),
    );
    if (match) ids.push(match.id);
    return !match;
  });
  return ids.length > 0 ? { ids, rest: rest.join("\n") } : { ids, rest: details };
}

/** What the case's status will be, by the same rule the server uses. */
export function statusAfterSaving(values: Map<string, ReadValue>): "CLOSED" | "CONTINUED" | "ACTIVE" {
  const continued = values.get("closing.continued")?.value;
  const complete = !!continued && !!values.get("case.protocols")?.value && numbersOf(values, "session").length > 0;
  return !complete ? "ACTIVE" : continued === "yes" ? "CONTINUED" : "CLOSED";
}
