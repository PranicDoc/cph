# Change

Revision: 1

The spec's open questions are taken with the spec's own assumptions (level set per case by the healer; every
qualifying case counts; five flags; super admin may monitor but not own cases; monitored count over counted cases
only, 2 per level by configuration; at most 30 cases per bundle and no patient names on cover or index; at most 500
bulk rows; email-only event form with reject; manifest and service worker served to everyone; an expired sign-in
keeps the draft; Hindi, Telugu, Kannada and Malayalam get English text where no translation is written). Two choices
below go beyond the spec and need the owner's eye: bulk and approved invites are emailed through a queue rather than
on the request (see "Invite emails"), and in practice only a super admin can use the admin invite screens, because
`/api/admin/**` is super-admin-only today (see "Who can invite").

## What changes and why

Cross-cutting

- AC1. Before: two kinds of flag exist, per healer and global-by-default; only case review hides endpoints. After:
  five new flags, each default off: `certification_tracker_enabled`, `monitored_cases_enabled`,
  `submission_bundle_enabled`, `event_invites_enabled`, `offline_session_draft_enabled`
  (`features.<name>.default: false`). A new `@RequiresFeature(<flag>)` gate answers 404 for every endpoint of a
  slice whose flag is off. It runs before method security, so a flag-off route is 404 for every caller, unlike the
  case review gate (403 first). The UI learns the five values from `GET /api/v1/auth/me/permissions` and hides each
  entry point while its flag is off.
- AC2. Before: six languages, six namespaces. After: a new `certification` namespace in all six languages plus new
  keys in `nav`; English and Tamil written, the other four carry English text.
- AC3. Every new screen is laid out for 360 px first and checked at that width.
- AC4. Before: last script `V71`. After: `V72` to `V76`, additive only (see "APIs, data, config and flags").

Slice 1: certification progress tracker

- AC5. Before: a case has no level. After: `healing_case.certification_level` (`BASIC`, `ADVANCED`,
  `PSYCHOTHERAPY` or null; `BASIC` is shown as "Simple"), set or cleared by the case's healer with
  `PUT /api/v1/cases/{id}/level` (`CASE:UPDATE`, own unlocked case, row-locked like other case writes). Any other
  value is 400; another healer's case is 404. `CaseResponse` gains `certificationLevel`. The level is not printed on
  the PDF, so setting it does not dismiss an approved review.
- AC6. Before: nothing. After: `GET /api/v1/certification/programmes`, and the signed-in healer's own goal at
  `GET`/`PUT`/`DELETE /api/v1/certification/goal` (`{programmeCode, dueDate}`; both required, unknown code 400).
  The healer id always comes from the sign-in. Stopping deletes the goal row only.
- AC7, AC8. `GET /api/v1/certification/progress` returns, per level of the programme: counted, required, left
  (`max(0, required - counted)`), approved, complete; plus the due date, days left or passed, whether every level is
  complete, and how many closed cases have no level. One native query per read, scoped by
  `healer_id`, no cache, so a delete, reopen or level change shows on the next read. Counted means: the healer's,
  not deleted, `status = 'CLOSED'`, at least one not-deleted session, level not null. Approved means the case's
  latest `review_submission` is `APPROVED`.
- AC9. Programmes and their per-level numbers are rows (`certification_programme`,
  `certification_programme_requirement`); `V72` seeds ACPH 10/10/5. A new programme is an insert, no code.
- UI: a tracker card on the dashboard (programme picker when no goal; progress per level when one is set) and a
  level picker on the case summary screen.

Slice 2: monitored cases

- AC10, AC11. Before: nothing. After: `PUT /api/v1/monitoring/cases/{caseId}` (`{monitoredOn, note}`) and
  `DELETE` on the same path. One row per case in `case_monitoring` (date, note up to 500 characters, marked by,
  marked at); marking again overwrites. A future date or a longer note is 400. Both are audited
  (`MARK_CASE_MONITORED`, `UNMARK_CASE_MONITORED`). `CaseResponse` gains `monitoring` (date and note) so the healer
  sees it on the case; the patient self-service read leaves it null.
