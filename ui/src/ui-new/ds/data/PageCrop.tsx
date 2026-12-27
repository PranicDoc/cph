import { cn } from "@/lib/utils";

/** A box on a page picture, as fractions of the page from its top left corner. */
export type PageBox = { page: number; x: number; y: number; w: number; h: number };

/** The page pictures this shows pieces of are A4. */
const PAGE_RATIO = 595.28 / 841.89;

/** One box cut out of the picture of a page, so what was read can be compared with what was written. */
export function PageCrop({ src, box, label, className }: { src: string | undefined; box: PageBox; label: string; className?: string }) {
  if (!src || box.w <= 0 || box.h <= 0) return null;
  return (
    <span
      className={cn("relative block w-full overflow-hidden rounded-[10px] bg-white ring-1 ring-inset ring-[var(--hl-hair-strong)]", className)}
      style={{ aspectRatio: `${(box.w / box.h) * PAGE_RATIO}`, maxWidth: `${Math.round(box.w * 900)}px` }}
    >
      <img
        src={src}
        alt={label}
        loading="lazy"
        className="absolute max-w-none"
        style={{ width: `${100 / box.w}%`, left: `${(-100 * box.x) / box.w}%`, top: `${(-100 * box.y) / box.h}%` }}
      />
    </span>
  );
}
