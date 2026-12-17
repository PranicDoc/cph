import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";
import { Surface } from "../surfaces/Surface";

/**
 * A list of steps or items on the left and the open one on the right. On a phone only one shows at a
 * time: the list until an item is opened (`showDetail`), then the item with its own way back.
 */
export function MasterDetail({
  list,
  detail,
  showDetail,
  listLabel,
  detailRef,
  className,
}: {
  list: ReactNode;
  detail: ReactNode;
  showDetail: boolean;
  listLabel: string;
  detailRef?: Ref<HTMLDivElement>;
  className?: string;
}) {
  return (
    <div className={cn("grid min-w-0 gap-5 md:grid-cols-[minmax(260px,320px)_minmax(0,1fr)] md:items-start", className)}>
      <Surface as="nav" data-tour="step-list" aria-label={listLabel} padding="sm" className={cn("flex min-w-0 flex-col gap-1 md:sticky md:top-24", showDetail && "max-md:hidden")}>
        {list}
      </Surface>
      <Surface as="section" ref={detailRef} data-panel="detail" padding="none" className={cn("flex flex-col", !showDetail && "max-md:hidden")}>
        {detail}
      </Surface>
    </div>
  );
}