- AC12. The service loads the case by id (not deleted, else 404) and allows the call only when the caller is not the
  case's healer and either is the healer's reviewer in `reviewer_assignment` now, or is a super admin now. A former
  reviewer, a `CASE:REVIEW` holder who is not assigned, and the healer are 403. Route guard:
  `@reviewAuthz.canReview()`, as the review inbox uses.
- AC13. The progress response gains per level: monitored (counted cases with a `case_monitoring` row), required
  monitored (`app.certification.required-monitored.<level>`, default 2) and left. Shown only while both the tracker
  and monitoring flags are on for the healer.
- UI: a "Monitoring" page for instructors (`/monitoring`, nav item needs `CASE:REVIEW` and the flag): the healers
  they review now and, per healer, the closed cases with level, closure date, case title (the medical condition, as
  the review inbox shows it) and mark or undo. `GET /api/v1/monitoring/healers` and
  `GET /api/v1/monitoring/healers/{healerId}/cases`, with the same rule as AC12. For a super admin the list is
  every healer who tracks a programme.

Slice 3: submission bundle

- AC14. `GET /api/v1/certification/bundle/cases` (`PDF:READ`): the healer's not-deleted cases whose latest job is
  `COMPLETED` with a file, with level, closure date and review status.
- AC15. `POST /api/v1/certification/bundle` (`PDF:EXPORT`, body `{caseIds: [...]}` in order) streams one
  `application/pdf`: a cover page (healer's current name, the programme when the tracker is on and a goal is set,
  case count, date made), an index (position, level, closure date, start page; no patient name), then each report's
  pages unchanged in the chosen order. cph reads each report from R2 with `StorageObjectReader`, counts its pages,
  writes cover and index with HealingARK's name and colours, and merges with Apache PDFBox. Audited
  (`DOWNLOAD_SUBMISSION_BUNDLE`). No credits.
- AC16. All ids are checked before any file is read: each must be a not-deleted case of the signed-in healer;
  any miss refuses the whole request with the same 404 whether the case is another healer's, deleted or unknown.
- AC17. Empty, more than `app.certification.bundle.max-cases` (30), repeated ids, or an own case without a report:
  400 naming the problem (the case for a missing report). A report object missing in R2 fails the request with a
  clear error and nothing is streamed (the file is built completely before the response starts). A second bundle
  request from the same healer while one is being built is refused with 409, to bound the load.
- UI: a "Submission bundle" page reached from the PDFs page: pick, reorder (buttons, not drag, so it works by touch
  and keyboard), download.

Slice 4: bulk and event invites

- AC18. `POST /api/admin/invites/bulk` (`HEALER_REG:CREATE`, text body or a `.csv`/`.txt` file as multipart):
  split on lines and commas, trim, lower-case for duplicate detection, then one result per row in input order:
  `INVITED`, `ALREADY_REGISTERED`, `INVALID`, `DUPLICATE`, with counts. More than
  `app.invite.bulk.max-rows` (500) rows or another file type: 400 before anything is sent. Each row's invite is
  saved in its own transaction, so one bad row never rolls back another.
- AC19. `POST`/`GET /api/admin/event-links`, `POST /api/admin/event-links/{id}/close`: name, expiry, maximum
  requests, a random 32-byte URL-safe token, created by, closed at. Past expiry or maximum below 1: 400. The list
  shows requests so far and pending.
- AC20, AC21. Public, no sign-in: `GET /api/v1/public/event-links/{token}` says whether the link accepts requests
  (and its name when it does); `POST /api/v1/public/event-links/{token}/requests` with `{email}`. An open link stores
  one `PENDING` request per email (case-insensitive) and always answers the same 202 body, for a new, registered,
  invited or repeated email; the same database work runs in each case, and a repeat neither adds a row nor counts
  towards the maximum. The link row is locked while counting, so two requests cannot pass the maximum. Expired,
  closed, full or unknown token: the same "not accepting requests" answer (410) and nothing stored. Invalid email:
  400. `POST /api/v1/auth/signup` is untouched.
- AC22. `RateLimitFilter` gains prefix rules for `/api/v1/public/event-links/`: per IP and per body email,
  `app.ratelimit.event-signup.per-minute` (default 5). Over the limit: 429, nothing stored.
