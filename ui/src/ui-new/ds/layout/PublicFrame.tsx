import type { ReactNode } from "react";
import { BrandLogo } from "../brand/BrandLogo";
import { LanguageSwitcher } from "@/components/language/LanguageSwitcher";

/** The frame for pages opened from a link without signing in: a slim brand bar and the content. */
export function PublicFrame({ children, actions }: { children: ReactNode; /** Buttons at the right of the brand bar, such as Sign out. */ actions?: ReactNode }) {
  return (
    <div className="hlx min-h-dvh">
      <header className="hl-glass sticky top-0 z-20 flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
        <BrandLogo />
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          {actions}
        </div>
      </header>
      <main className="px-4 py-6 sm:px-6 sm:py-10">{children}</main>
    </div>
  );
}
