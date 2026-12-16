import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { controlClass, Field } from "./Field";

type Common = {
  label: ReactNode;
  help?: ReactNode;
  error?: ReactNode;
  hideLabel?: boolean;
  labelAside?: ReactNode;
  /** Icon inside the field on the left. */
  leadingIcon?: ReactNode;
  /** Text or icon inside the field on the right, such as a unit. */
  trailing?: ReactNode;
  fieldClassName?: string;
};

export type TextFieldProps = Common & Omit<ComponentPropsWithoutRef<"input">, "children">;

/** Labelled single-line input. */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, help, error, hideLabel, labelAside, leadingIcon, trailing, fieldClassName, required, id, className, ...rest },
  ref
) {
  return (
    <Field label={label} help={help} error={error} hideLabel={hideLabel} labelAside={labelAside} required={required} id={id} className={fieldClassName}>
      {(control) => (
        <span className="relative flex items-center">
          {leadingIcon && (
            <span aria-hidden="true" className="pointer-events-none absolute left-3 text-[var(--color-text-light)] [&_svg]:size-4">
              {leadingIcon}
            </span>
          )}
          <Input
            ref={ref}
            required={required}
            {...control}
            {...rest}
            className={cn(controlClass, leadingIcon && "pl-9", trailing && "pr-10", className)}
          />
          {trailing && <span className="absolute right-3 text-sm text-[var(--color-text-light)] [&_svg]:size-4">{trailing}</span>}
        </span>
      )}
    </Field>
  );
});

export type TextAreaFieldProps = Omit<Common, "leadingIcon" | "trailing"> & Omit<ComponentPropsWithoutRef<"textarea">, "children">;

/** Labelled multi-line input. */
export const TextAreaField = forwardRef<HTMLTextAreaElement, TextAreaFieldProps>(function TextAreaField(
  { label, help, error, hideLabel, labelAside, fieldClassName, required, id, className, ...rest },
  ref
) {
  return (
    <Field label={label} help={help} error={error} hideLabel={hideLabel} labelAside={labelAside} required={required} id={id} className={fieldClassName}>
      {(control) => (
        <Textarea ref={ref} required={required} {...control} {...rest} className={cn(controlClass, "h-auto min-h-24 py-2.5 leading-relaxed", className)} />
      )}
    </Field>
  );
});
