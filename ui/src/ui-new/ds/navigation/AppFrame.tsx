import type { ReactNode } from "react";

/**
 * Page chrome: sidebar and topbar on desktop, header and tab bar on phones, page in between.
 * Styles live in new-view.css under the hl-* names (light theme included); screens never touch them.
 */
export function AppFrame({
  sidebar,
  topbar,
  mobileHeader,
  tabBar,
  children,
}: {
  sidebar: ReactNode;
  topbar: ReactNode;
  mobileHeader: ReactNode;
  tabBar: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="hl-shell">
      {sidebar}
      <div className="hl-main-col">
        {topbar}
        {mobileHeader}
        <main id="main" className="hl-content">
          <div className="hl-canvas">{children}</div>
        </main>
        {tabBar}
      </div>
    </div>
  );
}
