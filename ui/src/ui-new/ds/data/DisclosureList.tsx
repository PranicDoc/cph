import type { ReactNode } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { cn } from "@/lib/utils";
import { Text } from "../typography/Text";

export type DisclosureItem = { id: string; title: ReactNode; subtitle?: ReactNode; content: ReactNode };

/** Rows that open in place to show more, such as past sessions with their scans. Several can be open. */
export function DisclosureList({ items, label, className }: { items: DisclosureItem[]; label?: string; className?: string }) {
  return (
    <Accordion type="multiple" aria-label={label} className={cn("divide-y divide-[var(--hl-hair)]", className)}>
      {items.map((item) => (
        <AccordionItem key={item.id} value={item.id} className="border-none">
          <AccordionTrigger className="py-3.5 hover:no-underline">
            <span className="flex min-w-0 items-baseline gap-2">
              <Text as="span" weight="semibold">{item.title}</Text>
              {item.subtitle && <Text as="span" size="sm" tone="muted">{item.subtitle}</Text>}
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4">{item.content}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
