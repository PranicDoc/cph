# Impact

Graph: refreshed with `graphify update .` (10,881 nodes). The change touches no code symbol, and the graph does
not index the workflow files, so `graphify affected` has nothing to report. `graphify explain` on
`PatientTrashService` and `graphify query` on `PatientService` and on the deploy workflow gave only class outlines
and the `deploy/deployment.sh` script, so the callers and behaviours below were found and checked in the source.

## Impacted flows

No flow impacted: no application code, setting or schema changes. The new test only drives two existing
flows as they are, password sign-in in `docs/flows/auth-and-onboarding.md` and healer-entered registration
in `docs/flows/patient-registration.md`, on the deployed target. Neither flow's steps, data or failure paths
change, so neither doc needs an edit
(`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/AuthService.java#login`,
`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java#register`). The release and deploy
process does change; it has no flow doc and is described in `docs/architecture.md`, which this change updates.

## Callers and consumers

- **The Deploy workflow.** Its new last job `e2e` depends on `resolve` (`.github/workflows/deploy.yml:48`),
  `deploy_vm` (`.github/workflows/deploy.yml:94`) and `deploy_cloudrun` (`.github/workflows/deploy.yml:113`), and
  uses `resolve`'s `sha` and `version` outputs. The existing jobs, inputs, run name and approval gate do not change.
  - A production VM deploy reaches `e2e` only after the "approve" comment and the services' health checks in the
    shared `deploy-vm.yml` of `PranicDoc/infra`, so the tests start against services that answered healthy.
  - `deploy_vm`'s own condition uses `always()` because a component's build may be skipped
    (`.github/workflows/deploy.yml:97`). `e2e` needs the same `always()`, otherwise a `backend`-only or `ui`-only
    deploy, where one build is skipped, would skip the tests too.
  - The Deploy run takes longer by the end-to-end job, about 3-5 minutes **[inferred, not measured]**, at most 15.
  - A failed `e2e` job makes the whole Deploy run red although the new version is live. Anyone reading Deploy runs
    must read the job list: red with `deploy_vm` green means "deployed, journey broken", not "deploy failed". Rollback stays by hand: run Deploy
    again with the previous tag (`.github/workflows/deploy.yml:6`), which is itself followed by the tests at that
    version.
  - Which deploys run the tests: with `E2E_BASE_URL` at `https://app.healingark.in`, every successful `vm`/`prod`
    deploy. Cloud Run `uat` deploys (backend only, `.github/workflows/deploy.yml:41`) show `e2e` as skipped.
- **Pull requests and pushes to `main`.** Unchanged: they run only `CI / backend` and `CI / ui`
  (`.github/workflows/ci.yml:15`, `.github/workflows/ci.yml:23`). A pull request that breaks the journey merges
  green; the break shows on the first deploy that contains it.
- **A deploy of a version made before this card** (for example a rollback to `v0.3.36`) checks out a commit with no
  `e2e/` folder, so its `e2e` job fails with "the deployed version has no end-to-end tests". This lasts only until
  every version worth rolling back to contains the tests.
- `release.yml` and `ci.yml` are not changed, and nothing else calls `e2e.yml`.
- The live app becomes a dependency of every deploy's result. The journey relies on these behaviours of the
  deployed version; a change to any of them shows up as a failing e2e step after the deploy:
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
  Because the tests come from the deployed commit, a pull request that changes one of these behaviours on purpose
  must change the test in the same pull request, or the next deploy turns red.
- The code factory: `e2e/**` sits outside every `factory.config.yml` language root, so the coverage and
  unclaimed-source gates do not look at it. The `pr-size` gate does count it (400-line limit).
  `.github/workflows/e2e.yml` and `.github/workflows/deploy.yml` match `architecture_paths`, so
  `docs/architecture.md` must be updated in the same pull request (`docs/architecture.md:29`).

## Data and migration

