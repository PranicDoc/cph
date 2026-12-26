# Impact

<!-- Citations: <dir>/<File>.<ext>:<line> or <dir>/<File>.<ext>#<Symbol>, from the repo root. -->

The code graph was refreshed (`graphify update .`, 12 486 nodes). It had no usable caller answers for the Java
symbols involved: `graphify affected` found no affected nodes for `InviteService`, `ReviewAuthz`,
`RateLimitFilter` and `DashboardController`, and no unique node for `FeatureFlags` or `HealingCase`;
`graphify explain "InviteService"` listed only its own methods. Callers below were found by searching and reading
the code.

## Impacted flows

- healing-case: `docs/flows/healing-case.md`, a case gains a level that its healer sets with a new
  `CaseController` endpoint, row-locked like the other case writes
  (`app/healing/src/main/java/com/pranicdoc/cph/healing/controller/CaseController.java:133`,
  `app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#findAndLockOrThrow`); the case
  response gains level and monitoring. The session submit gains the offline draft and its later send with the same
  key, which the server's replay rule already supports
  (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/SessionService.java:103`). Close, unlock,
  sessions and dismissal are unchanged.
- dashboard: `docs/flows/dashboard.md`, the dashboard shows a tracker card fed by its own uncached endpoint, not by
  `DashboardController`, whose cached reads do not change
  (`app/analytics/src/main/java/com/pranicdoc/cph/analytics/controller/DashboardController.java:40`). The card is
  added to the new view and the revamp dashboards (`ui/src/pages/Dashboard.tsx:156`,
  `ui/src/revamp/screens.tsx:46`).
- auth-and-onboarding: `docs/flows/auth-and-onboarding.md`, two new ways to invite: a bulk list and approved event
  requests, both through the same invite rows and email as `InviteService.createInvite`
  (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/InviteService.java#createInvite`); a new public form
  and its rate limit; `SecurityConfig` permits `/api/v1/public/event-links/**`
  (`app/auth/src/main/java/com/pranicdoc/cph/common/security/SecurityConfig.java#securityFilterChain`). Self-signup,
  accept-invite and sign-in do not change. Logout also clears offline drafts in the browser.
- case-review: `docs/flows/case-review.md`, the assigned reviewer gains a second action, marking cases monitored,
  with the reviewer-now rule of the inbox
  (`app/review/src/main/java/com/pranicdoc/cph/review/service/ReviewInboxService.java#isAssignedReviewer`) but
  without the super admin's own-case exception
  (`app/review/src/main/java/com/pranicdoc/cph/review/service/ReviewInboxService.java:119`). Submissions,
  decisions and dismissal are unchanged; approval status is read for the tracker and the bundle list.
