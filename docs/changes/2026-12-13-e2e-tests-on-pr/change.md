# Change

Revision: 3

Revision 3: the owner asked that "this workflow should be running only after deploying, not on every pr to main".
What this revision changes, point by point:

- **No pull request trigger.** The `E2E` workflow no longer runs on `pull_request`. It runs only when called by
  the Deploy workflow after a successful deploy, or by hand. A pull request and a push to `main` run no end-to-end
  test. `spec.md` is revised to match: title, AC1 (run after a deploy), AC3 (no fork case), AC5 (the Deploy run
  turns red, the deploy is not rolled back), AC7 (feature set measured against the previous release, not a pull
  request's base), non-goals, risk and open questions.
- **Started by the deploy itself.** `.github/workflows/deploy.yml` gains one last job, `e2e`, that calls
  `.github/workflows/e2e.yml` after `deploy_vm` or `deploy_cloudrun` succeeds. It runs only when the deployed
  environment is the target's environment, so a Cloud Run `uat` deploy does not test production.
- **Tests at the deployed version.** The job checks out the deployed commit (`resolve`'s `sha`), so the tests match
  the version that is live, and a test for a feature that is not yet deployed can no longer fail a run.
- **Feature and regression per release.** "Feature" now means the end-to-end test files added or changed since the
  release tag before the deployed commit.
- Unchanged from revision 2: live target from the repository variable `E2E_BASE_URL` with an allow-list,
  credentials from the secrets `E2E_USERNAME` and `E2E_PASSWORD`, run by hand from the Actions tab, unique made-up
  patients, masked failure screenshots and no traces.

Revision 2: the owner asked for the tests to run from GitHub Actions against the live web app, signing in with a
username and password kept in GitHub secrets, against `app.healingark.in` now and `app-uat.healingark.in` once UAT
exists (switched by hand). That revision dropped revision 1's throwaway Docker Compose stack, seeded healer and
database client.

## What changes and why

The change adds one new workflow, one job at the end of the Deploy workflow and a new `e2e/` folder at the
repository root. It changes no application code, setting, Flyway script, backend test or UI unit test, and none of
Deploy's existing jobs.

- **AC1: a run after each successful deploy to the environment under test, and by hand.** Before: Deploy ends with
  `deploy_vm` or `deploy_cloudrun`, and nothing tests the environment after it. After: `deploy.yml` has a last job
  `e2e`, with `needs: [resolve, deploy_vm, deploy_cloudrun]`, that calls `./.github/workflows/e2e.yml` (a
  reusable workflow, `on: workflow_call`). Its condition is: `always()`, `resolve` succeeded, `deploy_vm` or
  `deploy_cloudrun` succeeded, and `inputs.environment` equals the target's environment, which is `uat` when
  `vars.E2E_BASE_URL` is `https://app-uat.healingark.in` and `prod` otherwise. So a failed or cancelled deploy, or
  a deploy to the other environment, leaves the job skipped, while a missing or mistyped target still reaches the
  check step and fails there (AC2). It passes the deployed `sha`, `version` and `environment` as inputs. The job
  appears as `e2e` inside the Deploy run. `e2e.yml` also has `workflow_dispatch`, so the owner can start it from the
  Actions tab; it has no `pull_request`, `push` or `schedule` trigger. The job's `concurrency` group is the target URL, without
  `cancel-in-progress`, so two runs against one target wait for each other instead of signing in together. A
  first step prints the target URL and the
  deployed version (or "run by hand" and the commit). Playwright drives Chromium against the target URL over HTTPS.
- **AC2: target from a repository variable.** `e2e.yml` reads `vars.E2E_BASE_URL`. A check step fails the job
  before anything else runs if it is empty or is not exactly `https://app.healingark.in` or
  `https://app-uat.healingark.in`, so the credentials are never sent to a mistyped address. Switching to UAT is a
  change of the variable in the repository settings; from then on `uat` deploys, not `prod` ones, run the tests.
- **AC3: credentials from secrets.** `e2e.yml` declares the secrets `E2E_USERNAME` and `E2E_PASSWORD`
  (`required: false`, so a missing one reaches the check step's message instead of a GitHub error). `deploy.yml`
  passes exactly these two by name, not `secrets: inherit`. Inside `e2e.yml` they are environment variables of the
  check step (which tests only that they are non-empty) and the Playwright step. The check step fails with "secret
  E2E_USERNAME is not set" (or the password). GitHub masks both values in the log. The test reads them from
  `process.env`; they are never written to a file, a report or the summary.
- **AC4: the first journey.** `e2e/tests/register-patient.spec.ts` has one test in four named steps. **sign in**:
  open `/login`, fill the email and password, submit, and expect to leave `/login` without landing on
  `/legal-center` (the assertion shows the URL). **open registration**: open `/patients`, click "New Patient" and
  land on `/registration`. This works in the classic and the new view. **submit registration**: fill the made-up
  patient's details, confirm the healer's consent attestation and the declaration consents, leave the auto-filled
  signature, and submit. **see patient in list**: the URL is `/patients` and a row shows "first last". The last
  name carries the GitHub run id and attempt (or a timestamp outside CI), so every run registers a new patient:
  the database refuses a second identical one, and two runs never see each other's patient.
- **Tests at the deployed version.** When called by Deploy, `e2e.yml` checks out `inputs.ref` (the deployed `sha`)
  with full history and tags; by hand it checks out the commit the run was started on. The Playwright package, the
  tests and the summary script all come from that commit. If it has no `e2e/tests` folder (a version made before
  this card), a step right after the checkout fails with "the deployed version has no end-to-end tests" (AC5).
- **AC5: failure fails the job and the Deploy run.** Each step exits non-zero on failure, and no step uses
  `continue-on-error`. Playwright runs with `forbidOnly`, `retries: 0` (a retry would register a second patient)
  and fails when it finds no tests. The summary step runs `if: always()` and exits non-zero when the results file
  is missing, or when it lists no tests at all while e2e test files exist. The job has a 15-minute time limit.
  A failed `e2e` job makes the Deploy run's result failed. Nothing is rolled back: the deploy jobs have already
  finished.
- **AC6: failed step and screenshot.** Each journey stage is a `test.step(...)` with the plain names above.
  Playwright's `github` reporter puts the failing test, step and assertion in the log and as an annotation, and
  the summary script also writes them to the run summary. Playwright's own screenshot, trace and video are off.
  Instead, an `afterEach` hook takes a full-page screenshot when the test failed, with the email field masked,
  and attaches it. On failure only, `e2e/test-results/` is uploaded as a run artifact, kept 7 days.
- **AC7: feature and regression sets.** When called by Deploy, the workflow finds the release tag before the
  deployed commit, `PREV=$(git describe --tags --abbrev=0 --match 'v[0-9]*' "$REF^")`, and lists the e2e test
  files added, changed or renamed since then:
  `git diff --name-only --diff-filter=AMR "$PREV" "$REF" -- e2e/tests`. With no earlier tag, every e2e test file
  is listed. On a run by hand the list is empty. `e2e/scripts/summary.mjs` reads Playwright's JSON report and
  writes two tables to `$GITHUB_STEP_SUMMARY`: **feature** (tests in those files) and **regression** (every
  other test), each with its pass/fail counts. An empty set shows "none" and is not an error. Both sets come from
  one Playwright run, and any failure fails the run (AC5).
- **AC8: only the web pages.** The workflows and the Playwright settings hold one address, the target URL, and
  the tests use only the browser. There is no database client, Compose file or service address in `e2e/`. The
  `e2e` job gets only `E2E_USERNAME` and `E2E_PASSWORD`, and no GitHub Packages key (nothing is built). Its
  permissions are `contents: read`.
- **AC9: nothing sent, nothing spent.** Registration sends no message and the case stays `LOCKED`, so no credit
  is charged. The made-up patient's email is at `example.com`, and the phone is `+910000000000`, which matches
  the API's 10-15 digit rule but no Indian mobile number can start with 0, so a later message could not reach a
  person.
- **AC10: made-up data only.** All patient data is in `e2e/fixtures/test-data.ts`. No credential is in the
  repository. The screenshots show only the test account's own pages; with the account holding only the tests'
  patients and having a made-up name, they show no real person.
- **AC11: UI unit tests unchanged.** `e2e/` is a separate Node package beside `ui/`, with its own
  `package.json` and lock file. `npm --prefix ui test` (`vitest run` with root `ui/`) cannot find files outside
  `ui/`, and `ui/package.json` and `ui/package-lock.json` do not change.
- **AC12: Node 20.** The job uses `actions/setup-node` with `node-version: 20` and prints `node --version` before
  installing.

## Design choices

| Decision | Chosen | Rejected, and why |
|---|---|---|
| When it runs | After a successful deploy to the target's environment, plus by hand, as the owner asked | On every pull request to `main` (revision 2): the owner does not want it there, and it tested what was deployed rather than the pull request, so its result did not belong to the pull request. On push to `main` or on a schedule: nothing new is live at those moments |
| How the deploy starts it | A last job in `deploy.yml` calling `e2e.yml` with `workflow_call` | `on: workflow_run` of Deploy: it cannot see the deploy's inputs (environment, commit), so it would test production after a Cloud Run `uat` deploy, and its result would not show on the Deploy run. A step inside the shared `deploy-vm.yml` in `PranicDoc/infra`: a change to another repository, and it would not cover Cloud Run |
| Which deploys run it | Deploy runs whose environment is the target's (`prod` for `app.healingark.in`, `uat` for `app-uat.healingark.in`), any components | Every deploy: a `uat` backend deploy would test production, which did not change. Only deploys that include the UI: a backend deploy can break the journey just as well |
| Which tests run | The ones in the deployed commit | The ones on `main`: a rollback to an older tag would be tested with tests for features it does not have |
| What "feature" means | Test files changed since the release tag before the deployed commit | Since the previous deploy: no record of the previous deploy exists in the repository. Since the pull request's base: there is no pull request after a deploy |
| A failed test after a deploy | The `e2e` job and the Deploy run are red; the version stays live | Automatic rollback: a separate card, and a flaky test could undo a good deploy |
| What the tests run against | The deployed environment at `E2E_BASE_URL` | A throwaway stack built in CI (revision 1): the owner wants the tests to qualify a real environment before promotion |
| Where the target URL lives | Repository variable `E2E_BASE_URL`, checked against an allow-list of the two HTTPS addresses | Hard-coded: switching to UAT would need a pull request. Derived from the deploy's environment alone: the owner switches the target by hand, and `uat` has no UI address yet. No allow-list: a mistyped variable would send the live credentials to another host |
| Where the credentials live | Secrets `E2E_USERNAME`, `E2E_PASSWORD`, passed by name to the called workflow and only to the steps that need them | `secrets: inherit`: the called workflow, and every action in it, would see every secret, including the deploy keys. A file in the repository: public repository |
| How the healer gets in | A dedicated account the owner creates in each target environment | Signing up a new healer in each run: it would leave a new healer account on the live site every run, and a new healer must still accept the consents. Writing to the database directly: the tests reach the target only through its web pages (AC8) |
| Patient identity | Fixed made-up details, last name suffixed with the run id and attempt | A fixed patient: the second run is refused by the unique constraint. A random name: harder to trace a leftover patient back to its run |
| Cleaning up the patient | None; the patients stay in the test account | Deleting it in the test: `Practitioner` has no `PATIENT:DELETE`, and giving the test account more rights would test a healer no real user is |
| Retries | `retries: 0` | Retrying: each retry registers another patient on the live site, and hides flaky behaviour |
| Screenshots | Own `afterEach` screenshot on failure, email field masked; trace and video off | Playwright's `screenshot: 'only-on-failure'`: cannot mask a field. Traces: they record request bodies, including the password, and the artifacts are public |
| Opening registration | Through the patients list's "New Patient" link | The dashboard's button: it exists only in the new view, and the live app's view depends on how it was built |
| Browser test tool | Playwright (`@playwright/test`, Chromium only) | Cypress: heavier runner, and its "step" model is weaker for AC6. Vitest browser mode: meant for component tests, and running it from `ui/` would risk AC11 |
| Where the tests live | Root folder `e2e/` with its own package | `ui/e2e/`: Vitest's default include would pick up `*.spec.ts` there (AC11), and it would add Playwright to the UI image's dependencies |
| Feature vs regression | Whole files, classified after one run | Two Playwright runs, one per set: twice the time and twice the patients on the live site |

## APIs, data, config and flags

- No API, DTO, entity, Flyway script, Spring setting or feature flag changes.
- New reusable workflow `E2E` (`.github/workflows/e2e.yml`): called by Deploy, or started by hand. Inputs when
  called: `ref` (commit to test), `version` and `environment` (for the log and the summary). Secrets:
  `E2E_USERNAME`, `E2E_PASSWORD`.
- Deploy (`.github/workflows/deploy.yml`) gets one more job, `e2e`, after its deploy jobs. Its inputs, its other
  jobs and its approval gate do not change.
- New repository settings the owner must create before the first run: variable `E2E_BASE_URL`
  (`https://app.healingark.in` for now), secrets `E2E_USERNAME` and `E2E_PASSWORD` (the test healer's email and
  password).
- New run artifacts, uploaded on failure only and kept 7 days: masked screenshots. They are public because the
  repository is public.
- Data in the target environment: each run adds one made-up patient, one `LOCKED` case and their declaration,
  snapshot and audit rows to the test healer.
- New repository-level folder `e2e/`. It is not part of `factory.config.yml`'s `ui` language root, so the
  factory's `test` and `unit_test` commands do not run it.

## Files expected to change

- `.github/workflows/e2e.yml`: new (`workflow_call` and `workflow_dispatch` only).
- `.github/workflows/deploy.yml`: edit (new last job `e2e`).
- `e2e/package.json`: new (`@playwright/test`; Node 20).
- `e2e/package-lock.json`: new.
- `e2e/playwright.config.ts`: new (base URL from `E2E_BASE_URL`, Chromium, `forbidOnly`, `retries: 0`,
  trace, video and screenshot off; reporters `list`, `github` and `json`).
- `e2e/fixtures/test-data.ts`: new (made-up patient with a per-run suffix; reads the credentials from the
  environment and fails clearly if they are missing).
- `e2e/tests/register-patient.spec.ts`: new (the four steps and the masked failure screenshot).
- `e2e/scripts/summary.mjs`: new (feature and regression summary, failed step).
- `e2e/.gitignore`: new (`node_modules/`, `test-results/`, `playwright-report/`).
- `docs/architecture.md`: edit. The `deploy` row and External dependencies get the E2E job that follows a deploy
  and the live target it tests. Required because `.github/workflows/**` is in `architecture_paths`.
- `docs/adr/0001-end-to-end-tests-after-deploy.md`: new (see ADR).

Size note: the `pr-size` gate counts every file above except the lock file and `docs/**` against 400 lines.

## ADR

ADR needed: end-to-end tests are Playwright tests in a root `e2e/` package. They run as the last job of the Deploy
workflow, after a successful deploy to the environment chosen by the repository variable `E2E_BASE_URL`
(production now, UAT later), with the tests of the deployed commit, signing in as a dedicated test healer whose
credentials are GitHub secrets; they can also be started by hand, and never run on pull requests. They qualify a
deployed environment, not a pull request. Every later journey card builds on this decision, including its rules
for live data (unique made-up patients, no retries, no traces).
