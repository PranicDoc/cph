import type { ReactNode } from "react";
import { BrandLogo } from "../brand/BrandLogo";
import { Stack } from "./Stack";

/**
 * The frame for sign-in, sign-up and password screens: a brand panel with the product's promise on
 * wide screens, and the form on a glass card. On phones the panel folds into a logo above the card.
 */
export function AuthLayout({
  title,
  description,
  children,
  footer,
  promise,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  /** Line under the card, such as the link to create an account. */
  footer?: ReactNode;
  /** The brand panel's content on wide screens. */
  promise?: ReactNode;
}) {
  return (
    <div className="hlx grid min-h-dvh lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside aria-hidden={promise ? undefined : true} className="relative hidden overflow-hidden bg-[var(--hl-ground)] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <span className="pointer-events-none absolute -top-32 -right-24 size-96 rounded-full bg-white/10 blur-3xl" />
        <span className="pointer-events-none absolute -bottom-40 -left-24 size-[28rem] rounded-full bg-[#b89cf0]/25 blur-3xl" />
        <BrandLogo size="lg" tone="inverse" className="relative" />
        <div className="relative max-w-md">{promise}</div>
        <p className="relative m-0 text-xs text-white/60">© {new Date().getFullYear()} HealingARK</p>
      </aside>
      <main className="flex items-center justify-center px-4 py-10 sm:px-8">
        <Stack gap="lg" className="w-full max-w-[420px]">
          <BrandLogo className="lg:hidden" />
          <section aria-labelledby="auth-title" className="hl-sheet rounded-3xl p-6 sm:p-8">
            <Stack gap="lg">
              <Stack gap="2xs">
                <h1 id="auth-title" className="m-0 text-[26px] leading-tight font-semibold tracking-[-0.02em] text-[var(--color-text)]">
                  {title}
                </h1>
                {description && <p className="m-0 text-sm text-[var(--color-text-light)]">{description}</p>}
              </Stack>
              {children}
            </Stack>
          </section>
          {footer && <div className="text-center text-sm text-[var(--color-text-light)]">{footer}</div>}
        </Stack>
      </main>
    </div>
  );
}
