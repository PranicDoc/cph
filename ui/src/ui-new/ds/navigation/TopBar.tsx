import type { ReactNode } from "react";
import { BrandMark } from "../../components/BrandMark";

/** Breadcrumb trail: optional section, then the current page. */
export function Breadcrumbs({ section, current }: { section?: string; current?: string }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm">
      {section && (
        <>
          <span className="text-[var(--color-text-light)]">{section}</span>
          <span aria-hidden="true" className="text-[var(--color-text-light)]">
            /
          </span>
        </>
      )}
      {current && (
        <span aria-current="page" className="font-semibold">
          {current}
        </span>
      )}
    </nav>
  );
}

/** Desktop glass bar above the page: breadcrumbs left, tools right. */
export function TopBar({ start, end }: { start: ReactNode; end: ReactNode }) {
  return (
    <div className="hl-topbar hl-glass hidden md:flex">
      {start}
      <div className="ml-auto flex items-center gap-2">{end}</div>
    </div>
  );
}

/** Phone glass header: brand, the current page and tools. */
export function MobileHeader({ title, end }: { title: string; end: ReactNode }) {
  return (
    <header className="hl-mhead hl-glass flex md:hidden">
      <BrandMark size={32} />
      <span className="flex-1 truncate font-semibold">{title}</span>
      {end}
    </header>
  );
}
