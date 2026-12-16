import { cn } from "@/lib/utils";

/** Long plain or Markdown text shown as written, line breaks kept, in a scrolling well. */
export function DocumentText({ children, label, maxHeight = "md", className }: { children: string; label: string; maxHeight?: "sm" | "md" | "lg"; className?: string }) {
  const height = { sm: "max-h-48", md: "max-h-80", lg: "max-h-[60vh]" }[maxHeight];
  return (
    <pre
      tabIndex={0}
      aria-label={label}
      className={cn(
        "m-0 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-[var(--hl-field)] p-4 font-sans text-sm leading-relaxed text-[var(--color-text-light)] ring-1 ring-inset ring-[var(--hl-hair)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]",
        height,
        className
      )}
    >
      {children}
    </pre>
  );
}
