# Impact

<!-- Citations: <dir>/<File>.<ext>:<line> or <dir>/<File>.<ext>#<Symbol>, from the repo root. -->

The code graph was refreshed (`graphify update .`), but it had no usable answers for the symbols involved
(`graphify affected "JwtService"` and `graphify affected "JwtAuthFilter"`: no affected nodes; in revision 1,
`purgePatient` and `InternalApiKeyFilter` likewise). Callers below were found by searching and reading the code.

Revision 2: the stored cleanup key is replaced by a 5-minute token issued to the signed-in test healer, the delete
takes an id or a patient code and is hidden, and the test healer id comes only from the server's secret
configuration. Sections below are updated for all of it.

## Impacted flows

- patient-registration: `docs/flows/patient-registration.md`, its "Trash and purge" part gains a third way to
  erase a patient: the hidden end-to-end delete, by id or patient code, which skips the trash and calls the same
  `RecordPurger.purgePatient` the nightly purge uses
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientTrashService.java:78`,
  `app/patient/src/main/java/com/pranicdoc/cph/patient/service/RecordPurger.java:144`). Registration itself does
  not change; the test only reads the id it already gets back
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:162`).
- auth-and-onboarding: `docs/flows/auth-and-onboarding.md` gains a new token type and its issuer: a signed-in test
  healer can exchange the sign-in cookie for a 5-minute `E2E_CLEANUP` token, signed with the same key as every
  other JWT (`app/common/src/main/java/com/pranicdoc/cph/common/security/JwtService.java:39`). Password sign-in is
  unchanged and is what the reporter calls
  (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/AuthService.java:89`).

Not a flow, but `docs/architecture.md` must change too, because the change touches `.github/workflows/**` and
`application.yaml` (architecture paths): the machine-call bullet gains the hidden e2e path and its token, and the
"environment under test" line gains the cleanup and the failure mail.

## Callers and consumers

- `RecordPurger.purgePatient` gets a third caller, beside the nightly purge and the account erase
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientTrashService.java:84`,
  `app/auth/src/main/java/com/pranicdoc/cph/auth/service/HealerEraseService.java:153`). The method is unchanged,
  so the two existing callers are unaffected.
- `JwtService` gains one issuing method; its existing methods and every caller of `parseToken` are unchanged.
  `JwtAuthFilter` is not edited: it reads cookies only and drops unknown token types
  (`app/auth/src/main/java/com/pranicdoc/cph/common/security/JwtAuthFilter.java:47`,
  `app/auth/src/main/java/com/pranicdoc/cph/common/security/JwtAuthFilter.java:122`), so an `E2E_CLEANUP` token
  set as a cookie signs nobody in, and an access token sent as a bearer is not read by the browser chain. The new
  filter repeats its active-healer and password-change checks for the token request
  (`app/auth/src/main/java/com/pranicdoc/cph/common/security/JwtAuthFilter.java:94`).
- The existing internal chain matches `/api/v1/internal/**` at order 1 with `InternalApiKeyFilter`
  (`app/common/src/main/java/com/pranicdoc/cph/common/security/InternalApiSecurityConfig.java:24`); the new chain
  at a lower order catches `/api/v1/internal/e2e/**` first, so `INTERNAL_API_KEY` never reaches the e2e paths.
  pdfWorker's callback, Cloud Scheduler sweeps and protocol sync keep their paths and key.
- `LegacyEndpointCutoverSweepTest` must list the new controller as exempt, as it does the other internal
  controllers (`app/server/src/test/java/com/pranicdoc/cph/rbac/LegacyEndpointCutoverSweepTest.java:197`).
- The Deploy run's `e2e` job passes five more secrets, all for mail
  (`.github/workflows/deploy.yml:144`); the `e2e` workflow is its only consumer.
- The run summary script reads the same `results.json` and is unchanged (`e2e/scripts/summary.mjs#summarize`).
  The new reporter sits beside the existing `list`, `github` and `json` reporters (`e2e/playwright.config.ts:12`).
- Healer dashboard counts for the test healer are cached and may show the deleted patient for a while; accepted
  in the spec, no cache is cleared.

## Data and migration

No migration. Per passing run, one patient of the test healer is erased with all the rows `RecordPurger` covers,
including the `_aud` copies (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/RecordPurger.java:63`).
`audit_log` rows (sign-in, register patient), sign-in sessions and the test healer's consents stay, as for every
other erase; each passing run now adds one more sign-in row (the reporter's). Patients left by earlier runs or
failed runs are untouched unless the owner deletes them by code. The lookup by code uses the existing unique index
(`app/server/src/main/resources/db/migration/V50__patient_trash_and_code.sql:19`). The new read queries use the
same native pattern as the erase queries, so they see soft-deleted rows and ignore the tenant filter
(`app/domain/src/main/java/com/pranicdoc/cph/patient/repository/PatientRepository.java:115`).

## API and DTO compatibility

Additive only: two new hidden internal endpoints and two new settings (an empty test healer id means off). No DTO
changes. The register response is read, not changed
(`app/patient/src/main/java/com/pranicdoc/cph/patient/dto/PatientRegisterResponse.java:5`). Older deployed
versions have neither endpoint: a run against one gets 404 at the token request and fails at cleanup (AC6), which
is the intended signal.

## Security

- Authorisation, all checked by the app: the token request needs a valid sign-in of the configured test healer;
  the delete needs an unexpired `E2E_CLEANUP` token whose subject is that healer; the patient's `healer_id` must
  equal it and the name must have the end-to-end form. With the id unset, nothing opens.
- Trade-off the owner chose (no key): whoever holds the test healer's username and password (already GitHub
  secrets) can obtain tokens. What they can erase is still only the test healer's `E2E Patient-...` patients. A
  leaked token is good for at most 5 minutes and for the same patients only.
- The token is sent as a header, never as a cookie, so a browser never sends it on its own; `JwtAuthFilter`
  ignores it.
- Not exposed: `@Hidden` keeps both endpoints out of the OpenAPI document where it is on (it is off in production,
  `app/server/src/main/resources/application-prod.yml:69`); the UI does not call them; every refusal is the same
  empty 404, so neither the endpoint nor a patient is confirmed. Residual: an unknown path elsewhere under
  `/api/v1/internal/` answers 401, so a prober can tell the `e2e/` prefix is handled apart, not what it serves.
- Secrets: the job holds no new credential for the delete. The token lives only in the reporter's memory;
  Playwright traces, videos and screenshots stay off (`e2e/playwright.config.ts:13`), and the reporter writes no
  token to the state file. Mail settings and the recipient are only in the mail step. The script scrubs the
  username, password and mail settings from the body; the screenshot is the masked one
  (`e2e/tests/register-patient.spec.ts:17`). The repository is public, so no value is committed, and
  `E2E_TEST_HEALER_ID` lives only in the server's secret configuration.
- Personal data: only made-up data is deleted or mailed. The screenshot leaves GitHub for the owner's mailbox only.
- The mail script runs from the workflow's own commit, not from the deployed version, so an old or altered `e2e/`
  folder cannot change what is mailed or where.

## Performance

Three extra requests (sign-in, token, delete) and one small erase transaction per passing deploy; the sign-in
costs one BCrypt check. The mail step adds seconds on failure only. No effect on healer-facing traffic.

## Rollout and rollback

1. Owner sets `E2E_TEST_HEALER_ID` (the test healer's id in that environment) as a secret in the server
   environment: the VM `.env` for production, Cloud Run secrets for UAT. Nothing else on the server.
2. Owner adds the five mail secrets in GitHub. Until they exist, every post-deploy `e2e` job fails at the first
   step, naming the missing secret (accepted in the spec).
3. Release and deploy. The first passing run deletes its own patient and sends no mail.
4. Check by hand once: a failed run mails, a passing run leaves no `E2E Patient-<that run>` row, and a kept
   patient can be deleted by its code.

Rollback: revert the release. To switch the delete off without a release, empty `E2E_TEST_HEALER_ID` on the
server (both endpoints answer 404, runs fail at cleanup and mail the owner); to stop the mail, remove the mail
step. Patients already erased cannot be brought back; they are made-up data.

## Test strategy

- `E2eTestDataServiceTest`: deletes a test healer's `E2E Patient-x` patient through `RecordPurger`, by id and by
  code (lower-case code too); refuses, and never calls the purger, for another healer's patient (by id and by
  code), for a test healer's patient with another name, for a missing id or code, for a malformed segment and when
  the test healer id is not set (AC3, AC4, AC12).
- `E2eCleanupAuthFilterTest`: token request admitted only for an active test healer's valid sign-in cookie;
  refused for another healer, an inactive one, a sign-in older than the password change, no cookie, an unset id;
  delete admitted only for a valid unexpired `E2E_CLEANUP` bearer of the test healer; refused for an expired,
  altered or other-type token (access, refresh, patient), a token of another subject, a sign-in cookie, the
  `INTERNAL_API_KEY` header; every refusal an empty 404 (AC5, AC13).
- `JwtServiceTest`: the new token carries type `E2E_CLEANUP`, the subject and the configured lifetime.
- `E2eTestDataControllerTest` (web slice with the security chains): the full token-then-delete path gives 204; a
  refused patient gives an empty 404; the controller is absent from `/v3/api-docs` (AC13).
- An integration test that registers a patient through the service, deletes it through the endpoint and checks
  every table in the spec and its `_aud` copy is empty, and the trash list does not show it (AC1).
- `LegacyEndpointCutoverSweepTest` updated and passing.
- Reporter unit tests (`node --test`): signs in, asks for a token and deletes only when status is `passed`; makes
  no request and prints the kept message on failure; returns `failed` on a failed sign-in, token request or
  delete, a network error, or a missing id; never prints or writes the token or the URL path (AC1, AC2, AC6, AC9,
  AC13).
- Mail script unit tests (`python -m unittest`): subject and body for a failed step, a pre-test failure, a
  cleanup failure; screenshot attached or not; username, password and mail settings scrubbed; a send error
  prints only the exception class (AC7, AC9, AC10). Run by a new small job in `ci.yml`.
- By hand after release: one failing run, one passing run, and one delete by code (Rollout step 4).
