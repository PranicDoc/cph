# Current behaviour

<!-- Citations: <dir>/<File>.<ext>:<line> or <dir>/<File>.<ext>#<Symbol>, from the repo root. -->

None of the five features exists today. This page describes the code each slice builds on, as it is at the base
commit `44f5cc0f`.

## Entry points

- Healer dashboard: `GET /api/v1/dashboard/summary` and the other dashboard reads, scoped to the signed-in healer,
  no `@PreAuthorize` -> `app/analytics/src/main/java/com/pranicdoc/cph/analytics/controller/DashboardController.java:40`.
  Nothing on it counts cases by level or against a programme.
- Case reads and writes: `/api/v1/cases/**` -> `app/healing/src/main/java/com/pranicdoc/cph/healing/controller/CaseController.java`
  (close at `POST /{id}/close`, `CASE:UPDATE`, line 133; delete at `DELETE /{id}`, `CASE:DELETE`, line 177).
  There is no endpoint that sets a level on a case.
- Finished PDFs: `GET /api/v1/cases/pdfs` (`PDF:READ`) lists the healer's completed jobs, and
  `GET /api/v1/cases/download` (`PDF:EXPORT`) returns one file
  (`app/healing/src/main/java/com/pranicdoc/cph/healing/controller/CaseController.java:231`,
  `app/healing/src/main/java/com/pranicdoc/cph/healing/controller/CaseController.java:246`). One PDF per case; no
  combined document.
- Invites: `POST /api/admin/invites` with one email, `HEALER_REG:CREATE`
  (`app/auth/src/main/java/com/pranicdoc/cph/auth/controller/AdminInviteController.java#create`). Every
  `/api/admin/**` route is also limited to `SUPADM` at the filter chain, before the permission check
  (`app/auth/src/main/java/com/pranicdoc/cph/common/security/SecurityConfig.java:99`).
- Self-signup: `POST /api/v1/auth/signup` is public but refused with 403 while `app.self-signup.enabled` is false,
  its default (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/InviteService.java:174`,
  `app/server/src/main/resources/application.yaml:172`). The UI route `/signup` redirects to `/login`
  (`ui/src/App.tsx:56`).
- Case review: an instructor is linked to a healer through `reviewer_assignment`, at most one per healer
  (`app/domain/src/main/java/com/pranicdoc/cph/review/model/ReviewerAssignment.java`), read with
  `ReviewerAssignmentService.reviewerFor`
  (`app/review/src/main/java/com/pranicdoc/cph/review/service/ReviewerAssignmentService.java:56`). Review marks
  approval of a PDF; nothing records that a facilitator monitored a case.
- Session submit: `POST /api/v1/sessions/case` with an optional `Idempotency-Key` header
  (`app/healing/src/main/java/com/pranicdoc/cph/healing/controller/SessionController.java:49`), called from the
  session wizard shared by both looks of the session screen (`ui/src/hooks/useHealingSessionWizard.ts:157`).

## Code path

1. Feature flags. `FeatureFlags` holds one method per flag; each reads a Harness FME treatment keyed by the healer's
   UUID and is on only for the treatment `on`. Without an SDK key the configured default applies to everyone; with
   a key and no signed-in healer the flag is off
   (`app/common/src/main/java/com/pranicdoc/cph/common/feature/FeatureFlags.java#enabled`, line 97 returns false for a
   null healer). Defaults live under `features:` (`app/server/src/main/resources/application.yaml:220`).
2. Hiding an endpoint behind a flag. Only case review does it: `@RequiresCaseReview` controllers answer 404 through
   `CaseReviewGateAspect`, which runs at lowest precedence, after `@PreAuthorize`, so a caller without permission
   sees 403 even while the flag is off
   (`app/common/src/main/java/com/pranicdoc/cph/common/feature/CaseReviewGateAspect.java:20`).
3. Flags reach the UI through `GET /api/v1/auth/me/permissions`: `MyPermissionsService.current` returns the grants
   plus `caseReviewEnabled`, `razorpayCheckoutEnabled` and `autoRenewEnabled`
   (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/service/MyPermissionsService.java#current`,
   `app/rbac/src/main/java/com/pranicdoc/cph/rbac/dto/MyPermissionsResponse.java:17`). Nav items hide themselves with
   `requiresFeature`, which accepts only `"caseReview" | "razorpayCheckout"` (`ui/src/components/Sidebar.tsx:23`,
   `ui/src/lib/adminAccess.ts:30`).