- No schema change and no Flyway script.
- **Production data is written.** While the target is `app.healingark.in`, every production deploy and every run
  by hand adds to the test healer in production: one `patient`, its `patient_medical_history`, one `healing_case`
  in `LOCKED` state, its `declaration` and `case_medical_snapshot`, and `audit_log` rows
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:146`,
  `app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java:153`). That is one patient per
  deploy, far fewer than one per pull request push in revision 2.
- Nothing removes them: the test healer cannot delete patients
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/controller/PatientController.java:69`). A super admin can
  delete them; they then sit in the trash for 45 days before the nightly erase
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientTrashService.java:33`).
- Platform-wide counts that include every healer's patients or cases (for example super admin views) include the
  test patients.
- Each run's patient has a unique last name, so the unique constraint on clinic, name and phone is never hit
  (`app/server/src/main/resources/db/migration/V11__add_contact_hash_for_unique_patient_check.sql:10`).
- Once the variable points at `app-uat.healingark.in`, all of this happens in UAT after UAT deploys instead, and
  production gets no more test data.

## API and DTO compatibility

No API, DTO or `common-dtos` contract changes. Nothing for pdfWorker, creditService or the UI to adapt.

## Security

- **Live credentials in a public repository's CI.** The repository is public. `e2e.yml` has no `pull_request` or
  `pull_request_target` trigger, so no pull request, from a fork or not, ever runs it, and its permissions are
  `contents: read`. It runs only from Deploy or by hand, which both need write access to the repository. Someone
  with write access could still read `E2E_USERNAME` and `E2E_PASSWORD` from a workflow they change on a branch,
  as with any repository secret; that is why the account must be a dedicated test healer with the plain
  `Practitioner` role, no admin role and no real patients, and why its password must not be reused anywhere.
  Moving the two secrets to a GitHub environment limited to `main` would close this (open question in the spec).
- Deploy passes the two secrets by name, never `secrets: inherit`, so the called workflow does not see the deploy
  and registry secrets the other Deploy jobs inherit (`.github/workflows/deploy.yml:74`). Inside it, only the check
  step and the Playwright step get them. GitHub masks both values in the log. The test never prints them, and they
  are not in the JSON report or the summary.
- **Code that sees the secrets.** The tests and scripts come from the deployed commit, which already passed CI and,
  for a tag, was released by the owner. A run by hand uses the commit it was started on, which the person starting
  it chooses.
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
  lockout. With one run per deploy this limit is not reached; runs are queued one at a time per target.

## Performance

- The application's code is not changed. Each run adds one sign-in, one registration and two or three list loads
  to the target's traffic, once per deploy.
- CI cost: one extra job per deploy to the target's environment, about 3-5 minutes **[inferred, not measured]**:
  `npm ci`, the Chromium download and one short test against a site whose writes take a few seconds. The job stops
  at 15 minutes. Public repositories run GitHub-hosted runners for free. Pull requests get no extra job.

## Rollout and rollback

- Rollout: the owner first creates the test healer in production (made-up name, `Practitioner` role, consents
  accepted), then adds the variable `E2E_BASE_URL=https://app.healingark.in` and the secrets `E2E_USERNAME` and
  `E2E_PASSWORD`. This card's pull request runs no end-to-end test. After it merges, the first chance to see the
  test run is a run by hand from the Actions tab on `main` (every test under regression) or the next production
  deploy (the test under feature, regression empty, since the release before it has no e2e tests). Until the
  settings exist, the `e2e` job fails with a message naming what is missing, and so the Deploy run is red.
- Switching to UAT: create the same kind of account in UAT, update the two secrets if they differ, and set
  `E2E_BASE_URL=https://app-uat.healingark.in`. From then on `uat` deploys run the tests and `prod` deploys do not.
  No code change.
- Rollback of this change: revert the pull request, which removes the `e2e` job from Deploy. Disabling the `E2E`
  workflow in the Actions tab stops runs by hand, but whether GitHub still runs it when Deploy calls it was not
  checked, so reverting is the sure way. Nothing is deployed by the change. Test patients already written to the
  target stay until a super admin deletes them.

## Test strategy

- The new journey test is itself the main test. It cannot run on this card's pull request (no pull request
  trigger, and the workflow must be on `main` before it can be started by hand). After merge the owner runs it by
  hand on `main` against `app.healingark.in` and then sees it after the next production deploy, with the summary
  showing it under **feature** and an empty **regression** set (AC1, AC4, AC7).
- The job log is the evidence for AC1 (target and version printed, real Chromium), AC2 and AC3 (the check step)
  and AC12. The Deploy run's job list shows `e2e` after `deploy_vm`, and skipped after a Cloud Run `uat` deploy.
- AC5 and AC6 (a red job, the named step and a masked screenshot) show only on a failing run. The owner can show
  them with a run by hand on a branch whose expected patient name in the list step is changed: the job fails, the
  summary names "see patient in list" and the screenshot artifact is there with the email masked. AC2's refusal
  can be shown the same way by running by hand with the variable briefly set to another address. The builder
  cannot push, run workflows or change repository settings, so these are left to the owner.
- Before merge, the builder checks the workflows by reading them and, if available, with `actionlint`: the `e2e`
  job's `needs`, `always()` condition and environment match in `deploy.yml`; `e2e.yml`'s triggers are only
  `workflow_call` and `workflow_dispatch`; secrets are passed by name. The `git describe` and `git diff` commands
  for AC7 can be run locally against the existing tags (`v0.3.35`, `v0.3.36`).
- AC8, AC9 and AC10 are checked by reading `.github/workflows/e2e.yml`, `.github/workflows/deploy.yml`,
  `e2e/playwright.config.ts` and `e2e/fixtures/test-data.ts`, and by searching `e2e/` for any host other than the
  two allowed addresses.
- AC11: `npm --prefix ui test` runs the same 129 files as before, and `ui/package.json` stays unchanged. The
  factory's `unit_test` command shows this locally (`ui/package.json:12`).
- Locally, the builder can type-check and list the tests (`npx playwright test --list`) without the secrets.
  Running the journey needs the secrets and writes to the live site, so it is confirmed only after merge.
