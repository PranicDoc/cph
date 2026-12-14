# Change

Revision: 2. Answers the owner's four inline comments on PR 228 (revision 1 lines 15, 64, 68 and 80):

- **Line 15, one endpoint for an id or a patient code, not exposed anywhere.** The delete is now
  `DELETE /api/v1/internal/e2e/patients/{patientIdOrPatientCode}`: a UUID is read as a patient id, anything else
  as a patient code (`PT-...`), so the owner can delete a kept patient by hand with the code shown in the patients
  list (new AC12). "Not exposed anywhere" is read as: hidden from the API documentation in every environment, never
  called or linked by the UI, every refusal the same empty 404 as an unknown path, and the endpoint's address and
  tokens never printed in the job log, summary or email (new AC13).
- **Line 64, nothing hard coded.** Read as applying to the test healer id and every other value the cleanup
  relies on: none is written in code, a committed configuration file, `e2e/` or a workflow. The owner supplies the
  test healer id as a secret; tokens are signed with the app's existing JWT secret. If "it" meant something else,
  say so.
- **Line 68, a short-lived token, no key.** The stored cleanup key (`E2E_CLEANUP_KEY`, on the server and in
  GitHub) is gone. The app issues a delete token that lives 5 minutes, only to the signed-in test healer, and the
  delete accepts only that token.
- **Line 80, strict to the configured test healer id.** Kept: `app.e2e.test-healer-id` is read from the server's
  configuration (`${E2E_TEST_HEALER_ID:}` in `application.yaml`, value supplied by the owner as a secret in the VM
  `.env` or the Cloud Run secrets, never committed). Both the token request and the delete check it; with it unset,
  both answer 404.

`spec.md` is revised to match (AC4, AC5, AC9, AC11, new AC12 and AC13, non-goals, open questions).

## What changes and why

Four parts: a token request and a delete in the app, both machine-only and hidden; a Playwright reporter that
uses them after a fully passing run; and a workflow step that mails the owner when the job fails.

- **AC1, passing run deletes its own data.** Before: the patient, case, declaration, snapshot and history rows
  stay in the target database for good. After: the test records the `patientId` it gets back from
  `POST /api/v1/patients/register`. When the whole Playwright run has finished and passed, a new reporter
  (`e2e/reporters/cleanup.ts`, `onEnd`) signs in as the test healer with `POST /api/v1/auth/login` (the
  `E2E_USERNAME` and `E2E_PASSWORD` the step already has), asks for a delete token with
  `POST /api/v1/internal/e2e/token`, and sends `DELETE /api/v1/internal/e2e/patients/{patientId}` with
  `Authorization: Bearer <token>`. The app erases the patient with `RecordPurger.purgePatient`, the same hard erase
  the nightly purge uses: no trash, no `_aud` rows left. The reporter prints
  `Deleted this run's test data: E2E Patient-<run>-<attempt> (<id>)` to the job log.
- **AC2, failing run keeps its data.** Before: same as a pass (nothing deleted). After: when the run's status
  is anything but `passed` (failed, timed out, interrupted), the reporter signs in to nothing, asks for no token,
  deletes nothing, and prints `Test data kept for investigation: E2E Patient-<run>-<attempt> (<id>)` when the test
  recorded them. If the job fails before Playwright starts, no patient exists and no message is needed.
- **AC3, only its own data.** The id comes from this attempt's own registration response, so the delete names
  exactly one patient. Older runs' patients and an earlier failed attempt's patient are never named.
- **AC4, never a real healer's or patient's data.** Whether reached by id or by code, the app refuses unless the
  patient's `healer_id` equals the configured test healer id and the name has the end-to-end form (`first_name` =
  `E2E`, `last_name` matching `Patient-` followed by letters, digits and hyphens). A service test proves both
  refusals for an id and for a code.
