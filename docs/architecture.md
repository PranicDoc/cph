# Architecture

cph is the core HealingARK application: a Spring Boot 3.3 API (Java 17, Gradle, `app/`) and a React 19 single-page
app (Vite, `ui/`). Healers keep patients, healing cases, sessions and feedback here; cph asks the separate
pdfWorker service to render case PDFs and the separate creditService to charge for them.

Baseline drafted from the code at commit `5391994e`. Lines marked **[inferred]** were not confirmed in this
repository's code and need the owner's check.

## Components

| Component | Responsibility | Where |
|---|---|---|
| server | The only runnable application: main class, settings, Flyway scripts, email templates, tests that boot the app | `app/server/` (`app/server/src/main/java/com/pranicdoc/cph/CphApplication.java#CphApplication`) |
| common | Shared infrastructure: error handling, audit log, two-level cache, feature flags, rate limiting, tenant filter, JWT and internal-key security basics, tracing | `app/common/` |
| domain | Every JPA entity and repository, entity enums and the DTOs they refer to, for all features | `app/domain/` |
| auth | Sign-in (password, Google), token cookies, invites and self-signup, healer profiles and erasure, the main security filter chain | `app/auth/` (`app/auth/src/main/java/com/pranicdoc/cph/common/security/SecurityConfig.java#securityFilterChain`) |
| patient | Patients, registration links, self-registration, medical history, trash and nightly purge | `app/patient/` |
| healing | Cases, sessions, chakra scans, protocols, feedback, case closure, PDF job creation, protocol sync to open cases | `app/healing/` |
| review | Instructor review of case PDFs: submissions, revisions, comments, decisions, live events (SSE), the pdfWorker completion webhook | `app/review/` |
| masterdata | Chakra, colour and protocol catalogs, protocol xlsx import jobs, bulk wipe | `app/masterdata/` |
| consent | Consent types, policy versions, healer consent records, reading sessions | `app/consent/` |
| rbac | Roles, permission grants, role assignment, the `@rbacAuthz` permission check | `app/rbac/` (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/RbacAuthz.java#hasPermission`) |
| payments | Credit gate (charge per case), proxies to creditService (packages, purchases, subscriptions), Razorpay webhook relay, subscription notices | `app/payments/` |
| notification | Email and WhatsApp channels, the WhatsApp outbox with eager dispatch and sweeper | `app/notification/` |
| admin | Admin API for credit packages and coupons (proxied to creditService) | `app/admin/` |
| analytics | Healer dashboard (counts, trends, queues), cached per healer | `app/analytics/` |
| ui | React SPA for healers, admins, reviewers and patients (self-registration, health form, feedback). Calls the API under `/cph` with cookies | `ui/` (`ui/src/App.tsx`, `ui/src/lib/axios.ts`) |
| deploy | Cloud Run deploy scripts; CI, release and deploy workflows; the E2E workflow, whose Playwright tests (`e2e/`) run as the last Deploy job after a successful deploy to the target environment, or by hand | `deploy/`, `.github/workflows/`, `e2e/` |

## Boundaries

- Module dependencies point only as listed in `app/README.md` and declared in each `app/*/build.gradle`:
  `common` depends on nothing; `domain` on `common`; feature modules on `common`, `domain` and the features
  the table allows (for example `healing` may use `auth`, `notification`, `patient`, `payments`, `review`;
  `masterdata` may use `healing` and `rbac`; `review` may use `admin`, `notification`, `rbac`); `server` on all.
  `common` and `domain` must not call feature modules.
- Every entity and repository lives in `domain`, whichever feature owns it. A feature that needs a type from a
  module it may not depend on moves the type down or inverts the call.
- A few classes sit in another feature's package inside a module, to respect the dependency direction:
  the security filter chain (`com.pranicdoc.cph.common.security`) is in `auth`; `DeclarationMapper`
  (`com.pranicdoc.cph.healing.mapper`) is in `patient`; `MasterDataElevationService` is in `rbac`;
  `AdminCacheController` and `CacheRefreshService` are in `server`.
- Browser calls go through `JwtAuthFilter` (access-token cookie, or the patient's `selfRegToken` cookie) and,
  per endpoint, `@PreAuthorize("@rbacAuthz.hasPermission(<RESOURCE>, <VERB>)")`. SUPADM passes every check.
- Machine calls (`/api/v1/internal/**`: pdfWorker's PDF-completed webhook, Cloud Scheduler sweeps) are
  authenticated only by the `X-Internal-Key` header in a separate filter chain
  (`app/common/src/main/java/com/pranicdoc/cph/common/security/InternalApiKeyFilter.java#doFilterInternal`).
  With no key configured they answer 404.
- The end-to-end cleanup (`/api/v1/internal/e2e/**`) has its own chain, ordered first, which the internal key does
  not open: the configured test healer (`app.e2e.test-healer-id`) gets a 5-minute token and uses it to erase their
  own `E2E Patient-...` patients; every other call is an empty 404 (`docs/adr/0002-e2e-test-data-delete-endpoint.md`).
- The release email (`POST /api/v1/internal/release-news`) has its own chain too, with a key of its own
  (`app.release-news.key`) that opens nothing else. The Deploy workflow calls it when "mail healers" is ticked; the
  app emails its active healers and answers with a count only, because the workflow's log is public.
- Row ownership: `TenantInterceptor` enables the Hibernate `tenantFilter` for the signed-in healer
  (`app/common/src/main/java/com/pranicdoc/cph/common/tenant/TenantInterceptor.java#preHandle`), and services
  also check ownership explicitly (`RecordAccess.requireOwner`).
- No HTTP call to creditService runs inside a database transaction (the credit-gate callers use
  `Propagation.NOT_SUPPORTED`, see
  `app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#postMessageToGeneratePdf`).

## Data stores

- PostgreSQL (`pranic_doc`; Aiven, through PgBouncer in prod): every entity. Schema is owned by Flyway scripts in
  `app/server/src/main/resources/db/migration` (latest V71); Hibernate never changes the schema (`ddl-auto: none`).
  Envers keeps `_aud` history tables; `audit_log` is written asynchronously by `AuditLogWriter`.
- PostgreSQL, shared with pdfWorker under `app.pdf-jobs.transport=db` or `kafka`: `pdf_job` rows are written by
  cph as `DRAFT` with the case snapshot (`healing_case_data`, jsonb); pdfWorker reads these rows and writes
  `status`, `file_url` and `COMPLETED`/`FAILED` itself. Under `rest` only cph reads and writes `pdf_job`: it posts
  the job to pdfWorker and saves the result pdfWorker reports on the webhook (see `docs/flows/pdf-generation.md`).
- Redis: second-level cache behind Caffeine (`TwoLevelCache`, fail-open), Bucket4j rate-limit buckets, review
  live-event fan-out on channel `cph:review-events`, the "out of credits" flag per healer (24 h TTL).
- Cloudflare R2 (bucket `pranicdoc-pdfs`, through `storage-sdk`): generated case PDFs (written by pdfWorker
  **[inferred]**), lab-finding uploads (`lab-findings/<caseId>/...`), pinned review copies
  (`review/<submissionId>/r<n>.pdf`).
- Kafka topic `pdf-jobs` (optional): only when `app.pdf-jobs.transport=kafka`; otherwise publishing is a no-op.

## External dependencies

- pdfWorker: renders case PDFs and calls back `POST /api/v1/internal/pdf-jobs/{jobId}/completed`. Under `db` and
  `kafka` it reads jobs from `pdf_job`; down, PDFs stay in progress. Under `rest` cph posts each job to
  `{PDF_WORKER_URL}/internal/v1/pdf-jobs` through a Resilience4j retry and circuit breaker (`pdfWorker`); down, the
  request answers 503 and the job is `FAILED`, so the healer can generate again.
- creditService (`credit-service.base-url`): credit accounts, deductions, packages, purchases, subscriptions,
  coupons, Razorpay settlement. Deductions use a Resilience4j circuit breaker that fails **open** (the PDF or
  unlock proceeds and a `CREDIT_GATE_FAIL_OPEN` line is logged for reconciliation). Proxy screens error.
- Google OAuth2: optional sign-in for healers who linked their Google account. Down: password sign-in still works.
- SMTP (Spring Mail): invite, welcome, password-reset, review and alert emails, sent after commit and fail-soft.
- WhatsApp Cloud API: patient feedback links, through the outbox (retried up to 3 times, then DLQ).
- Razorpay: payments are settled by creditService; cph verifies and forwards the webhook
  (`/api/webhooks/razorpay`). Checkout is behind the `razorpay-checkout` flag.
- Harness FME: feature flags (`case-review`, `razorpay-checkout`, offer and auto-renew flags). No SDK key: every
  flag takes its configured default.
- GitHub Packages: build-time `common-dtos` (the PDF snapshot contract shared with pdfWorker) and `storage-sdk`.
- Deployed environment under test (`E2E_BASE_URL`: `https://app.healingark.in` now, `https://app-uat.healingark.in` once UAT exists): after each successful deploy to it, the Deploy run's `e2e` job signs in as a dedicated test healer (secrets `E2E_USERNAME`, `E2E_PASSWORD`), registers a made-up patient and checks the patients list. After a pass the run erases that patient (`e2e/reporters/cleanup.mjs`, `docs/adr/0002-e2e-test-data-delete-endpoint.md`). Down, blocked, journey broken or cleanup failed: the `e2e` job and the Deploy run fail, the patient is kept and a mail with the failed step and screenshot goes to `E2E_MAIL_TO` through the `E2E_SMTP_*` server (`.github/scripts/e2e_failure_mail.py`); the deployed version stays live.

## Flows

- Sign-in and healer onboarding: `docs/flows/auth-and-onboarding.md`
- Patient registration and records: `docs/flows/patient-registration.md`
- Healing case and sessions: `docs/flows/healing-case.md`
- Patient feedback and WhatsApp outbox: `docs/flows/patient-feedback.md`
- Case PDF generation: `docs/flows/pdf-generation.md`
- Case review: `docs/flows/case-review.md`
- Master data, protocol import and protocol sync: `docs/flows/masterdata.md`
- Credits and payments: `docs/flows/credits-and-payments.md`
- Consent and legal documents: `docs/flows/consent.md`
- Roles and permissions: `docs/flows/rbac.md`
- Healer dashboard: `docs/flows/dashboard.md`
