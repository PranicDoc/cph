# Impact

Graph: refreshed with `graphify update .` (10,879 nodes). The change touches no code symbol, so
`graphify affected` has nothing to report. `graphify explain` on `PatientTrashService` and `graphify query` on
`PatientService` gave only class outlines, so the callers and behaviours below were found and checked in the
source.

## Impacted flows

No flow impacted: no application code, setting or schema changes. The new test only drives two existing
flows as they are, password sign-in in `docs/flows/auth-and-onboarding.md` and healer-entered registration
in `docs/flows/patient-registration.md`, on the deployed target. Neither flow's steps, data or failure paths
change, so neither doc needs an edit
(`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/AuthService.java#login`,
`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java#register`).

## Callers and consumers

- Pull requests to `main`: each one gets a new `E2E` check next to `CI / backend` and `CI / ui`
  (`.github/workflows/ci.yml:15`, `.github/workflows/ci.yml:23`). The existing jobs stay as they are, and the
  new workflow does not call or wait for them.
- **What the check means.** It tests whatever is deployed at the target, not the pull request's code. A pull
  request that breaks the journey passes its own check; the break shows on the first run after a deploy. A pull
  request that adds a test for a feature that is not yet deployed fails its own check until the feature is live
  at the target. A red check can also come from the environment itself (an outage, an expired consent, a
  Cloudflare challenge) rather than from the pull request. This is why the spec keeps the check optional until
  UAT exists.
- `deploy.yml` and `release.yml` are not changed, and nothing calls the new workflow from them
  (`.github/workflows/deploy.yml:8`). After a deploy the owner starts `E2E` by hand to qualify the target.
