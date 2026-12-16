import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Picture or initials for a person. The name is read out by the row it sits in, so this is decorative. */
export function PersonAvatar({ name, src, size = "md", className }: { name: string; src?: string | null; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <Avatar
      aria-hidden="true"
      className={cn(
        size === "sm" && "size-7 text-[11px]",
        size === "md" && "size-9 text-xs",
        size === "lg" && "size-14 text-base",
        className
      )}
    >
      {src && <AvatarImage src={src} alt="" />}
      <AvatarFallback className="bg-[linear-gradient(135deg,var(--color-primary-light),var(--color-primary-dark))] font-semibold text-white">
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
