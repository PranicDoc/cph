# Spec: cph: e2e test data is hard deleted after a pass, and failures are mailed to the owner

Run: 2026-12-13-e2e-cleanup-failure-mail

Revision 2 (owner's review of PR 228): the delete is reached by a patient id or a patient code, also by hand
(AC12); it uses a short-lived token instead of a stored key (AC5, AC9); it stays strict to the one test healer id
the owner supplies to the server as a secret (AC4, AC9); and it is not exposed anywhere (AC13).

## Problem

The end-to-end run that follows each deploy (`.github/workflows/e2e.yml`, called from `deploy.yml`) signs in as the
dedicated test healer on the live app (`https://app.healingark.in` today) and registers one made-up patient
(`E2E Patient-<run id>-<attempt>`, `e2e/fixtures/test-data.ts`) with a `LOCKED` case, declaration and medical
snapshot (`PatientService.register`). Nothing removes them: the test healer has the `Practitioner` role, which has no
`PATIENT:DELETE` (`docs/changes/2026-12-13-e2e-tests-on-pr/change.md`), so test records pile up in production on
every deploy. When a run fails, the only signal is a red Deploy run in GitHub Actions, which the owner sees only if
they go and look.

## Users affected

- The owner, who deploys and investigates failures: gets an email with the failure report and screenshot when a
  run fails, and no longer has passing-run test patients piling up in production.
- The test healer account in the target environment: after a passing run it holds nothing that run created; after
  a failing run it keeps that run's patient for the owner to investigate.
- Real healers and patients: nothing changes for them; their data must never be reachable by the new delete.

## Acceptance criteria

The "run's test data" below means every record the end-to-end tests of one run attempt created in the target
environment through the journey: the patient (`E2E Patient-<run id>-<attempt>`), their medical history, their case,
its declaration and its medical snapshot, and the history (`_aud`) copies of those rows. A "run" means one attempt
of the end-to-end job.

### AC1: A passing run hard deletes its own test data once the tests are completed

- Given an end-to-end run in which every test passed
- When the tests are completed
- Then the run's test data is deleted from the target environment's database: a query for the patient's id finds
  no row in `patient`, `patient_medical_history`, `healing_case`, `declaration` or `case_medical_snapshot`, nor in
  their `_aud` history tables, including rows marked deleted
- And the patient is not in the trash (`GET /api/v1/patients/trash` as a super admin does not list it), so it is not
  waiting for the nightly purge
- And the delete happens only after the last test has finished, never while a test is still running
- And the job's log or run summary states that the run's test data was deleted, naming the patient by its
  made-up name or id

### AC2: A failing run keeps its test data

- Given an end-to-end run in which any test failed, timed out, or did not run because the job failed earlier
- When the run finishes
- Then nothing is deleted: any patient the run created is still in the test healer's patients list, with its case,
  as the tests left it
- And the job's log or run summary says the run's test data was kept for investigation and names the patient's
  made-up name, when one was created

### AC3: A passing run deletes only its own data, never older runs' data

- Given the test healer account holds patients from earlier runs (for example a failed run's patient the owner has
  not yet deleted by hand)
- When a later run passes and deletes its test data
- Then only that run's own patient and its records are deleted
- And every earlier run's patient, and its case, is still there afterwards
- And a re-run attempt that passes deletes only the patient of that attempt, not the patient a failed earlier
  attempt of the same run left behind

### AC4: The delete can never remove a real healer's or patient's data

- Given a patient that belongs to any healer other than the dedicated test healer of the target environment
- When the delete is asked to remove that patient (by its id, by its patient code, or by a matching name), with
  whatever credentials the end-to-end job or the owner holds
- Then the request is refused and the patient, their cases and every related row are unchanged
- And given a patient of the test healer whose name is not of the end-to-end form `E2E Patient-<...>`, the same
  request is refused and nothing is deleted
- And a test proves both refusals in the code that performs the delete, not only in the workflow

### AC5: The delete is refused to callers without the right to it

- Given a request to the delete without a valid short-lived delete token (no token, a wrong, altered or expired
  one, any other kind of token the app issues, or the signed-in session of any healer, including the test
  healer's own session)
- When it is made against the target environment
- Then it is refused and nothing is deleted
- And a delete token is issued only to the signed-in test healer (the one healer id the owner configured on the
  server, AC9), expires a few minutes after it is issued, and is never written to the job's logs, summary,
  artifacts or email
- And a request for a delete token from any other healer, or with no sign-in, is refused
- And every refused call, for the token or for the delete, gets the same empty 404 a path that does not exist
  gets, so it confirms neither the endpoint nor the patient (AC13)

### AC6: A failed delete after a passing run is not silent

- Given every test passed
- When the delete of the run's test data fails or cannot be reached (for example the app is unreachable or refuses)
- Then the end-to-end job is reported as failed, and so is the Deploy run, with a message naming the delete as the
  failed step and the patient's made-up name, so the owner knows a test record was left behind
- And the failure email (AC7) is sent, saying the tests passed and the cleanup failed, with no screenshot required
- And the deployed version stays live

### AC7: A failing run emails the failure report with the screenshot to the owner's address

- Given the owner has set the recipient address and the mail settings outside the code (AC9)
- When an end-to-end run fails, for any reason: a failed or timed-out test, the target unreachable, the tests
  unable to start, missing secrets, a version with no end-to-end tests, or a failed cleanup (AC6)
- Then exactly one email is sent for that run to the recipient address
- And its subject names HealingARK end-to-end tests, the target URL and the deployed version (or "run by hand")
- And its body names the failed test and the failed step in plain words (sign in / open registration / submit
  registration / see patient in list, or the step before the tests that failed), the failing assertion, the made-up
  name of the patient kept for investigation (if any), and a link to the GitHub Actions run
- And the failure screenshot is attached to the email, the same one uploaded to the run (username field blacked
  out), whenever the run produced one
- And a failure before any test ran sends the email without a screenshot

### AC8: A passing run sends no email

- Given an end-to-end run in which every test passed and the cleanup succeeded
- When the run finishes
- Then no email is sent

### AC9: The recipient address, the mail credentials, the test healer id and the delete token never appear in the code, logs or artifacts

- Given the recipient address and the mail settings (server, account, password or key), stored by the owner as
  GitHub Actions secrets, and the test healer's id, supplied by the owner to the server's configuration as a secret
- When the repository, the job logs, the run summary, the uploaded artifacts and the email body are read
- Then none of those values appears in the repository or in any of them (the email's own recipient header aside):
  the test healer id is not hard coded in code, in a committed configuration file, in `e2e/` or in a workflow
- And no delete token appears in any of them either
- And neither the test healer's username nor password appears in the email body or its attachments
- And a run in which the recipient address or a mail setting is missing fails before any test with a message
  naming the missing secret (not its value), like the existing check for `E2E_USERNAME` and `E2E_PASSWORD`
- And the delete needs no GitHub secret beyond `E2E_USERNAME` and `E2E_PASSWORD`, which are already checked
- And a server without the test healer id configured refuses every delete and token request (AC5)

### AC10: A mail that cannot be sent does not hide the failure

- Given a failing run whose email cannot be sent (for example the mail server refuses or is unreachable)
- When the run finishes
- Then the end-to-end job and the Deploy run are still reported as failed, and the job's log says the email could
  not be sent, without the recipient address or any mail credential
- And the failure screenshot is still uploaded to the run as before

### AC11: The existing end-to-end behaviour is unchanged

- Given the change is in place
- When a run happens
- Then everything in `docs/changes/2026-12-13-e2e-tests-on-pr/spec.md` still holds (the trigger after a successful
  deploy to the target environment, the target check, the journey, the step names, the screenshot artifact kept 7
  days, the feature and regression summary, Node 20, the UI unit tests not picking up end-to-end tests), except
  that the job now also receives the mail secrets this card adds (AC9) and also contacts the mail server

### AC12: The owner can delete a kept test patient by hand, by its patient code

- Given a test patient kept by a failed run (AC2), whose patient code (`PT-...`) the owner reads in the test
  healer's patients list
- When the owner, holding a delete token obtained with the test healer's sign-in (AC5), calls the same delete
  with that patient code instead of an id
- Then that patient and its records are deleted exactly as in AC1
- And one endpoint serves both: the same address accepts a patient id or a patient code, and the guards of AC4
  and AC5 apply to both alike (a code of another healer's patient, or of a test healer patient whose name is not of
  the end-to-end form, is refused and nothing is deleted)

### AC13: The delete is not exposed anywhere

- Given the delete and its token request are in place
- When the app's API documentation (in any environment where it is switched on), the UI and its code, and the
  responses to refused calls are examined
- Then neither endpoint is listed in the API documentation, nothing in the UI calls or links to them, and every
  refused call answers like a path that does not exist (AC5)
- And the job's log, summary and email name the patient and the outcome, never the endpoint's address or a token

## Non-goals

- A screen for deleting a failed run's records: the owner calls the delete by hand with the patient code (AC12).
- Deleting test patients that earlier runs (before this card) left in the test account.
- Slack or WhatsApp notifications, automatic rollback of a failed deploy.
- More journeys.
- Changing what the journey does or how a real healer deletes, trashes or restores patients.
- Emailing on a passing run, or emailing anyone but the one recipient address.

## Risk class

high: it adds a hard delete that can run against production on every deploy, in a public repository, so it must be
shown never to reach a real healer's or patient's data and never to leak the recipient, the mail credentials, the
test healer id or a delete token; and it changes the Deploy workflow's last job.

## Migration needed

no: no schema change is expected. The records to erase already exist (`patient`, `patient_medical_history`,
`healing_case`, `declaration`, `case_medical_snapshot` and their `_aud` tables, all covered by the existing
`RecordPurger.purgePatient`). If the design needs a new permission or role seeded by a Flyway script, the design
station must say so; the next free version is V71 (latest is V70, `docs/architecture.md`).

## Open questions for the owner

- **How the delete reaches the data.** Decided by the owner (PR 228): through the target app, never a database
  connection, at `/api/v1/internal/e2e/patients/{patientIdOrPatientCode}`, with a short-lived token the app issues
  to the signed-in test healer; no stored delete key.
- **What marks data as "made by the test runs".** Decided by the owner (PR 228): the patient belongs to the one
  test healer id the owner puts in the server's configuration as a secret (never committed), and its name has the
  end-to-end form `E2E Patient-<...>`; both are checked by the code that deletes (AC4).
- **Records kept on purpose.** The existing erase keeps the action-level `audit_log` rows (sign-in, register
  patient) as legal evidence; they can carry the patient's id and made-up name. Assumption: the same here, so
  "gone from the database" means the patient tables and their `_aud` history, not `audit_log`, sign-in sessions or
  the test healer's own consent records. Say if `audit_log` rows of test runs must go too.
- **Cleanup failure.** Assumption: a passing run whose cleanup fails is reported as failed and emailed (AC6), so a
  leftover record is never silent.
- **Missing mail settings.** Assumption: a run with the recipient or a mail setting missing fails before any test
  (AC9), the same as missing test credentials, so a failure can never go unmailed unnoticed. The cost: until the
  owner sets the mail secrets, every post-deploy end-to-end job is red.
- **Which failures send mail.** Assumption: every failed end-to-end job (AC7), including failures before any test
  and timeouts; a run cancelled by hand sends no mail and deletes nothing.
- **Mail service.** Assumption: the owner provides an SMTP account (or similar mail service) whose settings are kept
  as GitHub Actions secrets; the card does not reuse the app's own SMTP settings from the VM. The owner names the
  provider and the secret names are fixed by the design.
- **Recipient.** Assumption: one address, stored as a secret, not a repository variable, because the repository is
  public and variables show in logs.
- **Screenshot in the email.** Assumption: attached as an image file, the same masked screenshot uploaded to the
  run; the email goes only to the owner's address, so this is the one place the screenshot leaves GitHub.
- **Cache.** The healer dashboard counts are cached per healer for a while; assumption: a stale count for the test
  healer after a delete is acceptable and the delete does not need to clear caches.
