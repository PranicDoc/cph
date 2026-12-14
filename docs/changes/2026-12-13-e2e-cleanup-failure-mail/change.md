# Change

Revision: 1. Follows the owner's decision given with this run: the Playwright run itself deletes the test data
after a pass, by calling a new locked-down hard delete in the app that can only remove the test account's E2E
patients; CI never connects to a database.

## What changes and why

Three parts: a machine-only delete endpoint in the app, a Playwright reporter that calls it after a fully
passing run, and a workflow step that mails the owner when the job fails.

- **AC1, passing run deletes its own data.** Before: the patient, case, declaration, snapshot and history rows
  stay in the target database for good. After: the test records the `patientId` it gets back from
  `POST /api/v1/patients/register`. When the whole Playwright run has finished and passed, a new reporter
  (`e2e/reporters/cleanup.ts`, `onEnd`) sends `DELETE /api/v1/internal/e2e/patients/{patientId}` to the target
  URL with the `X-E2E-Cleanup-Key` header. The app erases the patient with `RecordPurger.purgePatient`, the same
  hard erase the nightly purge uses: no trash, no `_aud` rows left. The reporter prints
  `Deleted this run's test data: E2E Patient-<run>-<attempt> (<id>)` to the job log.
- **AC2, failing run keeps its data.** Before: same as a pass (nothing deleted). After: when the run's status
  is anything but `passed` (failed, timed out, interrupted), the reporter deletes nothing and prints
  `Test data kept for investigation: E2E Patient-<run>-<attempt>` when the test recorded a name. If the job fails
  before Playwright starts, no patient exists and no message is needed.
- **AC3, only its own data.** The id comes from this attempt's own registration response, so the delete names
  exactly one patient. Older runs' patients and an earlier failed attempt's patient are never named.
- **AC4, never a real healer's or patient's data.** The app refuses unless the patient's `healer_id` equals the
  configured test healer id (`E2E_TEST_HEALER_ID`) and the name has the end-to-end form (`first_name` = `E2E`,
  `last_name` matching `Patient-` followed by letters, digits and hyphens). Refusals and a missing patient give the
  same 404, so the answer never confirms that a patient exists. A service test proves both refusals.
- **AC5, refused without the right credential.** The endpoint sits in its own security filter chain on
  `/api/v1/internal/e2e/**`, ordered before the existing internal chain, that accepts only the new cleanup key:
  404 when the app has no key configured, 401 when the header is missing or wrong, as other internal endpoints
  do. A healer's session (the test healer's included) and the general `INTERNAL_API_KEY` do not open it.
- **AC6, a failed delete is not silent.** If the delete answers anything but 204, cannot be reached, or the test
  passed without recording a patient id, the reporter prints
  `::error::Deleting this run's test data failed (<reason>): E2E Patient-...` and returns status `failed` from
  `onEnd`, so `npx playwright test` exits non-zero, the job and the Deploy run fail, and the failure mail is sent
  (tests passed, cleanup failed, no screenshot). The deploy is not rolled back.
- **AC7, mail on failure.** A new last step, `if: failure()`, runs a Python script (standard library only:
  `email`, `smtplib`, `json`) that builds one message from `playwright-report/results.json`, the state file the
  reporter writes, and the outcomes of the earlier steps, and sends it to `E2E_MAIL_TO`. Subject:
  `HealingARK end-to-end tests failed: <target> <version or "run by hand">`. Body: the failed test, the failed
  step in plain words (the four journey steps, or the pre-test step that failed, or "cleanup after a passing
  run"), the first line of the failing assertion, the kept patient's made-up name, and the run link. The
  masked `failure.png` is attached when there is one.
- **AC8, no mail on a pass.** The mail step runs only on `failure()`.
- **AC9, no secrets leak.** Recipient, mail settings and the cleanup key are GitHub secrets, passed by `deploy.yml`.
  "Check target and credentials" also fails, naming the secret, when any of `E2E_CLEANUP_KEY`, `E2E_MAIL_TO`,
  `E2E_SMTP_HOST`, `E2E_SMTP_PORT`, `E2E_SMTP_USER` or `E2E_SMTP_PASSWORD` is empty. The script replaces any
  occurrence of the test healer's username or password and the mail settings in the body with `***`. The
  cleanup key travels only in a request header and is never printed. The test healer id is an app setting on the
  server, not a CI secret.
- **AC10, mail failure.** The screenshot upload stays before the mail step, so it is unaffected. A send error
  prints `::error::the failure email could not be sent (<exception class>)`, without the exception text, which
  can carry the address. The job is already failed.
- **AC11, rest unchanged.** The journey, step names, target check, screenshot artifact, summary and Node 20 stay
  as they are. Two deliberate differences from the earlier card, for the owner to accept: the Playwright process
  now also makes one plain HTTP request to the target URL (the delete), not through the browser page; and the
  job contacts the mail server.

## Design choices

| Decision | Chosen | Rejected, and why |
|---|---|---|
| Who runs the delete | A Playwright reporter's `onEnd`, inside `npx playwright test` (owner's decision) | A separate `curl` workflow step: owner chose the Playwright run; `test.afterAll`: runs per file and also after a failed test; a teardown project: runs after failures too and shows up as an extra test in the results and summary (AC11); `globalTeardown`: cannot see whether the tests passed |
| How "passed" is known | `onEnd(result)` with `result.status === 'passed'` and at least one test run | Reading `results.json` afterwards: the JSON reporter writes it in its own `onEnd`, with no ordering guarantee |
| Which patient | The `patientId` from this attempt's registration response, handed to the reporter as a test attachment | Delete by name: an exact id cannot hit another attempt's patient (AC3); the name is still checked by the app as a second guard |
| How the app knows the test healer | Setting `app.e2e.test-healer-id` (`E2E_TEST_HEALER_ID`) on the server | Resolving the healer from the username the job sends: CI would decide which healer's data may be deleted; a role or flag in the database: needs a migration and an admin screen for one account |
| Credential | A new key, `app.e2e.cleanup-key` (`E2E_CLEANUP_KEY`), in its own filter chain on `/api/v1/internal/e2e/**`, reusing `InternalApiKeyFilter` | The existing `INTERNAL_API_KEY`: shared with pdfWorker and Cloud Scheduler, it would give CI the PDF callback, sweeps and protocol sync; giving the test healer `PATIENT:DELETE`: only soft deletes into the trash (AC1) and uses a healer session (AC5); super admin credentials in CI: far too powerful; a database connection from CI: refused by the owner and the earlier card |
| Refusal answer | 404 for not found, other healer, or wrong name | 403: would confirm the patient exists (AC5) |
| Mail sender | Python standard-library script `.github/scripts/e2e_failure_mail.py`, taken from a sparse checkout of the workflow's own commit (`github.workflow_sha`) at the start of the job | A third-party send-mail action: third-party code would get the SMTP password in a public repo; `nodemailer` in `e2e/`: needs `npm ci` and the deployed version's `e2e/` folder, which is missing when the version has no tests or the job fails earlier (AC7); the app's own SMTP: the app may be the thing that is down |
| Job-level timeout | Give "Run end-to-end tests" its own `timeout-minutes: 10` inside the job's 15 | Relying on the job limit: a job that hits it is cancelled, and `failure()` steps (the mail) do not run |
| Record of the delete | One INFO line in the app log with the patient id | A new `audit_log` row: one more row per deploy for data that is being cleaned up; the owner can ask for it |

