import { TEXT_LIMITS } from "@/lib/textLimits";
import React, { useCallback, useEffect, useState } from "react";
import { CustomDOBPicker } from "./CustomDOBPicker";
import { TagInput } from "./TagInput";
import { FileUpload } from "./FileUPload";
import { TableInput } from "./TableInput";
import { MultiSelect } from "@/components/ui/multi-select/multi-select";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  CheckboxField,
  FieldError,
  type TanstackField,
  SelectField,
  TextField,
  TextareaField,
} from "@/components/form/Field";
import { cn } from "@/lib/utils";
import { useUiVersion } from "../ui-version";
import { sentenceCase } from "../ui-new/lib/sentenceCase";
import { InfoTip } from "./InfoTip";

export type FieldType =
  | "text"
  | "date"
  | "select"
  | "tel"
  | "email"
  | "checkbox"
  | "textarea"
  | "password"
  | "number"
  | "tag"
  | "time"
  | "chip"
  | "table"
  | "file"
  | "multiselect"
  | "custom";

export type FieldConfig = {
  name: string;
  label: string;
  /** Helper text, shown in a small "i" beside the label (hover on a laptop, tap on a phone). */
  helpText?: string;
  /** `custom` fields draw their own control from the field (value, handleChange). */
  render?: (field: TanstackField) => React.ReactNode;
  /** `custom` fields: skip the error line, for a second field on a value another field already reports. */
  hideError?: boolean;
  display?: boolean;
  type?: FieldType;
  /** `hidden` options are not offered for picking, but still show when they are the current value. */
  options?: { label: string; value: string; hidden?: boolean }[];
  placeholder?: string;
  required?: boolean;
  /** Most characters this typed field may hold; unset fields get the note limit (see typedFieldLimit). */
  maxLength?: number;
  className?: string;
  wrapperClassName?: string;
  labelClassName?: string;
  condition?: (values: any) => boolean;
  suggestions?: string[];
  rows?: number;
  valueKey?: string;
  displayKey?: string;
  displayFormatter?: (tag: any) => string;
  editableFields?: Record<string, {
    label: string;
    placeholder?: string;
    type?: "text" | "checkbox-group";
    options?: { label: string; value: string }[];
  }>;
  createNewTag?: (input: string) => any;
  readOnly?: boolean;
  /** file fields: confirm before a file is removed. */
  confirmRemove?: boolean;
  enableToggle?: boolean;
  /** With enableToggle: once the toggle is switched on, the value must be filled in. */
  requiredWhenEnabled?: boolean;
  trimSpaces?: boolean;
  multiSelectOptions?: any[];
  getOptionKey?: (option: any) => string;
  getOptionLabel?: (option: any) => string;
  renderBadge?: (option: any) => React.ReactNode;
  renderOption?: (option: any, selected: boolean) => React.ReactNode;
  multiSelectPlaceholder?: string;
  /** multiselect fields: a note shown once more than `max` are picked. Advice only; nothing is blocked. */
  softLimit?: { max: number; message: string };
  validate?: (
    value: any,
    formValues: any,
    fieldName: string
  ) => string | undefined;
};

/** The limit of a typed field. Passwords and numbers have none: their own rules apply. */
const typedFieldLimit = (type: FieldType | undefined, maxLength: number | undefined) =>
  maxLength ?? (type === "password" || type === "number" || type === "time" ? undefined : TEXT_LIMITS.note);

// Blank strings and empty arrays count as "not filled in", not just falsy values.
const isEmptyValue = (value: unknown) =>
  !value ||
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.length === 0);

/**
 * The rules every schema field is checked by: required, required-when-switched-on, the contact
 * number's format and the field's own `validate`. Shared by both form renderers.
 */
