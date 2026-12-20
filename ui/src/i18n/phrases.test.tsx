import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { useForm } from "@tanstack/react-form";
import i18n from "@/i18n";
import { translatePhrase } from "./phrases";
import type { FormSchema } from "@/components/DynamicFormEngine";
import { DynamicFormEngine } from "@/components/DynamicFormEngine";
import { SymptomRatingList } from "@/components/feedback/SymptomRatingList";
import {
  consentDeclarationSchema,
  patientDemographicsSchema,
  patientEditSchema,
  patientMedicalHistorySchema,
} from "@/pages/schemas/RegistrationSchemas";
import { patientSessionSchema } from "@/pages/schemas/patientSessionSchema";
import { STEP_TITLES } from "@/hooks/useRegistration";
import { CASE_SHEET_STEPS } from "@/components/caseSheet/useCaseSheetSteps";
import { DURATION_UNITS, chiefComplaintsError } from "@/lib/chiefComplaints";
import { EXERCISE_OPTIONS } from "@/lib/exercise";

const english = () => i18n.getResourceBundle("en", "patient") as Record<string, string>;

/** Every text a patient reads in a schema: titles, labels, hints and options of the fields that show. */
function schemaTexts(schema: FormSchema): string[] {
  return schema.flatMap((group) => {
    const shown = group.fields.filter((f) => f.display !== false);
    if (shown.length === 0) return [];
    return [
      ...(group.title ? [group.title] : []),
      ...shown.flatMap((f) => [
        f.label,
        f.helpText,
        f.multiSelectPlaceholder,
        ...(f.options ?? []).map((o) => o.label),
        ...Object.values(f.editableFields ?? {}).flatMap((e) => [e.label, e.placeholder, ...(e.options ?? []).map((o) => o.label)]),
        // A placeholder that is an example value (a phone number, an email) stays as written.
        f.placeholder && /[a-z]{3}/i.test(f.placeholder) && !f.placeholder.includes("@") ? f.placeholder : undefined,
      ]),
    ].filter((t): t is string => Boolean(t));
  });
}

describe("phrase book", () => {
  it("has every label of the patient's sign-up, health details and consent", async () => {
    await i18n.changeLanguage("ta");
    const t = i18n.getFixedT("ta", "patient");
    const texts = [
      ...schemaTexts(patientDemographicsSchema),
      ...schemaTexts(patientMedicalHistorySchema),
      ...schemaTexts(patientEditSchema({ required: true, readOnly: true })),
      ...schemaTexts(patientEditSchema({ required: true, readOnly: false })),
      ...schemaTexts(consentDeclarationSchema("Asha Rao")),
      ...schemaTexts(consentDeclarationSchema("Asha Rao", { onBehalf: true })),
      ...schemaTexts(patientSessionSchema),
      ...Object.values(STEP_TITLES),
      ...CASE_SHEET_STEPS,
      ...DURATION_UNITS.map((u) => u.label),
      ...EXERCISE_OPTIONS.map((o) => o.label),
    ];
    const missing = texts.filter((text) => translatePhrase(t, english(), text) === text);
    expect(missing).toEqual([]);
  });

  it("translates a phrase with a value in it, keeping the value", async () => {
    await i18n.changeLanguage("hi");
    const t = i18n.getFixedT("hi", "patient");
    expect(translatePhrase(t, english(), "Step 2 of 5")).toBe("चरण 2 / 5");
    expect(translatePhrase(t, english(), chiefComplaintsError([{ problem: "Headache", durationValue: "", durationUnit: "" }])!)).toBe(
      "\"Headache\" कब से है, यह लिखें",
    );
    // The most specific phrase wins: "Problem 1 of 3" is not "Problem {{number}}" with "1 of 3" in it.
    expect(translatePhrase(t, english(), "Problem 1 of 3")).toBe("समस्या 1 / 3");
    expect(translatePhrase(t, english(), "Height must be between 50 and 250 cm")).toBe("लंबाई 50 से 250 सेमी के बीच होनी चाहिए");
  });

  it("leaves text it does not know, and English, as written", async () => {
    const ta = i18n.getFixedT("ta", "patient");
    expect(translatePhrase(ta, english(), "Something nobody translated")).toBe("Something nobody translated");
    const en = i18n.getFixedT("en", "patient");
    expect(translatePhrase(en, english(), "Save & Next")).toBe("Save & Next");
  });
});

function Demographics() {
  const form = useForm({ defaultValues: { firstName: "", lastName: "", gender: null } });
  return <DynamicFormEngine form={form} schema={patientDemographicsSchema} />;
}

describe("patient screens in another language", () => {
  it("draws the sign-up form's labels in Tamil", async () => {
    await i18n.changeLanguage("ta");
    render(<Demographics />);
    expect(await screen.findByText(/முதல் பெயர்/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText("முதல் பெயரை உள்ளிடவும்")).toBeInTheDocument();
    expect(screen.getByText(/பிறந்த தேதி/)).toBeInTheDocument();
  });

  it("rates symptoms in Telugu", async () => {
    await i18n.changeLanguage("te");
    render(
      <SymptomRatingList symptoms={[{ caseSymptomId: "s1", name: "Headache" }]} ratings={{}} onChange={() => {}} isNewView={false} />,
    );
    expect(await screen.findByText("ఇంకా రేట్ చేయలేదు")).toBeInTheDocument();
    expect(document.querySelector('[aria-label="Headache: తీవ్రత 0 (లేదు) నుండి 10 (అత్యంత తీవ్రం) వరకు"]')).not.toBeNull();
  });

  it("keeps the English labels in English", () => {
    render(<Demographics />);
    expect(screen.getByPlaceholderText("Enter first name")).toBeInTheDocument();
  });
});