4. Level. `HealingLevel` (`BASIC`, `ADVANCED`, `PSYCHOTHERAPY`) exists
   (`app/common/src/main/java/com/pranicdoc/cph/common/enums/HealingLevel.java`) but is stored only on the healer
   (`app/domain/src/main/java/com/pranicdoc/cph/auth/model/Healer.java:61`). `HealingCase` has no level; it has
   three free-text book-page fields `basic_book_pg`, `advanced_book_pg`, `psychotherapy_pg`
   (`app/domain/src/main/java/com/pranicdoc/cph/healing/model/HealingCase.java:63`).
5. Case lifecycle. Statuses are `LOCKED`, `DRAFT`, `ACTIVE`, `CONTINUED`, `CLOSED`
   (`app/common/src/main/java/com/pranicdoc/cph/common/enums/CaseStatus.java`). `closeCase` needs at least one
   session and sets `CLOSED` or `CONTINUED`
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java:371`); a new session on a
   `CONTINUED` case makes it `ACTIVE`; delete is a soft delete (`is_deleted`, filtered by `@SQLRestriction`)
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java:454`).
6. Ownership. Healer reads load the case by id and call `RecordAccess.requireOwner`
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#loadOwned`). Dashboard
   queries are native SQL with `hc.healer_id = :healerId`
   (`app/domain/src/main/java/com/pranicdoc/cph/healing/repository/CaseRepository.java:206`).
7. Reviewer rules. A non-super-admin instructor acts on a submission only if it is assigned to them, is not their
   own case, and (without `CASE:REVIEW`) they review that healer now; a super admin bypasses this, own cases
   included (`app/review/src/main/java/com/pranicdoc/cph/review/service/ReviewInboxService.java#isAssignedReviewer`,
   `app/review/src/main/java/com/pranicdoc/cph/review/service/ReviewInboxService.java:119`).
8. PDF list and download. `getCompletedPdfJobs` lists the healer's `COMPLETED` jobs and adds each case's review
   status when review is on
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#getCompletedPdfJobs`).
   `downloadFile` checks the caller owns the file's case and reads the bytes from R2 through
   `StorageObjectReader`; a missing object is a 404
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#downloadFile`). cph has no
   PDF library; pdfWorker renders every PDF.
9. Invite. `InviteService.createInvite` throws `IllegalArgumentException` when a healer has the email, rotates a
   pending invite or creates one, then emails it with `NotificationSender.sendNow` on the request thread and reports
   `emailSent` (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/InviteService.java#createInvite`,
   `app/notification/src/main/java/com/pranicdoc/cph/notification/service/NotificationSender.java#sendNow`). The
   class is `@Transactional`, so the exception marks any enclosing transaction rollback-only.
10. Rate limit. `RateLimitFilter` limits public auth endpoints per IP and per body `email`, looked up by exact servlet
    path in a fixed map (`signup`: 5 per minute)
    (`app/common/src/main/java/com/pranicdoc/cph/common/ratelimit/RateLimitFilter.java:116`,
    `app/common/src/main/java/com/pranicdoc/cph/common/ratelimit/RateLimitFilter.java:144`). A path with a token in
    it cannot be matched today.