export function fieldValidator(
  fieldConfig: FieldConfig,
  getValues: () => any,
  isEnabled: () => boolean
): (args: { value: any }) => string | undefined {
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
      const normalized = value.replace(/\s+/g, "");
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

/** The most characters a typed field may hold (shared with the revamped renderer). */
export const fieldLimit = (fieldConfig: FieldConfig) => typedFieldLimit(fieldConfig.type, fieldConfig.maxLength);

export type FormGroup = {
  title?: string;
  containerClassName?: string;
  fieldsContainerClassName?: string;
  fields: FieldConfig[];
};

export type FormSchema = FormGroup[];

export function DynamicField({
  form,
  fieldConfig,
}: {
  form: any;
  fieldConfig: FieldConfig;
}) {
  const { isNewView } = useUiVersion();
  const {
    name,
    label: rawLabel,
    display = true,
    type = "text",
    options,
    placeholder,
    required,
    className,
    wrapperClassName,
    labelClassName,
    enableToggle = false,
    trimSpaces = false,
  } = fieldConfig;

  // The new view uses sentence case for field labels, as in the mockups.
  const label = isNewView ? sentenceCase(rawLabel) : rawLabel;
  const [enabled, setEnabled] = useState(false);

  const handleToggle = useCallback(() => {
    setEnabled((prev) => {
      const next = !prev;
      if (!next) {
        form.setFieldValue(name, "");
      }
      return next;
    });
  }, [form, name]);

  useEffect(() => {
    if (!enableToggle) return;
    setEnabled(Boolean(form.state.values[name]));
  }, [form.state.values[name], enableToggle, name]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!display) return null;

  // Run for BOTH onChange and onSubmit so a required field the user never
  // touched still fails validation when the form is submitted (onChange-only
  // validators skip untouched fields, letting an empty form through).
  const runFieldValidation = fieldValidator(fieldConfig, () => form.state.values, () => enabled);

  return (
    <form.Field
      name={name}
      validators={{
        onChange: runFieldValidation,
        onSubmit: runFieldValidation,
      }}
      children={(field: any) => {
        if (type === "checkbox") {
          return (
            <CheckboxField
              field={field}
              label={label}
              className={className}
              wrapperClassName={wrapperClassName}
              labelClassName={labelClassName}
            />
          );
        }

        if (type === "custom" && fieldConfig.render) {
          return (
            <div className={wrapperClassName}>
              <div className="flex items-center gap-1.5 mb-2">
                <Label className="block text-sm font-semibold">
                  {label} {required && "*"}
                </Label>
                {fieldConfig.helpText && <InfoTip text={fieldConfig.helpText} label={`About ${label}`} />}
              </div>
              {fieldConfig.render(field)}
              {!fieldConfig.hideError && <FieldError errors={field.state.meta.errors} />}
            </div>
          );
        }

        if (type === "tag") {
          return (
            <div className={wrapperClassName}>
              <Label className="block text-sm font-semibold mb-2">
                {label} {required && "*"}
              </Label>
              <TagInput
                value={field.state.value}
                onChange={field.handleChange}
                suggestions={fieldConfig.suggestions}
                placeholder={fieldConfig.placeholder}
                displayKey={fieldConfig.displayKey}
                displayFormatter={fieldConfig.displayFormatter}
                valueKey={fieldConfig.valueKey}
                createNewTag={fieldConfig.createNewTag}
                editableFields={fieldConfig.editableFields}
                maxLength={fieldConfig.maxLength}
              />
              <FieldError errors={field.state.meta.errors} />
            </div>
          );
        }

        if (type === "file") {
          return (
            <div className={wrapperClassName}>
              <Label className="block text-sm font-semibold mb-2">{label}</Label>
              <FileUpload
                value={field.state.value ?? []}
                onChange={field.handleChange}
                onBlur={field.handleBlur}
                readOnly={fieldConfig.readOnly}
                confirmRemove={fieldConfig.confirmRemove}
              />
            </div>
          );
        }

        if (type === "table") {
          if (!fieldConfig.displayKey) {
            console.error(`DynamicField: 'table' field "${name}" requires displayKey`);
            return null;
          }
          return (
            <div className={wrapperClassName}>
              {(!isNewView || fieldConfig.readOnly) && <Label className="block text-sm font-semibold mb-2">{label}</Label>}
              <TableInput
                label={isNewView && !fieldConfig.readOnly ? label : undefined}
                value={field.state.value ?? []}
                onChange={field.handleChange}
                placeholder={fieldConfig.placeholder}
                displayKey={fieldConfig.displayKey}
                editableFields={fieldConfig.editableFields}
                createNewTag={fieldConfig.createNewTag}
                readOnly={fieldConfig.readOnly}
              />
            </div>
          );
        }

        if (type === "multiselect") {
          return (
            <div className={wrapperClassName}>
              <Label className="block text-sm font-semibold mb-2">{label}</Label>
              <MultiSelect
                options={fieldConfig.multiSelectOptions ?? []}
                value={field.state.value ?? []}
                onChange={field.handleChange}
                getOptionKey={fieldConfig.getOptionKey ?? ((o: any) => String(o))}
                getOptionLabel={fieldConfig.getOptionLabel ?? ((o: any) => String(o))}
                renderBadge={fieldConfig.renderBadge}
                renderOption={fieldConfig.renderOption}
                placeholder={fieldConfig.multiSelectPlaceholder ?? placeholder}
                disabled={fieldConfig.readOnly}
              />
              {fieldConfig.softLimit && (field.state.value?.length ?? 0) > fieldConfig.softLimit.max && (
                <p role="status" className="mt-1.5 text-xs text-text-light">{fieldConfig.softLimit.message}</p>
              )}
              <FieldError errors={field.state.meta.errors} />
            </div>
          );
        }

        // Toggle switch UI
        const toggleSwitch = enableToggle && (
          <Switch checked={enabled} onCheckedChange={handleToggle} />
        );

        const isDisabled = enableToggle && !enabled;

        return (
          <div className={wrapperClassName}>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5">
                <Label
                  className={cn(
                    "block text-sm font-semibold text-text-light",
                    labelClassName
                  )}
                >
                  {label} {required && "*"}
                </Label>
                {fieldConfig.helpText && <InfoTip text={fieldConfig.helpText} label={`About ${label}`} />}
              </div>
              {toggleSwitch}
            </div>

            {type === "select" ? (
              <SelectField
                field={field}
                options={options ?? []}
                placeholder={placeholder}
                disabled={isDisabled}
                className={className}
              />
            ) : type === "textarea" ? (
              <TextareaField
                field={field}
                disabled={isDisabled}
                className={className}
                placeholder={isDisabled ? "Enable toggle to fill" : placeholder}
                maxLength={typedFieldLimit(type, fieldConfig.maxLength)}
              />
            ) : type === "date" ? (
              <CustomDOBPicker
                value={field.state.value}
                onChange={field.handleChange}
                onBlur={field.handleBlur}
                disabled={isDisabled || !!fieldConfig.readOnly}
                className={className}
              />
            ) : (
              <TextField
                field={field}
                type={type}
                trimSpaces={trimSpaces}
                disabled={isDisabled || fieldConfig.readOnly}
                className={className}
                placeholder={isDisabled ? "Enable toggle to fill" : placeholder}
                maxLength={typedFieldLimit(type, fieldConfig.maxLength)}
                showCount={fieldConfig.maxLength !== undefined}
              />
            )}

            <FieldError errors={field.state.meta.errors} />
          </div>
        );
      }}
    />
  );
}

export function DynamicFormEngine({
  form,
  schema,
}: {
  form: any;
  schema: FormSchema;
}) {
  return (
    <>
      {schema.map((group, groupIdx) => {
        // Skip the group entirely when every field has display: false
        if (group.fields.every((f) => f.display === false)) return null;
        return (
          <div key={groupIdx} className={group.containerClassName}>
            {group.title && (
              <h3 className="text-sm font-semibold text-text-light uppercase tracking-wider mb-4">
                {group.title}
              </h3>
            )}
            <div className={group.fieldsContainerClassName}>
              {group.fields.map((fieldConfig) => {
                if (fieldConfig.condition) {
                  return (
                    <form.Subscribe
                      key={fieldConfig.name}
                      selector={(state: any) => state.values}
                      children={(values: any) => {
                        if (fieldConfig.condition!(values)) {
                          return (
                            <DynamicField
                              form={form}
                              fieldConfig={fieldConfig}
                            />
                          );
                        }
                        return null;
                      }}
                    />
                  );
                }
                return (
                  <DynamicField
                    key={fieldConfig.name}
                    form={form}
                    fieldConfig={fieldConfig}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
    </>
  );
}
