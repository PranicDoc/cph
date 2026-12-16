/**
 * Every screen that has a revamped version, paired with the current one, in one table. The router
 * uses these; nothing else decides which look shows. To drop the revamp, point the router back at
 * the current screens (or to keep it, at the revamped ones) and delete this folder.
 */
import Layout from "@/components/Layout";
import AdminLayout from "@/components/admin/AdminLayout";
import LoginPage from "@/pages/Login";
import { versioned } from "@/ui-version";
import { loaded, withRevamp } from "./withRevamp";

const CurrentHealerLayout = versioned(Layout, () => import("@/ui-new/shell/HealerShell"));
const CurrentAdminLayout = versioned(AdminLayout, () => import("@/ui-new/shell/AdminShell"));

const named =
  <K extends string, M extends Record<K, React.ComponentType>>(key: K) =>
  (m: M) => ({ default: m[key] });

export const RevampScreens = {
  // Chrome
  HealerLayout: withRevamp(loaded(CurrentHealerLayout), () => import("@/ui-new/screens/shell/RevampShell").then(named("RevampHealerShell"))),
  AdminLayout: withRevamp(loaded(CurrentAdminLayout), () => import("@/ui-new/screens/shell/RevampShell").then(named("RevampAdminShell"))),

  // Sign-in
  Login: withRevamp(loaded(LoginPage), () => import("@/ui-new/screens/auth/SignInScreen")),

  // Healer app
  Dashboard: withRevamp(() => import("@/pages/Dashboard"), () => import("@/ui-new/screens/healer/Dashboard")),
  Patients: withRevamp(() => import("@/pages/Patients"), () => import("@/ui-new/screens/healer/patients/PatientsScreen")),
  Profile: withRevamp(
    () => import("@/pages/Profile"),
    async () => {
      const [{ default: Profile }, { default: ProfileScreen }] = await Promise.all([
        import("@/pages/Profile"),
        import("@/ui-new/screens/healer/profile/ProfileScreen"),
      ]);
      return { default: () => <Profile layout={ProfileScreen} /> };
    },
  ),
  PdfList: withRevamp(() => import("@/pages/PdfList").then(named("PdfList")), () => import("@/ui-new/screens/healer/reports/PdfReportsScreen")),
};
