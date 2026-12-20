import type { ReactNode } from "react";
import { BrandLogo } from "../brand/BrandLogo";
import { Stack } from "./Stack";
import { LanguageSwitcher } from "@/components/language/LanguageSwitcher";

/**
 * The frame for sign-in, sign-up and password screens: the brand at the page's top left and the form
 * on one glass card in the middle, over the app's own background. Phones get the same layout, with
 * the card filling the width.
 */
export function AuthLayout({
  title,
  description,
  children,
  footer,
  headerEnd = <LanguageSwitcher className="text-white hover:bg-white/10 hover:text-white" />,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  /** Last line inside the card, such as the link to create an account. */
  footer?: ReactNode;
  /** Beside the logo at the top right; the language switch unless a screen passes something else. */
  headerEnd?: ReactNode;
}) {
  return (
    <div className="hlx flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-4 px-5 pt-5 sm:px-8 sm:pt-7">
        {/* The page background is the brand purple in both themes, so the logo is drawn in white. */}
        <BrandLogo tone="inverse" />
        {headerEnd}
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-6 pb-12 sm:items-center sm:px-8 sm:pt-0 sm:pb-24">
        <section aria-labelledby="auth-title" className="hl-sheet w-full max-w-[440px] rounded-2xl p-6 sm:p-7">
          <Stack gap="lg">
            <Stack gap="2xs">
              <h1 id="auth-title" className="m-0 text-[26px] leading-tight font-bold tracking-[-0.02em] text-[var(--color-text)]">
                {title}
              </h1>
              {description && <p className="m-0 text-sm text-[var(--color-text-light)]">{description}</p>}
            </Stack>
            {children}
            {footer && <div className="text-center text-sm text-[var(--color-text-light)]">{footer}</div>}
          </Stack>
        </section>
      </main>
    </div>
  );
}
