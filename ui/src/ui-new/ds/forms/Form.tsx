import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";
import type { Space } from "../tokens";
import { gapClass } from "../tokens";

/**
 * A form that never reloads the page: it calls `onSubmit` with no event to handle, and leaves
 * checking to the form's own fields so their messages show in place.
 */
export function Form({
  onSubmit,
  gap = "md",
  className,
  ...rest
}: Omit<ComponentPropsWithoutRef<"form">, "onSubmit"> & { onSubmit: () => void; gap?: Space }) {
  return (
    <form
      data-tour="form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onSubmit();
      }}
      className={cn("flex flex-col", gapClass[gap], className)}
      {...rest}
    />
  );
}