- **AC5, refused without a valid delete token.** A new filter chain on `/api/v1/internal/e2e/**`, ordered before the
  existing internal chain, admits two things only:
  - the token request, when the `accessToken` sign-in cookie is a valid sign-in of an active healer whose id
    equals the configured test healer id (the same checks `JwtAuthFilter` makes, including a sign-in older than the
    last password change). The answer is `{ "token": ..., "expiresInSeconds": 300 }`: a JWT of a new type
    `E2E_CLEANUP`, subject the test healer id, signed with the app's existing JWT key, valid 5 minutes;
  - the delete, when `Authorization: Bearer` carries such a token, unexpired, whose subject equals the configured
    test healer id.

  Everything else under the path, including any healer's sign-in cookie on the delete, an access token as the
  bearer, an `INTERNAL_API_KEY`, or an unset test healer id, gets an empty 404. The token opens nothing else:
  `JwtAuthFilter` reads tokens only from cookies and authenticates no unknown token type.
- **AC6, a failed delete is not silent.** If the sign-in, the token request or the delete answers anything but
  success, cannot be reached, or the test passed without recording a patient id, the reporter prints
  `::error::Deleting this run's test data failed (<step>: <status or error class>): E2E Patient-...` and returns
  status `failed` from `onEnd`, so `npx playwright test` exits non-zero, the job and the Deploy run fail, and the
  failure mail is sent (tests passed, cleanup failed, no screenshot). The deploy is not rolled back.
