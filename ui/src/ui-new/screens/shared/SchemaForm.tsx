import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CustomDOBPicker } from "@/components/CustomDOBPicker";
import type { FieldConfig, FormGroup, FormSchema } from "@/components/DynamicFormEngine";
import { fieldLimit, fieldValidator } from "@/components/fieldRules";
import { FileUpload } from "@/components/FileUPload";
import { InfoTip } from "@/components/InfoTip";
import { TableInput } from "@/components/TableInput";
import { TagInput } from "@/components/TagInput";
import { MultiSelect } from "@/components/ui/multi-select/multi-select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { sentenceCase } from "@/ui-new/lib/sentenceCase";
import { CheckboxRow, Field, Grid, Heading, Inline, SelectField, Stack, Text, TextAreaField, TextField, InvalidFrame } from "@/ui-new/ds";
import { fieldError } from "./bindField";
import { localizeSchema, usePhrase } from "@/i18n/phrases";

/* eslint-disable @typescript-eslint/no-explicit-any -- schema forms carry values of any field type */

type AnyForm = any;
type AnyField = any;

const NO_LIMIT_TYPES = new Set(["password", "number", "time"]);

function Label({ config }: { config: FieldConfig }) {
  const tr = usePhrase();
  const label = sentenceCase(config.label);
  return config.helpText ? (
    <Inline as="span" gap="2xs" wrap={false}>
      {label}
      <InfoTip text={config.helpText} label={tr(`About ${label}`)} />
    </Inline>
  ) : (
    <>{label}</>
  );
}

/** A control the library doesn't have (tags, files, tables, multi-picks, custom) in a library Field. */
function WrappedControl({ config, field, children, required }: { config: FieldConfig; field: AnyField; children: ReactNode; required?: boolean }) {
  const tr = usePhrase();
  const error = config.hideError ? undefined : fieldError({ ...field.state.meta, isTouched: true });
  return (
    <Field label={<Label config={config} />} required={required} error={error && tr(error)} framed>
      {() => children}
    </Field>
  );
}

