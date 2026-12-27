/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { UiVersionProvider } from "./ui-version";
import {
  createBrowserRouter,
  createRoutesFromElements,
  RouterProvider,
  Route,
  Navigate,
} from "react-router-dom";
import { Toaster } from "sonner";
import { RevampScreens } from "./revamp/screens";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import AdminRoute from "./components/admin/AdminRoute";
import { PatientProvider } from "./context/PatientContext";
import { CaseReviewRoute } from "./components/CaseReviewRoute";
import { RazorpayCheckoutRoute } from "./components/RazorpayCheckoutRoute";
import { EventStreamRoute } from "./context/EventStreamProvider";
import OAuth2Success from "./components/OAuth2Success";
import { FirstLanguagePrompt } from "./components/language/FirstLanguagePrompt";
import { CertificationPrompt } from "./ui-new/components/Certification";
import { ReleasePopup } from "./ui-new/components/ReleasePopup";

// Each shell has a classic and a new-view version; the profile menu switches between them.
// Same routes either way, only the chrome differs (see docs/superpowers/plans/2026-10-21-new-view-dual-ui.md).
// The healer and admin shells also have a revamped version, picked by the switch in src/revamp.
const HealerLayout = RevampScreens.HealerLayout;
const AdminLayoutRoute = RevampScreens.AdminLayout;
const PublicLayout = RevampScreens.PublicLayout;

// react-router v7 data router. The route tree below is the exact same JSX
// tree that previously lived inside the declarative router element pair — it
// is only wrapped in createRoutesFromElements + createBrowserRouter so that
// data APIs (notably useBlocker, used by the discard-unsaved-changes guard on
// the role create/edit form) are available. Pages use route `lazy` (see `page`).
const router = createBrowserRouter(
  createRoutesFromElements(
    <>
      <Route path="/login" Component={RevampScreens.Login} />
      <Route path="/unauthorized" Component={RevampScreens.Unauthorized} />
      <Route path="/forbidden" Component={RevampScreens.Forbidden} />
      <Route path="/oauth2/success" element={<OAuth2Success />} />

      {/* Public pages — minimal branded shell, no nav */}
      <Route element={<PublicLayout />}>
        <Route path="/self-register" Component={RevampScreens.Registration} />
        <Route
          path="/self-register/:healerId/:uuid"
          Component={RevampScreens.Registration}
        />
        <Route path="/feedback" Component={RevampScreens.PatientFeedback} />
        <Route path="/accept-invite" Component={RevampScreens.AcceptInvite} />
        {/* Healers join by invitation only for now; reopening signup means restoring this route and SELF_SIGNUP_ENABLED=true. */}
        <Route path="/signup" element={<Navigate to="/login" replace />} />
        <Route path="/forgot-password" Component={RevampScreens.ForgotPassword} />
        <Route path="/reset-password" Component={RevampScreens.ResetPassword} />
      </Route>

      {/* Protected healer routes */}
      <Route element={<ProtectedRoute />}>
        <Route element={<EventStreamRoute />}>
          <Route path="/" element={<><HealerLayout /><CertificationPrompt><ReleasePopup /></CertificationPrompt></>}>
            <Route index Component={RevampScreens.Dashboard} />
            <Route path="patients" Component={RevampScreens.Patients} />
            <Route path="patients/:id/edit" Component={RevampScreens.PatientEdit} />
            <Route path="case-imports" Component={RevampScreens.CaseImports} />
            <Route path="patients/import/:importId" Component={RevampScreens.CaseImport} />
            <Route path="registration" Component={RevampScreens.Registration} />
            <Route path="pdf-list" Component={RevampScreens.PdfList} />
            <Route path="master-data" Component={RevampScreens.MasterData} />
            <Route path="session/:healingCaseId" Component={RevampScreens.Session} />
            <Route path="cases/:healingCaseId/summary" Component={RevampScreens.CaseSummary} />
            <Route path="cases/:healingCaseId/feedback" Component={RevampScreens.ManualFeedback} />
            <Route path="cases/:healingCaseId/close" Component={RevampScreens.CloseCase} />
            <Route path="profile" Component={RevampScreens.Profile} />
            <Route element={<CaseReviewRoute />}>
              <Route path="reviews" Component={RevampScreens.ReviewQueue} />
              <Route path="reviews/:submissionId" Component={RevampScreens.ReviewViewer} />
              <Route path="submissions" Component={RevampScreens.MySubmissions} />
              <Route path="submissions/:submissionId" Component={RevampScreens.SubmissionDetail} />
            </Route>
          </Route>
        </Route>
        {/* Sibling of the Layout route, not nested inside it: /legal-center
            must stay behind ProtectedRoute's gate check but must not render
            Layout's nav/sidebar chrome (UI-SPEC item 1). */}
        <Route path="/legal-center" Component={RevampScreens.LegalCenter} />
      </Route>

      {/* Admin routes: super admin only (AdminRoute, /auth/me adminAccess), then each screen by its permission */}
      <Route element={<AdminRoute />}>
        <Route path="/admin" element={<AdminLayoutRoute />}>
          <Route index Component={RevampScreens.Accounts} />
          <Route path="accounts" Component={RevampScreens.Accounts} />
<Route path="accounts/:ownerType/:ownerId/transactions" Component={RevampScreens.Transactions} />
          <Route path="global-config" Component={RevampScreens.GlobalConfig} />
          <Route path="packages" Component={RevampScreens.Packages} />
          <Route element={<RazorpayCheckoutRoute />}>
            <Route path="coupons" Component={RevampScreens.Coupons} />
          </Route>
          {/* Master data moved to the healer app; old links land there. */}
          <Route path="master-data" element={<Navigate to="/master-data" replace />} />
          <Route path="healer-registration" Component={RevampScreens.HealerRegistration} />
          <Route path="legal-documents" Component={RevampScreens.LegalDocuments} />
          <Route path="roles" Component={RevampScreens.Roles} />
          <Route path="roles/new" Component={RevampScreens.RoleForm} />
          <Route path="roles/:id/edit" Component={RevampScreens.RoleForm} />
          <Route element={<CaseReviewRoute />}>
            <Route path="reviewer-assignments" Component={RevampScreens.ReviewerLinks} />
            <Route path="all-reviews" Component={RevampScreens.AllReviews} />
          </Route>
        </Route>
      </Route>

      <Route path="*" Component={RevampScreens.NotFound} />
    </>
  )
);

export { router };

export default function App() {
  return (
    <AuthProvider>
      <PatientProvider>
        <UiVersionProvider>
          <RouterProvider router={router} />
          <FirstLanguagePrompt />
          <Toaster position="top-right" richColors duration={3000} closeButton />
        </UiVersionProvider>
      </PatientProvider>
    </AuthProvider>
  );
}