- AC23. `GET /api/admin/event-links/{id}/requests`, `POST .../requests/approve` and `.../reject` with a list of
  ids. Approve runs the same invite as AC18 per request (or marks it `ALREADY_REGISTERED`); reject sends nothing.
  Each request records who decided and when; deciding a decided request changes nothing and sends nothing.
- UI: the healer-registration admin screen gains "Bulk invite" and "Event links" tabs; the public form is a new
  route `/join/:token` under the public layout.

Slice 5: offline session draft

- AC24. `ui/public/manifest.webmanifest` (name HealingARK, 192 and 512 px icons, `start_url: /`,
  `display: standalone`) linked from `ui/index.html`, and a hand-written `ui/public/sw.js` registered from
  `ui/src/main.tsx`. nginx serves both with `no-cache`.
- AC25. When the healer's offline-draft flag is on and the session submit fails with no response (offline, DNS,
  connection refused, timeout), the wizard saves `{caseId, payload, idempotencyKey, savedAt}` in `localStorage`
  under the signed-in healer's id and shows "Saved on this device; it will be sent when the connection returns". A
  response with a status (4xx, 5xx) is not offline and behaves as today. One draft per case; a newer offline
  submit replaces an unsent older one. A banner at the app root lists pending drafts, so it shows even when the app
  is reopened offline and the route guards are on the sign-in page.
- AC26. A sender runs on the `online` event and on sign-in, for the signed-in healer's drafts only, one at a time,
  with the draft's own `Idempotency-Key`, so the server's replay rule keeps exactly one session. 2xx removes the
  draft and shows "Session sent". 4xx keeps it and shows the error, with "Open" (back to the case's session screen,
  form filled from the draft) and "Discard".
- AC27. `AuthContext.logout` removes every draft before calling the server. An expired sign-in does not. Drafts of
  one healer are never read under another's sign-in.
- AC28. The service worker never answers `/cph/**` (API) from a cache and never stores API responses; it caches
  only the app shell (`index.html`, network-first) and hashed `/assets/*` (cache-first).

## Design choices

| Decision | Chosen | Rejected, and why |
|---|---|---|
| Where a case's level lives | Column `certification_level` on `healing_case` (and `_aud`), set by the healer | Healer's `healing_level`: one level for all of a healer's cases, wrong for a mix. Book-page fields: free text, a case can have several. |
| Flag gate | New `@RequiresFeature(flag)` aspect at highest precedence, 404 for every caller | Reusing `CaseReviewGateAspect`'s lowest precedence: AC1 asks for 404 on every flag-off endpoint; that order gives 403 first. One annotation per flag: five copies of the same aspect. |
| Public event flag without a signed-in healer | Evaluate with a fixed traffic key `global` (configured once in Harness) | Today's rule (no healer means off): the public form could never be on with an SDK key. |
| How flags reach the UI | Five more booleans on `MyPermissionsResponse` | A separate flags endpoint: a second call on every page load; the UI already reads flags here. |
| Monitoring storage | Table `case_monitoring` (one row per case, FK to `healing_case`, Envers-audited), written by the reviewer | Columns on `healing_case`: the reviewer would write another healer's tenant entity and its history mixes healer and reviewer edits. |
| Where the code lives | Tracker, level, bundle in `healing` (`com.pranicdoc.cph.healing.certification`); monitoring in `review` (`com.pranicdoc.cph.review.monitoring`); bulk and event invites in `auth`; entities and repositories in `domain` | A new `certification` module: a new Gradle module and dependency row for three small services; `healing` may already use `review`. Monitoring in `healing`: the reviewer rules live in `review`. |
| Tracker caching | No cache; one aggregate query per read | `@Cacheable` like the dashboard: AC8 requires no stale count, and every case write would have to evict it. |
| Bundle building | cph merges the stored reports with Apache PDFBox and writes cover and index itself, built fully (temp-file backed) before streaming | A pdfWorker job: the spec rules out pdfWorker and `common-dtos` changes. Streaming page by page: a storage failure midway would send a partial file (AC17). |
| Bundle ownership check | All ids checked before any read; one 404 for any miss | Per-case 403 vs 404: tells the caller which ids exist. |
| Invite emails (bulk and approve) | Rows are saved at once and each invite email goes to a dedicated one-thread mail queue after commit; the row says `INVITED` once the invite is stored and queued | Sending each email on the request like the single invite: 500 rows at about 1 s of SMTP each is over 8 minutes, past proxy and Cloud Run timeouts. The shared notification queue (500 slots): one bulk run could fill it and drop other mail. Cost: an SMTP failure is logged, not shown in the table. |
| Who can invite | Keep the endpoints under `/api/admin/**`, so the filter chain still lets only a super admin in, then `HEALER_REG:CREATE` | Moving them out of `/api/admin`: widens who can send invites, a separate decision for the owner. |
| Event link token | Random 32 bytes, stored as is, like invite tokens, unique index | Storing only a hash: the admin could not copy the link again from the list. |
| Event requests for registered emails | Stored like any other, resolved at approval | Dropping them silently: the visible row count and timing would differ by email state (AC20). |
| Rate limit for token paths | Prefix rules in `RateLimitFilter`, same buckets and fail-open | A new filter: duplicates the client IP and body handling. |
| Offline storage | `localStorage`, one key per healer and case | IndexedDB: needs a wrapper or library and is not in jsdom for tests; one draft is a few kB. |
| Service worker | Hand-written `ui/public/sw.js`, no new dependency | `vite-plugin-pwa`/Workbox: a build plugin and dependency for two cache rules; harder to show it caches no API data. |
| Draft notice when reopened offline | Banner at the app root, outside the route guards | Inside the healer layout: offline start fails `/auth/me` and the guards show the sign-in page, so it would never show. |
| UI looks | New screens are one shared component each; entry points are added to the new view and the revamp (dashboard card, case level picker, nav items, admin tabs) | Building each screen twice: the classic look is only a kill switch (`VITE_NEW_VIEW=off`) and gets no entry points. |