## APIs, data, config and flags

- New: `DELETE /api/v1/internal/e2e/patients/{patientId}`, header `X-E2E-Cleanup-Key`. 204 deleted; 404 key not
  configured, test healer not configured, patient missing, or not an end-to-end test patient; 401 header missing
  or wrong. No body.
- New app settings in `application.yaml`: `app.e2e.cleanup-key: ${E2E_CLEANUP_KEY:}`,
  `app.e2e.test-healer-id: ${E2E_TEST_HEALER_ID:}`. Both empty by default, which keeps the endpoint off (404).
- New `PatientRepository` native query reading `healer_id`, `first_name`, `last_name` of one patient, soft-deleted
  rows included and no tenant filter, like the erase queries beside it.
- New GitHub secrets: `E2E_CLEANUP_KEY` (same value as the server's), `E2E_MAIL_TO`, `E2E_SMTP_HOST`,
  `E2E_SMTP_PORT`, `E2E_SMTP_USER`, `E2E_SMTP_PASSWORD`. Port 465 means implicit TLS, any other port STARTTLS.
- New env for the Playwright step: `E2E_CLEANUP_KEY`, `E2E_STATE_FILE` (`$RUNNER_TEMP/e2e-run.json`, outside
  `test-results/`, so never uploaded; holds the made-up name, the id and the cleanup outcome).
- No migration, no new permission, no feature flag.

## Files expected to change

- `app/patient/src/main/java/com/pranicdoc/cph/patient/controller/E2eTestDataController.java`: new.
- `app/patient/src/main/java/com/pranicdoc/cph/patient/service/E2eTestDataService.java`: new (checks, then
  `RecordPurger.purgePatient`).
- `app/common/src/main/java/com/pranicdoc/cph/common/security/E2eCleanupSecurityConfig.java`: new filter chain.
- `app/domain/src/main/java/com/pranicdoc/cph/patient/repository/PatientRepository.java`: edit (one query).
- `app/server/src/main/resources/application.yaml`: edit (two settings).
- `app/patient/src/test/java/com/pranicdoc/cph/patient/service/E2eTestDataServiceTest.java`: new.
- `app/patient/src/test/java/com/pranicdoc/cph/patient/controller/E2eTestDataControllerTest.java`: new (404/401,
  session and `INTERNAL_API_KEY` refused).
- `app/server/src/test/java/com/pranicdoc/cph/rbac/LegacyEndpointCutoverSweepTest.java`: edit (exempt the new
  controller, with its reason).
- `e2e/tests/register-patient.spec.ts`: edit (attach the planned name, then the returned id).
- `e2e/reporters/cleanup.ts`: new; `e2e/reporters/cleanup.test.mjs` or equivalent: new.
- `e2e/playwright.config.ts`: edit (add the reporter).
- `e2e/package.json`: edit (script that runs the reporter and summary unit tests).
- `.github/scripts/e2e_failure_mail.py`, `.github/scripts/test_e2e_failure_mail.py`: new.
- `.github/workflows/e2e.yml`: edit (secrets, checks, sparse checkout, step timeout, env, mail step).
- `.github/workflows/deploy.yml`: edit (pass the new secrets).
- `.github/workflows/ci.yml`: edit (a small job running the Python and Node script tests).
- `docs/flows/patient-registration.md`, `docs/architecture.md`: edit.
- `docs/adr/0002-e2e-test-data-delete-endpoint.md`: new.

## ADR

ADR needed: production exposes a machine-only endpoint that hard deletes end-to-end test patients, behind its own
key and a configured test-healer id, called by the Playwright run after a pass. It extends ADR 0001 (end-to-end
tests after deploy).
