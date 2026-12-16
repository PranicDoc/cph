/**
 * The server's field-by-field validation errors, put on the form fields they belong to so each one
 * shows its own message and red outline, in both the classic and the new look.
 *
 * The server answers a broken rule with `{ detail, errors: { "patient.firstName": "First name is
 * required" } }`. Paths can carry a prefix the form doesn't have ("patient.", "declaration."), so a
 * path is matched in full first and then with leading parts dropped, down to the field's own name.
 */

/* eslint-disable @typescript-eslint/no-explicit-any -- works on any TanStack form, whatever its values */
type AnyForm = {
  getFieldValue: (name: any) => unknown;
  setFieldMeta: (name: any, updater: (meta: any) => any) => void;
};

/** The `errors` map of a validation answer, or an empty map for any other error. */
export function serverFieldErrors(error: unknown): Record<string, string> {
  const errors = (error as { response?: { data?: { errors?: unknown } } } | null)?.response?.data?.errors;
  if (!errors || typeof errors !== "object" || Array.isArray(errors)) return {};
  return Object.fromEntries(
    Object.entries(errors as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== "")
  );
}

/** "patient.symptoms[0].name", then "symptoms[0].name", then "name". */
function candidatePaths(path: string): string[] {
  const parts = path.split(".");
  return parts.map((_, i) => parts.slice(i).join("."));
}

function fieldFor(form: AnyForm, path: string): string | undefined {
  return candidatePaths(path).find((candidate) => form.getFieldValue(candidate) !== undefined);
}

/**
 * Marks each matching field with its server message. The message is stored as the field's change
 * error, so the field's own rules replace it as soon as the value is edited. Returns the paths that
 * found a field, so a multi-step form can open the step that holds them.
 */
export function applyServerErrors(form: AnyForm, errors: Record<string, string>): string[] {
  const placed: string[] = [];
  for (const [path, message] of Object.entries(errors)) {
    const name = fieldFor(form, path);
    if (!name) continue;
    form.setFieldMeta(name, (meta: any) => ({
      ...meta,
      isTouched: true,
      isBlurred: true,
      errorMap: { ...(meta?.errorMap ?? {}), onChange: message },
    }));
    placed.push(path);
  }
  return placed;
}

/** One line for a toast when the answer had only "Validation failed" and the field list. */
export function summariseFieldErrors(errors: Record<string, string>): string | null {
  const messages = Object.values(errors);
  if (messages.length === 0) return null;
  if (messages.length === 1) return messages[0];
  const shown = messages.slice(0, 3).join("; ");
  const rest = messages.length - 3;
  return `Please fix ${messages.length} fields: ${shown}${rest > 0 ? ` and ${rest} more` : ""}`;
}