- pdf-generation: `docs/flows/pdf-generation.md`, finished reports gain a second consumer: the bundle reads them
  from R2 the way download does
  (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#downloadFile`). Generation,
  transport and the webhook are unchanged; no pdfWorker or `common-dtos` change.
- rbac: `docs/flows/rbac.md`, `GET /api/v1/auth/me/permissions` reports five more flags
  (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/service/MyPermissionsService.java#current`). No new resource,
  verb or role.
- patient-registration: `docs/flows/patient-registration.md`, its purge also erases `case_monitoring` rows before
  the cases (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/RecordPurger.java:181`).
- A new flow doc, "certification" (tracker, monitoring, bundle), is added under `docs/flows/` by this change. It is
  not in the flow map of `factory.config.yml`, which a card run may not edit; the owner can map it afterwards.

Not a flow, but `docs/architecture.md` must change, because the change touches `app/build.gradle`,
`app/healing/build.gradle` and `application.yaml` (architecture paths): a public `/api/v1/public/**` prefix, PDFBox
in cph, the service worker, the new flags and the latest migration (V76).

## Callers and consumers

- `FeatureFlags`: today's callers (`CaseReviewGateAspect`, `MyPermissionsService`, `CaseService`,
  `InternalPdfJobController`, `ReviewEventPublisher`, `ReviewDismissalService`, the payments services) keep their
  methods and behaviour; the private `enabled` gains a sibling for the global key, used only by the public event
  endpoints (`app/common/src/main/java/com/pranicdoc/cph/common/feature/FeatureFlags.java#enabled`).
- `MyPermissionsResponse` is returned by `AuthController.getMyPermissions`
  (`app/auth/src/main/java/com/pranicdoc/cph/auth/controller/AuthController.java:153`) and read by the UI through
  `useMyPermissions` (`ui/src/hooks/useMyPermissions.ts`). New fields are additive; older UI builds ignore them.
  Tests that build the record positionally must pass the new booleans
  (`app/rbac/src/test/java/com/pranicdoc/cph/rbac/service/MyPermissionsServiceTest.java`).
- `CaseResponse` is the body of every case read, including the patient self-service read
  (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java:239`). Two nullable fields are
  added; the patient form ignores them. The level is the healer's own data about their case, not a secret from the
  patient; the monitoring note is written by the instructor and would be visible on that self-service read, so the
  self-service response leaves `monitoring` null.
- `InviteService.createInvite` has one caller, `AdminInviteController.create`
  (`app/auth/src/main/java/com/pranicdoc/cph/auth/controller/AdminInviteController.java:43`), and keeps its
  behaviour: it still throws for a registered email and sends on the request. The bulk path uses a new method that
  returns a row result instead of throwing, each row in its own transaction, so the class-level `@Transactional`
  cannot mark a whole batch rollback-only.
- `NotificationSender.sendAfterCommit` is unchanged; the bulk mails use a new one-thread executor so the shared
  `notificationExecutor` (queue 500) is not filled by one batch
  (`app/notification/src/main/java/com/pranicdoc/cph/notification/config/NotificationChannelsConfig.java:18`).
- `RateLimitFilter` is wired by `SecurityConfig` before `JwtAuthFilter`; the fixed rules and their keys are
  unchanged, a prefix lookup is added after the exact lookup
  (`app/common/src/main/java/com/pranicdoc/cph/common/ratelimit/RateLimitFilter.java:144`).
- `RecordPurger.purgeCases` is reached from the nightly trash purge, account erase and the end-to-end cleanup
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientTrashService.java:84`,
  `app/auth/src/main/java/com/pranicdoc/cph/auth/service/HealerEraseService.java:153`,
  `app/patient/src/main/java/com/pranicdoc/cph/patient/service/E2eTestDataService.java:68`). Without the new
  erase step the foreign key from `case_monitoring` would make all three fail for a monitored case.
- `HealerEraseService.eraseRecords` erases the healer's goal, clears `marked_by` on monitoring rows they wrote
  and `created_by`/`decided_by` on event rows, as it already detaches the healer from reviews
  (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/HealerEraseService.java:156`).
- `useHealingSessionWizard` is used by `HealingSessionWizard`, which both session screens render
  (`ui/src/hooks/useHealingSessionWizard.ts:157`, `ui/src/ui-new/screens/healer/cases/SessionScreen.tsx:5`). Edit
  sessions (`PUT`) are not drafted offline.
- `AuthContext.logout` is called from the profile menu, the legal centre and account deletion
  (`ui/src/context/AuthContext.tsx:170`, `ui/src/components/UserProfile/UserProfileIcon.tsx`,
  `ui/src/components/DeleteMyAccount.tsx`); all of them now also clear drafts.
- `LegacyEndpointCutoverSweepTest` must list the new controllers: the guarded ones with their method counts and the
  public event controller as unguarded on purpose
  (`app/server/src/test/java/com/pranicdoc/cph/rbac/LegacyEndpointCutoverSweepTest.java:135`).
- `requiresFeature` on nav items accepts two values today; it gains `monitoredCases` (and the admin tabs check
  `eventInvites`) (`ui/src/components/Sidebar.tsx:23`, `ui/src/lib/adminAccess.ts:30`).
- `locales.test.ts` reads every namespace from `NAMESPACES`; the new namespace must exist in all six languages
  or the build's test fails (`ui/src/i18n/locales.test.ts:20`, `ui/src/i18n/languages.ts:22`).

## Data and migration

- `V72` to `V76`, consecutive after `V71`, additive only: five new tables with their `_aud` tables where the entity
  is audited (`case_monitoring`, `event_signup_link`, `event_signup_request`, goal), one nullable column on
  `healing_case` and `healing_case_aud`. The existing V7 check-constraint pattern is reused for the level
  (`app/server/src/main/resources/db/migration/V7__add_enum_check_constraints.sql`).
- Seed: one programme, ACPH, and three requirement rows (10, 10, 5).
- No backfill: existing cases have no level and no monitoring; no healer has a goal; nothing is counted until a
  healer sets levels. A healer with many closed cases must set each level by hand (AC5's "closed cases with no
  level" count tells them how many).
- New personal data: visitors' emails in `event_signup_request` (no account yet), the instructor's note on a
  monitored case. Neither is purged by this card except through case purge and healer erase; a retention rule for
  event requests is not in the spec (see Security).
- Browser: a pending draft holds one session's clinical entries for one case of one patient until sent, discarded
  or logout.

## API and DTO compatibility

- Every new endpoint is new; no path or verb changes. Two DTOs gain fields; no field is removed or renamed.
- Older UI builds still running in a browser keep working: they ignore the new fields and never call the new
  endpoints.
- The PDF snapshot contract with pdfWorker (`common-dtos`) is unchanged; the level is not added to it.
- `POST /api/admin/invites` keeps its request, response and the `emailSent` meaning. Bulk rows have no `emailSent`;
  `INVITED` means the invite is stored and its email queued (change.md, "Invite emails").

## Security

- Public surface: two `permitAll` routes under `/api/v1/public/event-links/`. Controls: 404 while the global flag is
  off; 256-bit random token; per-IP and per-email rate limit (fails open on a Redis error, like every public rule
  today); one answer and the same database work for every email state; nothing becomes an account or an invite
  until an admin approves; the maximum per link is enforced under a row lock. Abuse that remains: a leaked link can
  fill its own maximum with junk emails; the admin closes the link and rejects them.
- Who invites: `/api/admin/**` stays super-admin-only at the filter chain
  (`app/auth/src/main/java/com/pranicdoc/cph/common/security/SecurityConfig.java:99`), then `HEALER_REG:CREATE`.
  Invites still mint only a plain healer; the bulk path goes through the same HEALER-only invariant
  (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/InviteService.java#createInvite`).
- Cross-healer rules: the bundle checks every id against the signed-in healer before reading any file and answers
  one 404 for any miss, so it cannot leak another healer's report or its existence. Monitoring writes check the
  case's healer against `reviewer_assignment` now, refuse the case's own healer always (a super admin included), and
  load cases by id with an explicit check rather than relying on the tenant filter
  (`app/common/src/main/java/com/pranicdoc/cph/common/tenant/TenantInterceptor.java#preHandle`). The monitoring
  case list returns, for healers the caller reviews now, only case title (medical condition), level, status and
  closure date, the same label the review inbox already shows the instructor
  (`app/review/src/main/java/com/pranicdoc/cph/review/service/SubmissionLabels.java#caseTitle`).
- Tracker, goal and level endpoints take no healer id from the request.
- Device storage: the draft is clinical data in `localStorage`, readable by any script on the origin. Mitigations:
  only the one unsent session, keyed by healer, removed on send, discard and logout, behind its own flag. An
  expired sign-in leaves it until that healer signs in again (open question 10). The service worker caches no API
  response (AC28) and is scoped to static files.
- Audit: level change, goal change, mark, undo, bundle download, bulk invite, link create and close, and each
  approve or reject are `@Auditable`.
- Retention of event-request emails is not defined by the spec; the owner should decide whether decided requests
  are erased after a period.

## Performance

- Progress: one aggregate query per dashboard load over the healer's own cases, with `EXISTS` on sessions and the
  latest review submission; with an index on `healing_case(healer_id, status)` it reads only that healer's closed
  cases. Not cached by design.
- Bundle: up to 30 reports read from R2 one after another and merged with PDFBox in temp-file mode, so memory stays
  small; time is dominated by R2 reads (about 30 x the single-download time). The request thread is held for that
  time; the per-minute PDF limit does not apply, so a second concurrent bundle per healer is refused (409) to
  bound load.
- Bulk invite: 500 rows of inserts in separate short transactions, a few seconds; emails drain from the one-thread
  queue afterwards (SMTP-bound, minutes for 500).
- Public form: bounded by the rate limit; each request is one locked row read, one count and at most one insert.
- Service worker: first load downloads the shell once; later loads are faster offline-capable reads of hashed
  assets. API traffic is unchanged.

## Rollout and rollback

- Deploy with all five flags off (the default, also with no Harness key): no visible change, AC1. Then turn on per
  healer in Harness, slice by slice in the spec's order; event invites need the `global` target on for the public
  form and the admin's own healer id on for the admin screens.
- The manifest and service worker are served to everyone from the first deploy (open question 9); they cache only
  static files.
- Rollback of behaviour: turn the flag off. Endpoints answer 404 again; data stays.
- Rollback of code: migrations are forward-only and additive, so an older build runs against V76 (it ignores the new
  tables and column). A service worker outlives a rollback in browsers that installed it; the rollback build must
  ship a `sw.js` that unregisters itself and clears its caches, kept ready in the ADR.
- Drafts left on devices after a rollback are not sent by the old build; they stay until logout of a build that
  clears them. Acceptable because the flag gates creation.

## Test strategy

- Unit (`app/*`): progress counting over every AC8 state and another healer's cases; programme data from rows
  (AC9); level validation and ownership (AC5); goal validation (AC6); monitoring rule table: assigned reviewer,
  former reviewer, unassigned `CASE:REVIEW` holder, own healer, super admin on others' and own cases, deleted case,
  future date, long note (AC10 to AC12); bundle id checks, limits, duplicate, missing report, storage failure with
  no partial output, page numbers in the index matching the merged file (AC15 to AC17); bulk parsing and per-row
  results with one bad row, row limit, file type (AC18); event link validation, maximum under concurrency, same
  response for every email state, unknown vs expired token (AC19 to AC21, AC23); prefix rate limit (AC22); feature
  gate 404 for each slice with the flag off and for the global key (AC1).
- Server tests (`app/server`, booting the app with Flyway): migration from V71 to V76 on an empty and a seeded
  database (AC4); authorization contract tests for every new controller; `LegacyEndpointCutoverSweepTest` updated;
  purge and healer erase with a monitored case and event rows (`RecordPurgerFullPlanIntegrationTest`,
  `HealerEraseServiceTest`).
- UI (`ui`, Vitest): tracker card states; level picker; monitoring page; bundle picker reorder and download;
  bulk invite result table; event links and requests; public form generic answer and not-accepting answer; each
  entry point hidden with its flag off; offline save only on network errors and not on 4xx; send with the same
  key; 4xx keeps the draft; logout clears drafts; drafts of another healer never sent; banner outside the guards;
  `locales.test.ts` for the new namespace (AC2).
- Service worker: a unit test of its fetch handler that `/cph/**` is never served from cache (AC28).
- Manual, after deploy with flags on for one test healer: 360 px check of every new screen (AC3); Chrome on Android
  install and offline session draft end to end (AC24 to AC26); Tamil switch on each new screen (AC2). The owner runs
  these; the factory cannot.