## APIs, data, config and flags

New endpoints (all 404 while their slice's flag is off for the caller; public ones while the global value is off):

- Tracker: `GET /api/v1/certification/programmes`, `GET|PUT|DELETE /api/v1/certification/goal`,
  `GET /api/v1/certification/progress` (`CASE:READ`; goal writes `CASE:UPDATE`); `PUT /api/v1/cases/{id}/level`
  (`CASE:UPDATE`).
- Monitoring: `PUT|DELETE /api/v1/monitoring/cases/{caseId}`, `GET /api/v1/monitoring/healers`,
  `GET /api/v1/monitoring/healers/{healerId}/cases` (`@reviewAuthz.canReview()` plus the AC12 row rule).
- Bundle: `GET /api/v1/certification/bundle/cases` (`PDF:READ`), `POST /api/v1/certification/bundle`
  (`PDF:EXPORT`).
- Invites: `POST /api/admin/invites/bulk` (JSON text or multipart file); `POST|GET /api/admin/event-links`,
  `POST /api/admin/event-links/{id}/close`, `GET /api/admin/event-links/{id}/requests`,
  `POST /api/admin/event-links/{id}/requests/approve|reject` (`HEALER_REG:CREATE`; reads `HEALER_REG:READ`).
- Public: `GET /api/v1/public/event-links/{token}`, `POST /api/v1/public/event-links/{token}/requests`
  (`permitAll`, rate limited).

Changed contracts (additive):

- `MyPermissionsResponse` gains `certificationTrackerEnabled`, `monitoredCasesEnabled`,
  `submissionBundleEnabled`, `eventInvitesEnabled`, `offlineSessionDraftEnabled`.
- `CaseResponse` gains `certificationLevel` and `monitoring` (`{monitoredOn, note}` or null).

Migrations:

- `V72__certification_programme.sql`: `certification_programme`, `certification_programme_requirement`
  (programme, level, required cases), seeded ACPH: BASIC 10, ADVANCED 10, PSYCHOTHERAPY 5.
- `V73__healer_certification_goal.sql`: one row per healer (programme, due date).
- `V74__healing_case_certification_level.sql`: nullable column on `healing_case` and `healing_case_aud`, check
  constraint like `ck_healer_healing_level`; index on `(healer_id, status)` if not present.
- `V75__case_monitoring.sql`: `case_monitoring` and `case_monitoring_aud`, unique `healing_case_id`.
- `V76__event_signup.sql`: `event_signup_link`, `event_signup_request` (unique link + lower(email)).

Configuration (`application.yaml`):

- `features.certification-tracker.default`, `features.monitored-cases.default`,
  `features.submission-bundle.default`, `features.event-invites.default`, `features.offline-session-draft.default`,
  all `false`; `features.global-traffic-key: global`.
- `app.certification.required-monitored.basic|advanced|psychotherapy: 2`, `app.certification.bundle.max-cases: 30`,
  `app.monitoring.note-max-length: 500`, `app.invite.bulk.max-rows: 500`,
  `app.ratelimit.event-signup.per-minute: 5`.

Dependencies: `org.apache.pdfbox:pdfbox` (3.x) in the root `build.gradle` versions and `app/healing/build.gradle`.
No UI dependency.

## Files expected to change

Backend, common and domain:

- `app/common/src/main/java/com/pranicdoc/cph/common/feature/FeatureFlags.java` (edit: five flags, global key)
- `app/common/src/main/java/com/pranicdoc/cph/common/feature/RequiresFeature.java` (new)
- `app/common/src/main/java/com/pranicdoc/cph/common/feature/FeatureGateAspect.java` (new)
- `app/common/src/main/java/com/pranicdoc/cph/common/ratelimit/RateLimitFilter.java` (edit: prefix rules)
- `app/domain/src/main/java/com/pranicdoc/cph/healing/model/HealingCase.java` (edit: level)
- `app/domain/src/main/java/com/pranicdoc/cph/certification/model/*.java` (new: programme, requirement, goal)
- `app/domain/src/main/java/com/pranicdoc/cph/certification/repository/*.java` (new)
- `app/domain/src/main/java/com/pranicdoc/cph/review/model/CaseMonitoring.java` (new) and its repository (new)
- `app/domain/src/main/java/com/pranicdoc/cph/auth/model/EventSignupLink.java`, `EventSignupRequest.java` (new)
  and repositories (new)
- `app/domain/src/main/java/com/pranicdoc/cph/healing/repository/CaseRepository.java` (edit: progress and
  bundle-case queries)

Backend, features:

- `app/healing/src/main/java/com/pranicdoc/cph/healing/controller/CaseController.java` (edit: level endpoint)
- `app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java` (edit: set level, response
  fields)
- `app/healing/src/main/java/com/pranicdoc/cph/healing/dto/CaseResponse.java` (edit)
- `app/healing/src/main/java/com/pranicdoc/cph/healing/certification/*.java` (new: controller, progress service,
  goal service, bundle service, cover and index writer, DTOs)
- `app/healing/build.gradle`, `app/build.gradle` (edit: PDFBox)
- `app/review/src/main/java/com/pranicdoc/cph/review/monitoring/*.java` (new: controller, service, DTOs)
- `app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/InviteService.java` (edit: a non-throwing
  per-row invite used by bulk and approve, queued email)
- `app/auth/src/main/java/com/pranicdoc/cph/auth/controller/AdminBulkInviteController.java`,
  `AdminEventLinkController.java`, `PublicEventSignupController.java` (new)
- `app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/BulkInviteService.java`,
  `EventSignupService.java` (new)
- `app/auth/src/main/java/com/pranicdoc/cph/common/security/SecurityConfig.java` (edit: permit
  `/api/v1/public/event-links/**`)
- `app/auth/src/main/java/com/pranicdoc/cph/auth/service/HealerEraseService.java` (edit: erase goal, detach
  monitoring and event rows)
- `app/patient/src/main/java/com/pranicdoc/cph/patient/service/RecordPurger.java` (edit: erase `case_monitoring`
  before cases)
- `app/notification/src/main/java/com/pranicdoc/cph/notification/config/NotificationChannelsConfig.java` (edit:
  bulk mail executor)
- `app/rbac/src/main/java/com/pranicdoc/cph/rbac/dto/MyPermissionsResponse.java`,
  `app/rbac/src/main/java/com/pranicdoc/cph/rbac/service/MyPermissionsService.java` (edit)
- `app/server/src/main/resources/application.yaml` (edit), `app/server/src/main/resources/db/migration/V72__...`
  to `V76__...` (new)
- Tests beside each, plus `app/server/src/test/java/com/pranicdoc/cph/rbac/LegacyEndpointCutoverSweepTest.java`
  (edit: new controllers)

UI:

- `ui/src/components/Sidebar.tsx`, `ui/src/lib/adminAccess.ts`, `ui/src/config/healerNavItems.ts` (edit: new
  features and the Monitoring item)
- `ui/src/hooks/useMyPermissions.ts` (edit: types)
- `ui/src/ui-new/pages/NewDashboard.tsx`, `ui/src/ui-new/screens/healer/Dashboard.tsx` (edit: tracker card)
- `ui/src/ui-new/pages/NewCaseSummary.tsx`, `ui/src/ui-new/screens/healer/cases/CaseSummaryScreen.tsx` (edit:
  level picker, monitored badge)
- `ui/src/pages/PdfList.tsx`, `ui/src/ui-new/screens/healer/reports/PdfReportsScreen.tsx` (edit: bundle link)
- `ui/src/ui-new/admin/NewHealerRegistrationPage.tsx`, `ui/src/ui-new/screens/admin/HealerRegistrationScreen.tsx`
  (edit: tabs)
- Following the existing layout (there is no `features/` folder): `ui/src/components/certification/**`,
  `ui/src/components/monitoring/**`, `ui/src/components/eventInvites/**` (new components);
  `ui/src/hooks/useCertification*.ts`, `useMonitoring*.ts`, `useEventLinks.ts`, `useBulkInvite.ts` (new);
  `ui/src/ui-new/screens/healer/certification/BundleScreen.tsx`,
  `ui/src/ui-new/screens/reviews/MonitoringScreen.tsx`, `ui/src/ui-new/screens/auth/EventJoinScreen.tsx` (new);
  `ui/src/lib/offlineDrafts.ts`, `ui/src/components/OfflineDraftBanner.tsx` (new); tests beside each
- `ui/src/App.tsx` (edit: `/monitoring`, `/certification/bundle`, `/join/:token`, draft banner),
  `ui/src/revamp/screens.tsx` (edit if the new routes are wrapped)
- `ui/src/hooks/useHealingSessionWizard.ts` (edit: offline save), `ui/src/context/AuthContext.tsx` (edit: clear
  drafts on logout, send on sign-in)
- `ui/src/main.tsx` (edit: register service worker), `ui/index.html` (edit: manifest link)
- `ui/public/manifest.webmanifest`, `ui/public/sw.js`, `ui/public/icon-192.png`, `ui/public/icon-512.png` (new)
- `ui/nginx.conf` (edit: `no-cache` for `sw.js` and the manifest, manifest content type)
- `ui/src/i18n/languages.ts` (edit: namespace), `ui/src/i18n/locales/{en,ta,hi,te,kn,ml}/certification.json`
  (new), `ui/src/i18n/locales/*/nav.json` (edit)

Docs:

- `docs/architecture.md` (edit: public endpoint prefix, PDFBox, service worker, new flags, latest migration V76)
- `docs/flows/healing-case.md`, `docs/flows/dashboard.md`, `docs/flows/auth-and-onboarding.md`,
  `docs/flows/case-review.md`, `docs/flows/pdf-generation.md`, `docs/flows/rbac.md`,
  `docs/flows/patient-registration.md` (edit)
- `docs/flows/certification.md` (new: tracker, monitoring, bundle). It cannot be added to the flow map in
  `factory.config.yml` during this run; the owner can map it afterwards.
- `docs/adr/0003-public-event-signup.md`, `docs/adr/0004-installable-app-and-offline-session-draft.md` (new)

## ADR

ADR needed: (1) a public, unauthenticated endpoint that stores visitors' emails and leads to invites, with its
token, flag and rate-limit rules (`docs/adr/0003-public-event-signup.md`); (2) making the app installable with a
service worker and keeping a patient's session data on the device until sent, including how a bad service worker
is retired (`docs/adr/0004-installable-app-and-offline-session-draft.md`). Adding PDFBox to cph is recorded in
`docs/architecture.md`, not an ADR.
