import { Search, X } from "lucide-react";
import { useId } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { controlClass } from "./Field";

/**
 * Search box with a clear button. The label is spoken, not shown, as the icon says what it is.
 * Lighter than other fields, with a stronger edge, so it stands out from the page.
 */
export function SearchField({
  value,
  onChange,
  label,
  placeholder,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  label: string;
  placeholder?: string;
  className?: string;
}) {
  const id = `s${useId().replace(/:/g, "")}`;
  return (
    <span role="search" data-tour="search" className={cn("relative flex min-w-0 flex-1 items-center", className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 size-[18px] text-[var(--hl-accent-text)]" />
      <Input
        id={id}
        type="search"
        value={value}
        placeholder={placeholder ?? label}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          controlClass,
          "bg-[var(--hl-search)] pr-10 pl-10 shadow-[var(--hl-search-shadow)] ring-[var(--hl-field-line-hover)] [&::-webkit-search-cancel-button]:hidden"
        )}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="absolute right-2.5 grid size-6 place-items-center rounded-md text-[var(--color-text-light)] hover:bg-[var(--hl-primary-soft)]"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </span>
  );
}
