/**
 * Every screen that has a revamped version, paired with the current one, in one table. The router
 * uses these; nothing else decides which look shows. To drop the revamp, point the router back at
 * the current screens (or to keep it, at the revamped ones) and delete this folder.
 */
import Layout from "@/components/Layout";
import AdminLayout from "@/components/admin/AdminLayout";
import Forbidden from "@/pages/Forbidden";
import LoginPage from "@/pages/Login";
import NotFound from "@/pages/NotFound";
import Unauthorized from "@/pages/Unauthorized";
import PublicShell from "@/components/PublicShell";
import { versioned } from "@/ui-version";
import { loaded, withRevamp } from "./withRevamp";

const CurrentHealerLayout = versioned(Layout, () => import("@/ui-new/shell/HealerShell"));
const CurrentPublicLayout = versioned(PublicShell, () => import("@/ui-new/shell/NewPublicShell"));
const CurrentAdminLayout = versioned(AdminLayout, () => import("@/ui-new/shell/AdminShell"));

const named =
  <K extends string, M extends Record<K, React.ComponentType>>(key: K) =>
  (m: M) => ({ default: m[key] });

/** One screen for both looks. */
const caseImportsScreen = () => import("@/ui-new/screens/healer/patients/import/CaseImportsScreen");
const caseImportScreen = () => import("@/ui-new/screens/healer/patients/import/CaseImportScreen");

export const RevampScreens = {
  // Chrome
  HealerLayout: withRevamp(loaded(CurrentHealerLayout), () => import("@/ui-new/screens/shell/RevampShell").then(named("RevampHealerShell"))),
  AdminLayout: withRevamp(loaded(CurrentAdminLayout), () => import("@/ui-new/screens/shell/RevampShell").then(named("RevampAdminShell"))),

  PublicLayout: withRevamp(loaded(CurrentPublicLayout), () => import("@/ui-new/screens/shell/RevampPublicShell")),

  // Sign-in, sign-up and account links
  Login: withRevamp(loaded(LoginPage), () => import("@/ui-new/screens/auth/SignInScreen")),
  Signup: withRevamp(() => import("@/pages/Signup"), () => import("@/ui-new/screens/auth/SignUpScreen")),
  ForgotPassword: withRevamp(() => import("@/pages/ForgotPassword"), () => import("@/ui-new/screens/auth/ForgotPasswordScreen")),
  ResetPassword: withRevamp(() => import("@/pages/ResetPassword"), () => import("@/ui-new/screens/auth/ResetPasswordScreen")),
  AcceptInvite: withRevamp(() => import("@/pages/AcceptInvite"), () => import("@/ui-new/screens/auth/AcceptInviteScreen")),

  PatientFeedback: withRevamp(() => import("@/pages/Feedback"), () => import("@/ui-new/screens/feedback/PatientFeedbackScreen")),

  // Blocking states
  NotFound: withRevamp(loaded(NotFound), () => import("@/ui-new/screens/auth/StatusScreens").then(named("NotFoundScreen"))),
  Forbidden: withRevamp(loaded(Forbidden), () => import("@/ui-new/screens/auth/StatusScreens").then(named("ForbiddenScreen"))),
  Unauthorized: withRevamp(loaded(Unauthorized), () => import("@/ui-new/screens/auth/StatusScreens").then(named("UnauthorizedScreen"))),

  // Healer app
  Dashboard: withRevamp(() => import("@/pages/Dashboard"), () => import("@/ui-new/screens/healer/Dashboard")),
  Patients: withRevamp(() => import("@/pages/Patients"), () => import("@/ui-new/screens/healer/patients/PatientsScreen")),
  CaseImports: withRevamp(caseImportsScreen, caseImportsScreen),
  CaseImport: withRevamp(caseImportScreen, caseImportScreen),
  Registration: withRevamp(() => import("@/pages/Registration"), () => import("@/ui-new/screens/healer/registration/RegistrationScreen")),
  PatientEdit: withRevamp(() => import("@/pages/PatientEdit"), () => import("@/ui-new/screens/healer/patients/PatientEditScreen")),
  ManualFeedback: withRevamp(() => import("@/pages/ManualFeedback"), () => import("@/ui-new/screens/healer/feedback/ManualFeedbackScreen")),
  Session: withRevamp(() => import("@/pages/Session"), () => import("@/ui-new/screens/healer/cases/SessionScreen")),
  CaseSummary: withRevamp(() => import("@/pages/CaseSummary"), () => import("@/ui-new/screens/healer/cases/CaseSummaryScreen")),
  CloseCase: withRevamp(() => import("@/ui-new/pages/CloseCase"), () => import("@/ui-new/screens/healer/cases/CloseCaseScreen")),
  LegalCenter: withRevamp(() => import("@/pages/LegalCenter"), () => import("@/ui-new/screens/legal/LegalCenterScreen")),

  // Admin
  Accounts: withRevamp(() => import("@/pages/admin/AccountsPage"), () => import("@/ui-new/screens/admin/AccountsScreen")),
  Transactions: withRevamp(() => import("@/pages/admin/TransactionsPage"), () => import("@/ui-new/screens/admin/TransactionsScreen")),
  GlobalConfig: withRevamp(() => import("@/pages/admin/GlobalConfigPage"), () => import("@/ui-new/screens/admin/GlobalConfigScreen")),
  Coupons: withRevamp(() => import("@/pages/admin/CouponsPage"), () => import("@/ui-new/screens/admin/CouponsScreen")),
  ReviewerLinks: withRevamp(() => import("@/pages/admin/ReviewerAssignmentsPage"), () => import("@/ui-new/screens/admin/ReviewerLinksScreen")),
  Packages: withRevamp(() => import("@/pages/admin/PackagesPage"), () => import("@/ui-new/screens/admin/PackagesScreen")),
  Roles: withRevamp(() => import("@/pages/admin/RolesPage"), () => import("@/ui-new/screens/admin/RolesScreen")),
  RoleForm: withRevamp(() => import("@/pages/admin/RoleFormPage"), () => import("@/ui-new/screens/admin/RoleFormScreen")),
  LegalDocuments: withRevamp(() => import("@/pages/admin/LegalDocumentsPage"), () => import("@/ui-new/screens/admin/LegalDocumentsScreen")),
  HealerRegistration: withRevamp(() => import("@/pages/admin/HealerRegistrationPage"), () => import("@/ui-new/screens/admin/HealerRegistrationScreen")),
  MasterData: withRevamp(() => import("@/pages/admin/MasterDataPage"), () => import("@/ui-new/screens/admin/MasterDataScreen")),
  AllReviews: withRevamp(() => import("@/pages/admin/AllReviewsPage"), () => import("@/ui-new/screens/admin/AllReviewsScreen")),

  // Reviews
  ReviewQueue: withRevamp(() => import("@/pages/reviews/ReviewQueue"), () => import("@/ui-new/screens/reviews/ReviewQueueScreen")),
  ReviewViewer: withRevamp(() => import("@/pages/reviews/ReviewViewer"), () => import("@/ui-new/screens/reviews/ReviewViewerScreen")),
  MySubmissions: withRevamp(() => import("@/pages/reviews/MySubmissions"), () => import("@/ui-new/screens/reviews/MySubmissionsScreen")),
  SubmissionDetail: withRevamp(() => import("@/pages/reviews/SubmissionDetail"), () => import("@/ui-new/screens/reviews/SubmissionDetailScreen")),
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
