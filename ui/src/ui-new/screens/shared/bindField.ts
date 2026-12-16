import type { ChangeEvent } from "react";

/** The parts of a TanStack form field that a text input needs. */
interface TextFieldApi {
  state: { value: string; meta: { isTouched: boolean; errors: unknown[] } };
  handleChange: (value: string) => void;
  handleBlur: () => void;
}

/** First validation message, shown once the field was left or the form was sent. */
export const fieldError = (meta: { isTouched: boolean; errors: unknown[] }) =>
  meta.isTouched && meta.errors.length > 0 && meta.errors[0] ? String(meta.errors[0]) : undefined;

/** Props that wire a TanStack form field to a TextField or TextAreaField. */
export function bindText(field: TextFieldApi) {
  return {
    value: field.state.value,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => field.handleChange(e.target.value),
    onBlur: field.handleBlur,
    error: fieldError(field.state.meta),
  };
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Validator for a required email, for both blur and submit. */
export const requiredEmail = ({ value }: { value: string }) =>
  !value ? "Enter your email" : !EMAIL_PATTERN.test(value) ? "Enter a valid email address" : undefined;

/** Validator factory for a required text field. */
export const required =
  (message: string) =>
  ({ value }: { value: string }) =>
    value.trim() ? undefined : message;
