import { MoreHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { IconButton } from "../actions/IconButton";

export type ActionMenuItem =
  | { kind?: "item"; label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean }
  | { kind: "separator" };

/** The "more" button on a row or card, with its menu. */
export function ActionMenu({ label, items, align = "end" }: { label: string; items: ActionMenuItem[]; align?: "start" | "end" }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={label} icon={<MoreHorizontal />} size="sm" tooltip={false} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="hl-sheet min-w-48 rounded-xl border-0 p-1.5">
        {items.map((item, i) =>
          item.kind === "separator" ? (
            <DropdownMenuSeparator key={`sep-${i}`} className="bg-[var(--hl-hair)]" />
          ) : (
            <DropdownMenuItem
              key={item.label}
              disabled={item.disabled}
              onSelect={item.onSelect}
              className={cn("gap-2.5 rounded-lg px-2.5 py-2 text-sm [&_svg]:size-4", item.danger && "text-[var(--color-danger)] focus:text-[var(--color-danger)]")}
            >
              {item.icon}
              {item.label}
            </DropdownMenuItem>
          )
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
