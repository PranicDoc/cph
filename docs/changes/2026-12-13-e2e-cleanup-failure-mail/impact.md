# Impact

<!-- Citations: <dir>/<File>.<ext>:<line> or <dir>/<File>.<ext>#<Symbol>, from the repo root. -->

The code graph was refreshed (`graphify update .`), but it had no usable answers for the symbols involved
(`graphify affected "purgePatient"`: no unique node; `graphify affected "InternalApiKeyFilter"`: no affected
nodes). Callers below were found by searching and reading the code.

## Impacted flows

- patient-registration: `docs/flows/patient-registration.md`, its "Trash and purge" part gains a third way to
  erase a patient: the machine-only end-to-end delete, which skips the trash and calls the same
  `RecordPurger.purgePatient` the nightly purge uses
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientTrashService.java:78`,
  `app/patient/src/main/java/com/pranicdoc/cph/patient/service/RecordPurger.java:144`). Registration itself does
  not change; the test only reads the id it already gets back
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:162`).

Not a flow, but `docs/architecture.md` must change too, because the change touches `.github/workflows/**` and
`application.yaml` (architecture paths): the machine-call bullet gains the second key and path, and the
"environment under test" line gains the cleanup and the failure mail.

## Callers and consumers

- `RecordPurger.purgePatient` gets a third caller, beside the nightly purge and the account erase
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientTrashService.java:84`,
  `app/auth/src/main/java/com/pranicdoc/cph/auth/service/HealerEraseService.java:153`). The method is unchanged,
  so the two existing callers are unaffected.
- `InternalApiKeyFilter` is reused, not edited, for the new chain
  (`app/common/src/main/java/com/pranicdoc/cph/common/security/InternalApiKeyFilter.java#doFilterInternal`). The
  existing internal chain matches `/api/v1/internal/**` at order 1
  (`app/common/src/main/java/com/pranicdoc/cph/common/security/InternalApiSecurityConfig.java:24`); the new chain
  at a lower order catches `/api/v1/internal/e2e/**` first. pdfWorker's callback, Cloud Scheduler sweeps and
  protocol sync keep their paths and key.
- `LegacyEndpointCutoverSweepTest` must list the new controller as exempt, as it does the other internal
  controllers (`app/server/src/test/java/com/pranicdoc/cph/rbac/LegacyEndpointCutoverSweepTest.java:197`).
- The Deploy run's `e2e` job passes six more secrets
  (`.github/workflows/deploy.yml:144`); the `e2e` workflow is its only consumer.
- The run summary script reads the same `results.json` and is unchanged (`e2e/scripts/summary.mjs#summarize`).
  The new reporter sits beside the existing `list`, `github` and `json` reporters (`e2e/playwright.config.ts:12`).
- Healer dashboard counts for the test healer are cached and may show the deleted patient for a while; accepted
  in the spec, no cache is cleared.

## Data and migration

No migration. Per passing run, one patient of the test healer is erased with all the rows `RecordPurger` covers,
including the `_aud` copies (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/RecordPurger.java:63`).
`audit_log` rows (sign-in, register patient), sign-in sessions and the test healer's consents stay, as for every
other erase. Patients left by earlier runs or failed runs are untouched. The new read query uses the same native
pattern as the erase queries, so it sees soft-deleted rows and ignores the tenant filter
(`app/domain/src/main/java/com/pranicdoc/cph/patient/repository/PatientRepository.java:115`).

## API and DTO compatibility

Additive only: one new internal endpoint, two new optional settings (empty means off). No DTO changes. The
register response is read, not changed
(`app/patient/src/main/java/com/pranicdoc/cph/patient/dto/PatientRegisterResponse.java:5`). Older deployed
versions have no endpoint: a run against one answers 404 and fails at cleanup (AC6), which is the intended signal.

## Security

- Authorisation: three locks, all checked by the app: the cleanup key (own chain, constant-time compare, 404
  when unset, 401 when wrong); the patient's `healer_id` must equal the configured test healer id; the name must
  have the end-to-end form. A leaked cleanup key can therefore erase only the test healer's `E2E Patient-...`
  patients. A healer session never reaches the internal chains
  (`app/auth/src/main/java/com/pranicdoc/cph/common/security/SecurityConfig.java:85`).
- No existence oracle: every refusal past the key check is the same 404.
- Secrets: the cleanup key is in the Playwright step's environment and sent only as a header; Playwright traces,
  videos and screenshots stay off, so it is not recorded (`e2e/playwright.config.ts:13`). Mail settings and the
  recipient are only in the mail step. The script scrubs the username, password and mail settings from the body;
  the screenshot is the masked one (`e2e/tests/register-patient.spec.ts:17`). The repository is public, so none of
  these values may be committed, and `E2E_TEST_HEALER_ID` lives only in the server environment.
- Personal data: only made-up data is deleted or mailed. The screenshot leaves GitHub for the owner's mailbox only.
- The mail script runs from the workflow's own commit, not from the deployed version, so an old or altered `e2e/`
  folder cannot change what is mailed or where.

## Performance

One extra request and one small erase transaction per passing deploy. The mail step adds seconds on failure only.
No effect on healer-facing traffic.

## Rollout and rollback

1. Owner sets `E2E_CLEANUP_KEY` (a long random value) and `E2E_TEST_HEALER_ID` (the test healer's id in that
   environment) in the server environment: the VM `.env` for production, Cloud Run secrets for UAT.
2. Owner adds the six GitHub secrets. Until they exist, every post-deploy `e2e` job fails at the first step,
   naming the missing secret (accepted in the spec).
3. Release and deploy. The first passing run deletes its own patient and sends no mail.
4. Check by hand once: a failed run mails, a passing run leaves no `E2E Patient-<that run>` row.

Rollback: revert the release. To switch the delete off without a release, empty `E2E_CLEANUP_KEY` on the server
(endpoint answers 404, runs fail at cleanup and mail the owner); to stop the mail, remove the mail step. Patients
already erased cannot be brought back; they are made-up data.

## Test strategy

- `E2eTestDataServiceTest`: deletes a test healer's `E2E Patient-x` patient through `RecordPurger`; refuses, and
  never calls the purger, for another healer's patient, for a test healer's patient with another name, for a
  missing patient and when the test healer id is not set (AC3, AC4).
- `E2eTestDataControllerTest` (web slice with the security chains): 404 with no key configured, 401 with no or a
  wrong header, 401 with `INTERNAL_API_KEY`'s value, refused with a healer's session cookie, 204 with the right
  key, 404 body empty for a refused patient (AC5).
- An integration test that registers a patient through the service, deletes it through the endpoint and checks
  every table in the spec and its `_aud` copy is empty, and the trash list does not show it (AC1).
- `LegacyEndpointCutoverSweepTest` updated and passing.
- Reporter unit tests (`node --test`): deletes only when status is `passed`; prints the kept message on
  failure; returns `failed` on a non-204, a network error, or a missing id; never prints the key (AC1, AC2, AC6).
- Mail script unit tests (`python -m unittest`): subject and body for a failed step, a pre-test failure, a
  cleanup failure; screenshot attached or not; username, password and mail settings scrubbed; a send error
  prints only the exception class (AC7, AC9, AC10). Run by a new small job in `ci.yml`.
- By hand after release: one failing run and one passing run against the target (Rollout step 4).