- The live app becomes a dependency of CI. The journey relies on these behaviours of the deployed version; a
  change to any of them, once deployed, shows up as a failing e2e step, not as a code conflict:
  - the sign-in form and its redirect (`ui/src/pages/Login.tsx:37`, `ui/src/pages/Login.tsx:50`);
  - the consent gate lets a healer through only with every published policy accepted
    (`ui/src/components/ProtectedRoute.tsx:60`,
    `app/consent/src/main/java/com/pranicdoc/cph/consent/service/ConsentService.java:211`). Publishing a new
    policy version in the target turns every run red at "sign in" until the test account accepts it;
  - the `Practitioner` role carries `PATIENT` CREATE and READ
    (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/baseline/BaselineRole.java:55`);
  - the "New Patient" link on the patients list (`ui/src/pages/Patients.tsx:545`);
  - the auto-filled signature and the redirect to `/patients` (`ui/src/pages/Registration.tsx:235`,
    `ui/src/pages/Registration.tsx:207`);
  - the newest-first default sort that puts the new patient at the top (`ui/src/pages/Patients.tsx:67`).
- The code factory: `e2e/**` sits outside every `factory.config.yml` language root, so the coverage and
  unclaimed-source gates do not look at it. The `pr-size` gate does count it (400-line limit).
  `.github/workflows/e2e.yml` matches `architecture_paths`, so `docs/architecture.md` must be updated in the
  same pull request (`docs/architecture.md:29`).

## Data and migration

- No schema change and no Flyway script.
- **Production data is written.** While the target is `app.healingark.in`, every run (each push to a pull
  request, and each run by hand) adds to the test healer in production: one `patient`, its
  `patient_medical_history`, one `healing_case` in `LOCKED` state, its `declaration` and
  `case_medical_snapshot`, and `audit_log` rows
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:146`,
  `app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:153`). Several pushes a day
  mean several patients a day.
- Nothing removes them: the test healer cannot delete patients
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/controller/PatientController.java:69`). A super admin can
  delete them; they then sit in the trash for 45 days before the nightly erase
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientTrashService.java:33`).
- Platform-wide counts that include every healer's patients or cases (for example super admin views) include the
  test patients.
- Each run's patient has a unique last name, so the unique constraint on clinic, name and phone is never hit
  (`app/server/src/main/resources/db/migration/V11__add_contact_hash_for_unique_patient_check.sql:10`).
- Once the variable points at `app-uat.healingark.in`, all of this happens in UAT instead, and production gets no
  more test data.

## API and DTO compatibility

No API, DTO or `common-dtos` contract changes. Nothing for pdfWorker, creditService or the UI to adapt.

## Security

- **Live credentials in a public repository's CI.** The repository is public. The workflow uses
  `on: pull_request`, never `pull_request_target`, with `permissions: contents: read`, so code from a fork never
  runs with the secrets. Code from a branch of this repository does: anyone who can push a branch here could read
  `E2E_USERNAME` and `E2E_PASSWORD` from a workflow they change. That is the same people who can already change
  the deploy workflows, but it is why the account must be a dedicated test healer with the plain `Practitioner`
  role, no admin role and no real patients, and why its password must not be reused anywhere.
- Secrets are passed by name to the one Playwright step, never `secrets: inherit` or job-wide. GitHub masks both
  values in the log. The test never prints them, and they are not in the JSON report or the summary.
- **Artifacts are public.** Screenshots are taken only on failure, with the email field masked. Playwright's
  trace (which records request bodies, including the sign-in password) and video are off. A failure screenshot of
  the patients list or the header shows the test account's name and its patients, which is why the account must
  have a made-up name and only the tests' made-up patients.
- **Where the credentials can go.** The target URL is a repository variable, which only repository admins can
  change. The workflow accepts only `https://app.healingark.in` and `https://app-uat.healingark.in`, so a mistyped
  value fails the run instead of sending the credentials elsewhere.
- **Personal data.** The patient is made up: invented name with the run id, `example.com` email, phone
  `+910000000000`. Registration sends no email or WhatsApp
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java#register`), and the number
  cannot reach a person if a later feature messages it.
- Authorisation is not weakened. The test account is a plain healer, so the journey goes through the real
  `@rbacAuthz` checks (`app/patient/src/main/java/com/pranicdoc/cph/patient/controller/PatientController.java:39`)
  and the real consent gate.
- Sign-in is limited to 10 tries a minute per email
  (`app/common/src/main/java/com/pranicdoc/cph/common/ratelimit/RateLimitFilter.java:117`), with no account
  lockout. Many pull requests pushed in the same minute could hit that limit and fail at "sign in"; real healers
  are not affected, because the bucket is per email.

## Performance

- The application's code is not changed. Each run adds one sign-in, one registration and two or three list loads
  to the target's traffic. That is far below real use.
- CI cost: one extra job per pull request push, in parallel with `CI`. Expected time is about 3-5 minutes
  **[inferred, not measured]**: `npm ci`, the Chromium download and one short test against a site whose writes
  take a few seconds. The job stops at 15 minutes. Public repositories run GitHub-hosted runners for free.
- If the check is made required, pull requests wait for it before merging.

## Rollout and rollback

- Rollout: the owner first creates the test healer in production (made-up name, `Practitioner` role, consents
  accepted), then adds the variable `E2E_BASE_URL=https://app.healingark.in` and the secrets `E2E_USERNAME` and
  `E2E_PASSWORD`. Merging adds the workflow; this card's own pull request is the first run, with an empty
  regression set. Until the settings exist, the check fails with a message naming what is missing.
- Switching to UAT: create the same kind of account in UAT, update the two secrets if they differ, and set
  `E2E_BASE_URL=https://app-uat.healingark.in`. No code change.
- Rollback: disable the workflow in the Actions tab, or revert the pull request. Nothing is deployed. Test
  patients already written to the target stay until a super admin deletes them.

## Test strategy

- The new journey test is itself the main test. It must pass on this card's own pull request against
  `app.healingark.in`, with the summary showing it under **feature** and an empty **regression** set (AC4, AC7).
- The job log is the evidence for AC1 (target printed, real Chromium), AC2 and AC3 (the check step) and AC12.
- AC5 and AC6 (a red check, the named step and a masked screenshot) show only on a failing run. A reviewer can
  push a temporary commit to the pull request branch that changes the expected patient name in the list step,
  check that the check fails, that the summary names "see patient in list" and that the screenshot artifact is
  there with the email masked, then revert the commit. AC2's refusal can be shown the same way by running by hand
  with the variable briefly set to another address, and AC3's by a fork pull request. The builder cannot push or
  change repository settings, so these are left to the owner or the review station, as is the "run by hand shows
  everything under regression" part of AC7.
- AC8, AC9 and AC10 are checked by reading `.github/workflows/e2e.yml`, `e2e/playwright.config.ts` and
  `e2e/fixtures/test-data.ts`, and by searching `e2e/` for any host other than the two allowed addresses.
- AC11: `npm --prefix ui test` runs the same 129 files as before, and `ui/package.json` stays unchanged. The
  factory's `unit_test` command shows this locally (`ui/package.json:12`).
- Locally, the builder can type-check and list the tests (`npx playwright test --list`) without the secrets.
  Running the journey needs the secrets and writes to the live site, so it is confirmed only by the pull
  request's CI run.
