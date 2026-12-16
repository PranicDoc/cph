import { describe, expect, it } from "vitest";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm } from "@tanstack/react-form";
import { applyServerErrors, serverFieldErrors, summariseFieldErrors } from "./serverErrors";
import { extractDetail } from "./utils";
import { TextField } from "@/ui-new/ds";
import { fieldError } from "@/ui-new/screens/shared/bindField";

const answer = (data: unknown) => ({ response: { status: 400, data } });

describe("serverFieldErrors", () => {
  it("reads the field map of a validation answer", () => {
    expect(serverFieldErrors(answer({ detail: "x", errors: { "patient.firstName": "First name is required" } }))).toEqual({
      "patient.firstName": "First name is required",
    });
  });

  it("is empty for any other error", () => {
    expect(serverFieldErrors(new Error("boom"))).toEqual({});
    expect(serverFieldErrors(answer({ detail: "Not found" }))).toEqual({});
  });
});

describe("extractDetail", () => {
  it("turns an older server's bare 'Validation failed' into the field messages", () => {
    const err = answer({ detail: "Validation failed", errors: { a: "First name is required", b: "Email must be a valid email address" } });
    expect(extractDetail(err)).toBe("Please fix 2 fields: First name is required; Email must be a valid email address");
  });

  it("keeps a clear detail as it is", () => {
    expect(extractDetail(answer({ detail: "First name is required", errors: { firstName: "First name is required" } }))).toBe("First name is required");
  });

  it("summarises at most three messages", () => {
    expect(summariseFieldErrors({ a: "1", b: "2", c: "3", d: "4", e: "5" })).toBe("Please fix 5 fields: 1; 2; 3 and 2 more");
  });
});

function Demo({ onReady }: { onReady: (form: ReturnType<typeof useDemoForm>) => void }) {
  const form = useDemoForm();
  onReady(form);
  return (
    <form.Field name="firstName" validators={{ onChange: ({ value }) => (value ? undefined : "Enter a first name") }}>
      {(field) => (
        <TextField label="First name" value={field.state.value} onChange={(e) => field.handleChange(e.target.value)} error={fieldError(field.state.meta)} />
      )}
    </form.Field>
  );
}
const useDemoForm = () => useForm({ defaultValues: { firstName: "Asha", medicalHistory: { heightCm: "" } } });

describe("applyServerErrors", () => {
  it("puts each message on its field, outlined in red, until the field is edited", async () => {
    let form!: ReturnType<typeof useDemoForm>;
    render(<Demo onReady={(f) => (form = f)} />);
    let placed: string[] = [];
    act(() => {
      placed = applyServerErrors(form, { "patient.firstName": "First name can be at most 3 characters", "patient.unknown": "Ignored" });
    });
    expect(placed).toEqual(["patient.firstName"]);
    const input = screen.getByLabelText("First name");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("First name can be at most 3 characters");

    await userEvent.setup().type(input, "x");
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  it("finds nested fields by their path", () => {
    let form!: ReturnType<typeof useDemoForm>;
    render(<Demo onReady={(f) => (form = f)} />);
    let placed: string[] = [];
    act(() => {
      placed = applyServerErrors(form, { "patient.medicalHistory.heightCm": "Height cm can be at most 3 characters" });
    });
    expect(placed).toEqual(["patient.medicalHistory.heightCm"]);
    expect(form.getFieldMeta("medicalHistory.heightCm")?.errors).toContain("Height cm can be at most 3 characters");
  });
});