function SchemaField({ form, config }: { form: AnyForm; config: FieldConfig }) {
  const { name, type = "text", required, enableToggle = false, trimSpaces = false } = config;
  const [enabled, setEnabled] = useState(false);
  const tr = usePhrase();
  const current = form.state.values[name];

  useEffect(() => {
    if (enableToggle) setEnabled(Boolean(current));
  }, [current, enableToggle]);

  if (config.display === false) return null;
  const validate = fieldValidator(config, () => form.state.values, () => enabled);
  const spanAll = config.wrapperClassName?.includes("col-span-full") || type === "table" || type === "tag" || type === "file";

  return (
    <form.Field name={name} validators={{ onChange: validate, onSubmit: validate }}>
      {(field: AnyField) => {
        const shown = fieldError({ ...field.state.meta, isTouched: field.state.meta.isTouched || field.form.state.submissionAttempts > 0 });
        const error = shown && tr(shown);
        const value = field.state.value;
        const wrapper = cn(spanAll && "col-span-full");

        if (type === "checkbox") {
          return (
            <Stack gap="2xs" className={wrapper}>
              <InvalidFrame invalid={Boolean(error)}>
                <CheckboxRow label={<Label config={config} />} checked={!!value} onCheckedChange={field.handleChange} disabled={config.readOnly} />
              </InvalidFrame>
              {error && (
                <Text size="xs" tone="danger" role="alert">
                  {error}
                </Text>
              )}
            </Stack>
          );
        }

        if (type === "custom" && config.render) {
          return (
            <Stack className={wrapper}>
              <WrappedControl config={config} field={field} required={required}>
                {config.render(field)}
              </WrappedControl>
            </Stack>
          );
        }

        if (type === "tag") {
          return (
            <Stack className={wrapper}>
              <WrappedControl config={config} field={field} required={required}>
                <TagInput
                  value={value}
                  onChange={field.handleChange}
                  suggestions={config.suggestions}
                  placeholder={config.placeholder}
                  displayKey={config.displayKey}
                  displayFormatter={config.displayFormatter}
                  valueKey={config.valueKey}
                  createNewTag={config.createNewTag}
                  editableFields={config.editableFields}
                  maxLength={config.maxLength}
                />
              </WrappedControl>
            </Stack>
          );
        }

        if (type === "file") {
          return (
            <Stack className={wrapper}>
              <WrappedControl config={config} field={field}>
                <FileUpload value={value ?? []} onChange={field.handleChange} onBlur={field.handleBlur} readOnly={config.readOnly} confirmRemove={config.confirmRemove} />
              </WrappedControl>
            </Stack>
          );
        }

        if (type === "table" && config.displayKey) {
          return (
            <Stack className={wrapper}>
              <WrappedControl config={config} field={field}>
                <TableInput
                  value={value ?? []}
                  onChange={field.handleChange}
                  placeholder={config.placeholder}
                  displayKey={config.displayKey}
                  editableFields={config.editableFields}
                  createNewTag={config.createNewTag}
                  readOnly={config.readOnly}
                />
              </WrappedControl>
            </Stack>
          );
        }

        if (type === "multiselect") {
          const over = config.softLimit && (value?.length ?? 0) > config.softLimit.max;
          return (
            <Stack className={wrapper}>
              <WrappedControl config={config} field={field}>
                <MultiSelect
                  options={config.multiSelectOptions ?? []}
                  value={value ?? []}
                  onChange={field.handleChange}
                  getOptionKey={config.getOptionKey ?? ((o: any) => String(o))}
                  getOptionLabel={config.getOptionLabel ?? ((o: any) => String(o))}
                  renderBadge={config.renderBadge}
                  renderOption={config.renderOption}
                  placeholder={config.multiSelectPlaceholder ?? config.placeholder}
                  disabled={config.readOnly}
                />
              </WrappedControl>
              {over && (
                <Text size="xs" tone="muted" role="status">
                  {config.softLimit!.message}
                </Text>
              )}
            </Stack>
          );
        }

        const off = enableToggle && !enabled;
        const toggle = enableToggle && (
          <Switch
            checked={enabled}
            aria-label={tr(`Fill in ${sentenceCase(config.label)}`)}
            onCheckedChange={(next) => {
              setEnabled(next);
              if (!next) form.setFieldValue(name, "");
            }}
          />
        );
        const placeholder = off ? tr("Switch on to fill in") : config.placeholder;
        const common = { label: <Label config={config} />, required, error, labelAside: toggle || undefined, fieldClassName: wrapper };

        if (type === "select") {
          const options = (config.options ?? []).filter((o) => !o.hidden || o.value === value).map(({ label, value: v }) => ({ label, value: v }));
          return (
            <SelectField
              label={common.label}
              required={required}
              error={error}
              labelAside={common.labelAside}
              className={wrapper}
              value={value ?? ""}
              onChange={field.handleChange}
              options={options}
              placeholder={config.placeholder}
              disabled={off || config.readOnly}
              searchable={options.length > 10}
            />
          );
        }

        if (type === "date") {
          return (
            <Field label={common.label} required={required} error={error} labelAside={toggle || undefined} className={wrapper} framed>
              {() => <CustomDOBPicker value={value ?? ""} onChange={field.handleChange} onBlur={field.handleBlur} disabled={off || !!config.readOnly} />}
            </Field>
          );
        }

        const limit = NO_LIMIT_TYPES.has(type) ? undefined : fieldLimit(config);
        const count = config.maxLength !== undefined ? `${(value ?? "").length}/${config.maxLength}` : undefined;
        const onChange = (e: { target: { value: string } }) => field.handleChange(trimSpaces ? e.target.value.trimStart() : e.target.value);

        if (type === "textarea") {
          return (
            <TextAreaField
              {...common}
              labelAside={toggle || count}
              value={value ?? ""}
              onChange={onChange}
              onBlur={field.handleBlur}
              placeholder={placeholder}
              disabled={off || config.readOnly}
              maxLength={limit}
              rows={config.rows}
            />
          );
        }

        return (
          <TextField
            {...common}
            labelAside={toggle || count}
            type={type}
            value={value ?? ""}
            onChange={onChange}
            onBlur={field.handleBlur}
            placeholder={placeholder}
            disabled={off || config.readOnly}
            readOnly={config.readOnly}
            maxLength={limit}
          />
        );
      }}
    </form.Field>
  );
}

const COLUMN_PATTERN = /md:grid-cols-(\d)/;

function GroupFields({ form, group }: { form: AnyForm; group: FormGroup }) {
  const columns = Number(group.fieldsContainerClassName?.match(COLUMN_PATTERN)?.[1] ?? 1);
  const fields = group.fields.map((config) =>
    config.condition ? (
      <form.Subscribe key={config.name} selector={(state: any) => state.values}>
        {(values: any) => (config.condition!(values) ? <SchemaField form={form} config={config} /> : null)}
      </form.Subscribe>
    ) : (
      <SchemaField key={config.name} form={form} config={config} />
    )
  );
  return columns > 1 ? (
    <Grid columns={Math.min(columns, 4) as 2 | 3 | 4} gap="md">
      {fields}
    </Grid>
  ) : (
    <Stack gap="md">{fields}</Stack>
  );
}

/**
 * Draws an existing form schema with the library's fields. The schema, its rules and its values are
 * the same ones the current screens use; only the look differs.
 */
export function SchemaForm({ form, schema }: { form: AnyForm; schema: FormSchema }) {
  // Labels, hints, options and rule messages in the reader's language (English when not translated).
  const tr = usePhrase();
  const localized = useMemo(() => localizeSchema(schema, tr), [schema, tr]);
  return (
    <Stack gap="lg">
      {localized.map((group, i) =>
        group.fields.every((f) => f.display === false) ? null : (
          <Stack key={group.title ?? i} gap="sm">
            {group.title && (
              <Heading level={3} size="sm" className="text-[var(--color-text-light)]">
                {sentenceCase(group.title)}
              </Heading>
            )}
            <GroupFields form={form} group={group} />
          </Stack>
        )
      )}
    </Stack>
  );
}