11. Session submit in the UI. The wizard makes one `Idempotency-Key` per submit, keeps it in a ref for retries and
    clears it on success; any failure, network or 4xx, shows a toast and keeps nothing once the page is left
    (`ui/src/hooks/useHealingSessionWizard.ts:154`, `ui/src/hooks/useHealingSessionWizard.ts:168`). The server
    replays the first session for a repeated key
    (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/SessionService.java:103`).
12. Offline. No web app manifest, no service worker (`ui/index.html`, `ui/vite.config.ts:10`). Static files are
    served by nginx with `no-cache` for the app shell and one-day caching for unhashed `.js` files
    (`ui/nginx.conf:64`). Starting the app with no network fails `/auth/me` and the route guards send the user to
    sign in (`ui/src/context/AuthContext.tsx:66`). Logout calls the server and clears the user in memory
    (`ui/src/context/AuthContext.tsx:170`).
13. Erasure. Purging a patient deletes the case's child rows in foreign-key order before `healing_case`
    (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/RecordPurger.java:181`); erasing a healer purges
    their patients, then the rows only meaningful to them, then the healer row
    (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/HealerEraseService.java:140`).

## Data touched

- `healing_case` (status, `is_deleted`, no level) and its Envers table `healing_case_aud`
  (`app/domain/src/main/java/com/pranicdoc/cph/healing/model/HealingCase.java`).
- `healing_session`, `case_closure` (closure date), `pdf_job` (`status`, `file_url`)
  (`app/domain/src/main/java/com/pranicdoc/cph/healing/repository/PdfJobRepository.java:21`).
- `review_submission` (latest status per case), `reviewer_assignment`.
- `healer` (`full_name`, `healing_level`), `healer_invite_links` (pending invites).
- Redis rate-limit buckets; R2 objects of the case reports.
- Flyway scripts end at `V71__pdf_job_rest_dispatch.sql` in `app/server/src/main/resources/db/migration`.
- Browser: `localStorage` holds UI switches (`hl.ui.revamp`, theme); no patient data is kept on the device
  (`ui/src/revamp/flag.ts:8`).

## APIs and DTOs

- `MyPermissionsResponse(grants, elevations, caseReviewEnabled, razorpayCheckoutEnabled, autoRenewEnabled)`
  (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/dto/MyPermissionsResponse.java:17`).
- `CaseResponse`, returned by every case read, has no level or monitoring fields
  (`app/healing/src/main/java/com/pranicdoc/cph/healing/dto/CaseResponse.java:10`).
- `InviteCreateRequest(email)` -> `InviteResponse` with `emailSent`
  (`app/auth/src/main/java/com/pranicdoc/cph/auth/controller/AdminInviteController.java:42`).
- Public routes are listed one by one in `SecurityConfig` (`/api/v1/auth/login`, `/signup`, `/accept-invite`, ...);
  there is no `/api/v1/public/**` prefix
  (`app/auth/src/main/java/com/pranicdoc/cph/common/security/SecurityConfig.java:65`).
- UI translations: six languages, namespaces `common`, `language`, `nav`, `auth`, `dashboard`, `patient`
  (`ui/src/i18n/languages.ts:22`).

## Existing tests

- Flags and gating: `FeatureFlagsTest`, `CaseReviewGateAspectTest`, `CaseReviewGateWebTest`
  (`app/common/src/test/java/com/pranicdoc/cph/common/feature/FeatureFlagsTest.java`,
  `app/server/src/test/java/com/pranicdoc/cph/common/feature/CaseReviewGateWebTest.java`).
- Controller surface: `LegacyEndpointCutoverSweepTest` pins how many guarded methods each controller has
  (`AdminInviteController` 4 of 4) and lists the unguarded ones by name; a new controller or method fails it until
  listed (`app/server/src/test/java/com/pranicdoc/cph/rbac/LegacyEndpointCutoverSweepTest.java:135`).
- Invites: `InviteServiceTest`, `AdminInviteControllerAuthorizationTest`
  (`app/server/src/test/java/com/pranicdoc/cph/auth/service/InviteServiceTest.java`).
- Rate limit: `RateLimitFilterTest` covers the fixed paths only
  (`app/common/src/test/java/com/pranicdoc/cph/common/ratelimit/RateLimitFilterTest.java`).
- Review rules: `ReviewAuthzTest`, `ReviewerAssignmentServiceTest`
  (`app/review/src/test/java/com/pranicdoc/cph/review/service/ReviewAuthzTest.java`).
- Cases and dashboard: `CaseServiceTest`, `CaseControllerAuthorizationTest`, `DashboardControllerTest`
  (`app/healing/src/test/java/com/pranicdoc/cph/healing/service/CaseServiceTest.java`).
- Erasure: `RecordPurgerFullPlanIntegrationTest`, `HealerEraseServiceTest`
  (`app/server/src/test/java/com/pranicdoc/cph/patient/service/RecordPurgerFullPlanIntegrationTest.java`).
- UI: `useHealingSessionWizard.test.tsx` (submit, retry with the same key), `AuthContext.session.test.tsx`,
  `locales.test.ts` (every language file has every English key, none empty) (`ui/src/i18n/locales.test.ts:20`).
- Not covered by anything today: counting cases per level, monitoring, merging PDFs, bulk or event invites,
  token-path rate limits, offline storage, service worker.
