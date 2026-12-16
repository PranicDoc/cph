import { TEXT_LIMITS } from "@/lib/textLimits";
import type { FieldConfig, FieldType } from "./DynamicFormEngine";

/** The limit of a typed field. Passwords and numbers have none: their own rules apply. */
export const typedFieldLimit = (type: FieldType | undefined, maxLength: number | undefined) =>
  maxLength ?? (type === "password" || type === "number" || type === "time" ? undefined : TEXT_LIMITS.note);

/** The most characters a typed field may hold (shared by both form renderers). */
export const fieldLimit = (fieldConfig: FieldConfig) => typedFieldLimit(fieldConfig.type, fieldConfig.maxLength);

// Blank strings and empty arrays count as "not filled in", not just falsy values.
export const isEmptyValue = (value: unknown) =>
  !value ||
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.length === 0);

/**
 * The rules every schema field is checked by: required, required-when-switched-on, the contact
 * number's format and the field's own `validate`. Shared by both form renderers.
 */
export function fieldValidator(
  fieldConfig: FieldConfig,
  getValues: () => unknown,
  isEnabled: () => boolean
): (args: { value: unknown }) => string | undefined {
  const { name, required } = fieldConfig;
  return ({ value }) => {
    if (required && isEmptyValue(value)) {
      return "Required";
    }
    if (fieldConfig.requiredWhenEnabled && isEnabled() && isEmptyValue(value)) {
      return "Please fill this in, or switch the toggle off";
    }
    // Contact number validation
    if (name === "contact" && value) {
      const normalized = String(value).replace(/\s+/g, "");
      const phoneRegex = /^\+?\d{10,15}$/;
      if (!phoneRegex.test(normalized)) {
        return "Invalid contact number";
      }
    }
    if (fieldConfig.validate) {
      return fieldConfig.validate(value, getValues(), fieldConfig.name);
    }
    return undefined;
  };
}
