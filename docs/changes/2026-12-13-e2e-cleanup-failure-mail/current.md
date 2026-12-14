# Current behaviour

<!-- Citations: <dir>/<File>.<ext>:<line> or <dir>/<File>.<ext>#<Symbol>, from the repo root. -->

## Entry points

- The Deploy workflow's last job, `e2e`, runs after a successful deploy to the environment that
  `vars.E2E_BASE_URL` names, and passes only `E2E_USERNAME` and `E2E_PASSWORD` as secrets
  (`.github/workflows/deploy.yml:131`, `.github/workflows/deploy.yml:144`).
- The same workflow can be started by hand (`workflow_dispatch`) (`.github/workflows/e2e.yml:13`).
- A healer moves a patient to the trash with `DELETE /api/v1/patients/{id}`, gated by `PATIENT:DELETE`
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/controller/PatientController.java:69`); the trash list and
  restore use the same permission (`app/patient/src/main/java/com/pranicdoc/cph/patient/controller/PatientController.java:77`,
  `app/patient/src/main/java/com/pranicdoc/cph/patient/controller/PatientController.java:83`).
- Machine calls reach `/api/v1/internal/**` through their own filter chain, ordered before the browser chain
  (`app/common/src/main/java/com/pranicdoc/cph/common/security/InternalApiSecurityConfig.java:23`).

## Code path

The end-to-end job (`.github/workflows/e2e.yml`), in order:

1. "Check target and credentials" accepts only the production or UAT URL and fails, naming the secret, when
   `E2E_USERNAME` or `E2E_PASSWORD` is empty (`.github/workflows/e2e.yml:25`).
2. Checks out the deployed commit, then fails if that version has no `e2e/tests` folder
   (`.github/workflows/e2e.yml:38`, `.github/workflows/e2e.yml:44`).
3. Installs Node 20, lists the feature test files, runs `npm ci` and installs Chromium
   (`.github/workflows/e2e.yml:47`, `.github/workflows/e2e.yml:64`, `.github/workflows/e2e.yml:84`).
4. "Run end-to-end tests" runs `npx playwright test` with the target URL and the two credentials; the job has a
   15-minute limit and no step limit (`.github/workflows/e2e.yml:88`, `.github/workflows/e2e.yml:21`).
5. The one test signs in, opens registration, submits it and looks for the patient in the list, each as a named
   step (`e2e/tests/register-patient.spec.ts:22`). The patient's name is `E2E Patient-<run id>-<attempt>`
   (`e2e/fixtures/test-data.ts#makePatient`). The test waits for the `POST /api/v1/patients/register` response
   and checks only that it is OK; it does not read the returned patient id
   (`e2e/tests/register-patient.spec.ts:66`).
6. On a failed test, `afterEach` takes a full-page screenshot with the username field and the username text
   blacked out, saved as `failure.png` in the test's output folder (`e2e/tests/register-patient.spec.ts:14`).
7. Playwright's JSON reporter writes `results.json` under the `playwright-report` folder; one attempt, no retries, no traces or videos
   (`e2e/playwright.config.ts:12`).
8. "Summary" (always, once the feature list exists) turns the results into the run summary, naming the failed
   step from the first step with an error (`.github/workflows/e2e.yml:96`, `e2e/scripts/summary.mjs#failedStep`).
9. On failure, every file but the screenshots is deleted and the screenshots are uploaded as
   `e2e-failure-screenshots`, kept 7 days (`.github/workflows/e2e.yml:102`, `.github/workflows/e2e.yml:109`).

Nothing after step 9: no step deletes the patient, and no step sends a message. A failure shows only as a red
`e2e` job and a red Deploy run.

Registration on the server, which creates the records that pile up:

1. `PatientService.register` saves the patient under the signed-in healer
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:146`), then the
   declaration, the case and its medical snapshot, and returns the patient id, case id and name
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:162`,
   `app/patient/src/main/java/com/pranicdoc/cph/patient/dto/PatientRegisterResponse.java:5`).

Removing a patient today:

1. A healer with `PATIENT:DELETE` moves the patient and their cases to the trash (soft delete)
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientTrashService.java#moveToTrash`). The test
   healer has the `Practitioner` role, which lacks `PATIENT:DELETE`
   (`docs/changes/2026-12-13-e2e-tests-on-pr/change.md`), so the end-to-end job cannot even do this.
2. A nightly job erases trashed patients past the retention window, one by one, through
   `RecordPurger.purgePatient` (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientTrashService.java:78`).
3. Erasing a healer's account also erases each of their patients through the same method
   (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/HealerEraseService.java:152`).
4. `RecordPurger.purgePatient` deletes, child to parent, the medical history, every case with its declaration,
   snapshot and other child rows, and the patient, each with its `_aud` copies, using native deletes that also
   see soft-deleted rows; consent records and `audit_log` are kept on purpose
   (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/RecordPurger.java:144`,
   `app/patient/src/main/java/com/pranicdoc/cph/patient/service/RecordPurger.java:63`).

## Data touched

- Each passing or failing run leaves one patient of the test healer, with `patient_medical_history`,
  `healing_case`, `declaration`, `case_medical_snapshot` and their `_aud` rows
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:136`).
- `patient.healer_id`, `first_name` and `last_name` are what tells a test patient apart today; `first_name` is
  `E2E` and `last_name` is `Patient-<...>` (`app/domain/src/main/java/com/pranicdoc/cph/patient/model/Patient.java:44`,
  `e2e/fixtures/test-data.ts:19`).
- Native queries on `patient` that ignore the tenant filter and soft delete already exist for the erase path
  (`app/domain/src/main/java/com/pranicdoc/cph/patient/repository/PatientRepository.java:115`).
- Every patient has a `patient_code` (`PT-` and six characters), unique and never changed, given at registration
  (`app/domain/src/main/java/com/pranicdoc/cph/patient/model/Patient.java:36`,
  `app/domain/src/main/java/com/pranicdoc/cph/patient/model/PatientCodes.java#next`,
  `app/server/src/main/resources/db/migration/V50__patient_trash_and_code.sql:19`). Healers see it in the
  patients list (`ui/src/pages/Patients.tsx:258`).

## APIs and DTOs

- `POST /api/v1/patients/register` returns `PatientRegisterResponse(patientId, caseId, firstName, lastName)`
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/dto/PatientRegisterResponse.java:5`).
- `/api/v1/internal/**` is guarded by one key, `app.internal.api-key` (`INTERNAL_API_KEY`), shared by pdfWorker's
  callback, Cloud Scheduler sweeps and protocol sync (`app/server/src/main/resources/application.yaml:172`).
  `InternalApiKeyFilter` answers 404 when no key is configured and 401 for a missing or wrong key, comparing in
  constant time (`app/common/src/main/java/com/pranicdoc/cph/common/security/InternalApiKeyFilter.java#doFilterInternal`).
  The browser chain never sees these paths (`app/auth/src/main/java/com/pranicdoc/cph/common/security/SecurityConfig.java:85`).
- Sign-in (`POST /api/v1/auth/login`, email and password) sets the access and refresh JWTs as cookies
  (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/AuthService.java:103`). All JWTs are signed with the
  one `app.jwt.secret` (`app/common/src/main/java/com/pranicdoc/cph/common/security/JwtService.java:39`).
  `JwtAuthFilter` reads a token only from the `accessToken` or `selfRegToken` cookie, never from a header
  (`app/auth/src/main/java/com/pranicdoc/cph/common/security/JwtAuthFilter.java:47`), rejects a healer that is
  inactive or whose sign-in predates the last password change
  (`app/auth/src/main/java/com/pranicdoc/cph/common/security/JwtAuthFilter.java:94`), and authenticates no token
  of an unknown type (`app/auth/src/main/java/com/pranicdoc/cph/common/security/JwtAuthFilter.java:122`).
- The OpenAPI document and Swagger UI are switched off in production only
  (`app/server/src/main/resources/application-prod.yml:69`); no controller is marked hidden from them.
- No endpoint hard deletes a single patient on request; there is no notion of "the test healer" in the app, and
  no short-lived token for a single purpose.

## Existing tests

- `RecordPurgerTest` covers the erase plan (`app/patient/src/test/java/com/pranicdoc/cph/patient/service/RecordPurgerTest.java`).
- `InternalApiKeyFilterTest` pins 404 when unconfigured, 401 on a missing or wrong key, and pass-through on a
  match (`app/common/src/test/java/com/pranicdoc/cph/common/security/InternalApiKeyFilterTest.java`).
- `LegacyEndpointCutoverSweepTest` requires every controller method to carry an RBAC check unless the controller
  is listed as exempt with a reason; the internal controllers are listed there
  (`app/server/src/test/java/com/pranicdoc/cph/rbac/LegacyEndpointCutoverSweepTest.java:197`).
- `e2e/scripts/summary.test.mjs` covers the run summary; it is run only by `npm run test:summary` in `e2e/`,
  not by CI (`e2e/package.json`, `.github/workflows/ci.yml`).
- Nothing tests deleting test data or mailing a failure, because neither exists.