- **AC7, mail on failure.** A new last step, `if: failure()`, runs a Python script (standard library only:
  `email`, `smtplib`, `json`) that builds one message from `playwright-report/results.json`, the state file the
  reporter writes, and the outcomes of the earlier steps, and sends it to `E2E_MAIL_TO`. Subject:
  `HealingARK end-to-end tests failed: <target> <version or "run by hand">`. Body: the failed test, the failed
  step in plain words (the four journey steps, or the pre-test step that failed, or "cleanup after a passing
  run"), the first line of the failing assertion, the kept patient's made-up name and id, and the run link. The
  masked `failure.png` is attached when there is one.
- **AC8, no mail on a pass.** The mail step runs only on `failure()`.
- **AC9, no secrets leak.** Recipient and mail settings are GitHub secrets, passed by `deploy.yml`. "Check target
  and credentials" also fails, naming the secret, when any of `E2E_MAIL_TO`, `E2E_SMTP_HOST`, `E2E_SMTP_PORT`,
  `E2E_SMTP_USER` or `E2E_SMTP_PASSWORD` is empty. The cleanup needs no new GitHub secret. The token is held only in
  the reporter's memory and sent only in a request header; it is never printed, attached to a test, or written to
  the state file or a report. The test healer id is only in the server's secret configuration. The script
  replaces any occurrence of the test healer's username or password and the mail settings in the body with `***`.
- **AC10, mail failure.** The screenshot upload stays before the mail step, so it is unaffected. A send error
  prints `::error::the failure email could not be sent (<exception class>)`, without the exception text, which
  can carry the address. The job is already failed.
- **AC11, rest unchanged.** The journey, step names, target check, screenshot artifact, summary and Node 20 stay
  as they are. Two deliberate differences from the earlier card, for the owner to accept: after a pass the
  Playwright process also makes three plain HTTP requests to the target URL (sign-in, token, delete), not through
  the browser page; and the job contacts the mail server.
- **AC12, by hand by patient code.** The owner signs in as the test healer (for example with `curl` and the
  sign-in cookie), asks for a token, and calls the delete with the patient code read in the patients list. Same
  guards, same 204 or 404.
- **AC13, not exposed.** The controller carries `@Hidden`, so it is left out of the OpenAPI document wherever the
  documentation is switched on (it is already off in production). The UI never calls these paths. Refusals are an
  empty 404. Log and mail lines name the patient and the outcome, never the address or a token.

## Design choices

| Decision | Chosen | Rejected, and why |
|---|---|---|
| Who runs the delete | A Playwright reporter's `onEnd`, inside `npx playwright test` (owner's decision) | A separate `curl` workflow step: owner chose the Playwright run; `test.afterAll`: runs per file and also after a failed test; a teardown project: runs after failures too and shows up as an extra test in the results and summary (AC11); `globalTeardown`: cannot see whether the tests passed |
| How "passed" is known | `onEnd(result)` with `result.status === 'passed'` and at least one test run | Reading `results.json` afterwards: the JSON reporter writes it in its own `onEnd`, with no ordering guarantee |
| Which patient | The `patientId` from this attempt's registration response, handed to the reporter as a test attachment; by hand, the id or the patient code | Delete by name: an exact id cannot hit another attempt's patient (AC3); the name is still checked by the app as a second guard |
| One path for id and code | Parse the segment as a UUID, otherwise look it up as `patient_code` (unique, upper-cased before the lookup) | Two endpoints or a query parameter: the owner asked for one endpoint taking either |
| How the app knows the test healer | Setting `app.e2e.test-healer-id`, read from `E2E_TEST_HEALER_ID`, which the owner supplies to the server as a secret; no value committed (owner's decision) | A value in a committed config file or in code: the repository is public and the owner asked for nothing hard coded; resolving the healer from the username the job sends: CI would decide which healer's data may be deleted; a role or flag in the database: needs a migration and an admin screen for one account |
| Credential | A short-lived token (5 minutes, type `E2E_CLEANUP`, signed with the existing `app.jwt.secret`) issued only to the signed-in test healer (owner's decision) | A stored cleanup key: the owner asked for no key; the existing `INTERNAL_API_KEY`: shared with pdfWorker and Cloud Scheduler, it would give CI the PDF callback, sweeps and protocol sync; the test healer's sign-in cookie on the delete itself: a long-lived browser credential would then open a hard delete, and a cookie is sent by browsers on their own; a single-use token: needs a store (Redis or a table) for little gain at 5 minutes; giving the test healer `PATIENT:DELETE`: only soft deletes into the trash (AC1); super admin credentials in CI: far too powerful; a database connection from CI: refused by the owner and the earlier card |
| Where the token is obtained | In the reporter, after a pass, with its own sign-in request | In the test through the browser: the token would pass through the test's attachments or a file; on a failed run no token should exist at all |
| Refusal answer | One empty 404 for every refusal: no or bad token, no sign-in, other healer, test healer id unset, patient missing, other healer's patient, wrong name | 401 or 403: would show the endpoint exists and, past the token, that the patient exists (AC5, AC13) |
| Mail sender | Python standard-library script `.github/scripts/e2e_failure_mail.py`, taken from a sparse checkout of the workflow's own commit (`github.workflow_sha`) at the start of the job | A third-party send-mail action: third-party code would get the SMTP password in a public repo; `nodemailer` in `e2e/`: needs `npm ci` and the deployed version's `e2e/` folder, which is missing when the version has no tests or the job fails earlier (AC7); the app's own SMTP: the app may be the thing that is down |
| Job-level timeout | Give "Run end-to-end tests" its own `timeout-minutes: 10` inside the job's 15 | Relying on the job limit: a job that hits it is cancelled, and `failure()` steps (the mail) do not run |
| Record of the delete | One INFO line in the app log with the patient id and code; one for each token issued | A new `audit_log` row: one more row per deploy for data that is being cleaned up; the owner can ask for it |

## APIs, data, config and flags

- New: `POST /api/v1/internal/e2e/token`, `accessToken` cookie of the test healer. 200 with
  `{ "token", "expiresInSeconds" }`; empty 404 otherwise.
- New: `DELETE /api/v1/internal/e2e/patients/{patientIdOrPatientCode}`, header `Authorization: Bearer <token>`.
  204 deleted; empty 404 for every refusal. No body.
- Both are in a controller marked `@Hidden` (not in the API documentation).
- New `JwtService` method issuing the `E2E_CLEANUP` token; `JwtAuthFilter` unchanged (it ignores the new type).
- New app settings in `application.yaml`: `app.e2e.test-healer-id: ${E2E_TEST_HEALER_ID:}` (empty by default,
  which keeps both endpoints off) and `app.e2e.token-ttl: ${E2E_TOKEN_TTL:PT5M}`. No value of the id is committed.
- New `PatientRepository` native queries reading `id`, `healer_id`, `first_name`, `last_name` of one patient by
  id or by `patient_code`, soft-deleted rows included and no tenant filter, like the erase queries beside them.
- New GitHub secrets: `E2E_MAIL_TO`, `E2E_SMTP_HOST`, `E2E_SMTP_PORT`, `E2E_SMTP_USER`, `E2E_SMTP_PASSWORD`. Port
  465 means implicit TLS, any other port STARTTLS. New server secret: `E2E_TEST_HEALER_ID`.
- New env for the Playwright step: `E2E_STATE_FILE` (`$RUNNER_TEMP/e2e-run.json`, outside `test-results/`, so
  never uploaded; holds the made-up name, the id and the cleanup outcome, never a token).
- No migration, no new permission, no feature flag.

## Files expected to change

- `app/patient/src/main/java/com/pranicdoc/cph/patient/controller/E2eTestDataController.java`: new (`@Hidden`,
  token and delete).
- `app/patient/src/main/java/com/pranicdoc/cph/patient/service/E2eTestDataService.java`: new (resolve id or code,
  checks, then `RecordPurger.purgePatient`).
- `app/auth/src/main/java/com/pranicdoc/cph/common/security/E2eCleanupSecurityConfig.java`: new filter chain.
- `app/auth/src/main/java/com/pranicdoc/cph/common/security/E2eCleanupAuthFilter.java`: new (sign-in cookie for
  the token request, bearer token for the delete, 404 otherwise).
- `app/common/src/main/java/com/pranicdoc/cph/common/security/JwtService.java`: edit (issue the `E2E_CLEANUP`
  token).
- `app/domain/src/main/java/com/pranicdoc/cph/patient/repository/PatientRepository.java`: edit (two queries).
- `app/server/src/main/resources/application.yaml`: edit (two settings).
- `app/patient/src/test/java/com/pranicdoc/cph/patient/service/E2eTestDataServiceTest.java`: new.
- `app/patient/src/test/java/com/pranicdoc/cph/patient/controller/E2eTestDataControllerTest.java`: new.
- `app/auth/src/test/java/com/pranicdoc/cph/common/security/E2eCleanupAuthFilterTest.java`: new.
- `app/common/src/test/java/com/pranicdoc/cph/common/security/JwtServiceTest.java`: new (no test of `JwtService`
  exists yet).
- `app/server/src/test/java/com/pranicdoc/cph/rbac/LegacyEndpointCutoverSweepTest.java`: edit (exempt the new
  controller, with its reason).
- `e2e/tests/register-patient.spec.ts`: edit (attach the planned name, then the returned id).
- `e2e/reporters/cleanup.ts`: new; `e2e/reporters/cleanup.test.mjs` or equivalent: new.
- `e2e/playwright.config.ts`: edit (add the reporter).
- `e2e/package.json`: edit (script that runs the reporter and summary unit tests).
- `.github/scripts/e2e_failure_mail.py`, `.github/scripts/test_e2e_failure_mail.py`: new.
- `.github/workflows/e2e.yml`: edit (mail secrets, checks, sparse checkout, step timeout, env, mail step).
- `.github/workflows/deploy.yml`: edit (pass the mail secrets).
- `.github/workflows/ci.yml`: edit (a small job running the Python and Node script tests).
- `docs/flows/patient-registration.md`, `docs/flows/auth-and-onboarding.md`, `docs/architecture.md`: edit.
- `docs/adr/0002-e2e-test-data-delete-endpoint.md`: new.

## ADR

ADR needed: production exposes a hidden, machine-only endpoint that hard deletes end-to-end test patients by id or
patient code, opened only by a 5-minute token the app issues to the one configured test healer, called by the
Playwright run after a pass and by the owner by hand. It extends ADR 0001 (end-to-end tests after deploy).
