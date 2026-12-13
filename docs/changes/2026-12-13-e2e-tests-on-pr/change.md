# Change

Revision: 1
Revision 2: the owner asked for the tests to run from GitHub Actions against the live web app, signing in with a
username and password kept in GitHub secrets. The target is `app.healingark.in` now; the owner will switch it by
hand to `app-uat.healingark.in` once UAT exists, and promote a release to production only after it passes there.
What this revision changes, point by point:

- **Live target instead of a throwaway stack.** The Docker Compose stack (API, UI, PostgreSQL, Redis, nginx
  gateway), the Flyway version check and the image builds are removed. Playwright drives Chromium against the
  target URL. `spec.md` is revised to match (AC1, AC2, AC8, risk class high, new non-goals).
- **Credentials from secrets.** The test healer is no longer seeded into a database. The owner creates it in the
  target environment, and the job reads its email and password from the secrets `E2E_USERNAME` and
  `E2E_PASSWORD` (AC3). The made-up healer in the repository, the global setup, `pg` and `bcryptjs` are removed.
- **Target set by hand, without a code change.** The URL comes from the repository variable `E2E_BASE_URL`,
  accepted only if it is `https://app.healingark.in` or `https://app-uat.healingark.in` (AC2).
- **Qualifying an environment.** The workflow can also be started by hand, so the owner can test the target
  after a deploy, before promoting (AC1).
- **Live-data safety.** Each run registers a patient with a name unique to the run, an `example.com` address
  and a phone number no person can have. Screenshots black out the username, and no trace or video is kept, so
  the password never reaches an artifact (AC6, AC9, AC10). The consequences for production data and for what a
  pull request check means are set out in `impact.md` and in the spec's open questions.

## What changes and why

The change adds one new workflow and a new `e2e/` folder at the repository root. It changes no application
code, setting, Flyway script, backend test or UI unit test.

- **AC1: a run on every pull request to main, and by hand.** Before: a pull request runs only the Gradle and
  Vitest jobs of `ci.yml`, and nothing tests a deployed environment. After: a new workflow, `E2E`, runs on
  `pull_request` to `main` (opened, synchronize, reopened) and shows as its own check. It also has
  `workflow_dispatch`, so the owner can start it from the Actions tab. A `concurrency` group per pull request
  cancels a run made stale by a newer commit. Playwright drives Chromium against the target URL over HTTPS.
  A first step prints the target URL.
- **AC2: target from a repository variable.** The workflow reads `vars.E2E_BASE_URL`. A check step fails the job
  before anything else runs if it is empty or is not exactly `https://app.healingark.in` or
  `https://app-uat.healingark.in`, so the credentials are never sent to a mistyped address. Switching to UAT is
  a change of the variable in the repository settings.
- **AC3: credentials from secrets.** The secrets `E2E_USERNAME` and `E2E_PASSWORD` are passed as environment
  variables to the Playwright step only. The same check step fails the job with "secret E2E_USERNAME is not set"
  (or the password) when one is empty, which is the case on fork and Dependabot pull requests. GitHub masks both
  values in the log. The test reads them from `process.env`; they are never written to a file, a report or the
  summary.
- **AC4: the first journey.** `e2e/tests/register-patient.spec.ts` has one test in four named steps. **sign in**:
  open `/login`, fill the email and password, submit, and expect to leave `/login` without landing on
  `/legal-center` (the assertion shows the URL). **open registration**: open `/patients`, click "New Patient" and
  land on `/registration`. This works in the classic and the new view. **submit registration**: fill the made-up
  patient's details, confirm the healer's consent attestation and the declaration consents, leave the auto-filled
  signature, and submit. **see patient in list**: the URL is `/patients` and a row shows "first last". The last
  name carries the GitHub run id and attempt (or a timestamp outside CI), so every run registers a new patient:
  the database refuses a second identical one, and two runs never see each other's patient.
- **AC5: failure fails the check.** Each step exits non-zero on failure, and no step uses `continue-on-error`.
  Playwright runs with `forbidOnly`, `retries: 0` (a retry would register a second patient) and fails when it
  finds no tests. The summary step runs `if: always()` and exits non-zero when the results file is missing, or
  when it lists no tests at all while e2e test files exist. The job has a 15-minute time limit.
- **AC6: failed step and screenshot.** Each journey stage is a `test.step(...)` with the plain names above.
  Playwright's `github` reporter puts the failing test, step and assertion in the log and as an annotation, and
  the summary script also writes them to the run summary. Playwright's own screenshot, trace and video are off.
  Instead, an `afterEach` hook takes a full-page screenshot when the test failed, with the email field masked,
  and attaches it. On failure only, `e2e/test-results/` is uploaded as a run artifact, kept 7 days.
- **AC7: feature and regression sets.** On a pull request, after a checkout with full history, the workflow
  lists the e2e test files that the pull request added, changed or renamed:
  `git diff --name-only --diff-filter=AMR "$BASE_SHA"...HEAD -- e2e/tests`, where `BASE_SHA` is
  `github.event.pull_request.base.sha`. On a run started by hand the list is empty. `e2e/scripts/summary.mjs`
  reads Playwright's JSON report and writes two tables to `$GITHUB_STEP_SUMMARY`: **feature** (tests in those
  files) and **regression** (every other test), each with its pass/fail counts. An empty set shows "none" and is
  not an error. Both sets come from one Playwright run, and any failure fails the run (AC5).
- **AC8: only the web pages.** The workflow and the Playwright settings hold one address, the target URL, and
  the tests use only the browser. There is no database client, Compose file or service address in `e2e/`. The job
  gets only `E2E_USERNAME` and `E2E_PASSWORD`, by name, never with `secrets: inherit`, and no GitHub Packages key
  (nothing is built).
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
| What the tests run against | The deployed environment at `E2E_BASE_URL`, as the owner asked | A throwaway stack built in CI (revision 1): the owner wants the tests to qualify a real environment before promotion. It would test the pull request's code, but not the real proxy, cookies, consent records and data |
| Where the target URL lives | Repository variable `E2E_BASE_URL`, checked against an allow-list of the two HTTPS addresses | Hard-coded in `playwright.config.ts`: switching to UAT would need a pull request. A secret: the URL is not sensitive and is better visible in the log. No allow-list: a mistyped variable would send the live credentials to another host |
| Where the credentials live | Secrets `E2E_USERNAME`, `E2E_PASSWORD`, passed by name to the Playwright step only | `secrets: inherit` or job-level `env`: every step, including third-party actions, would see them. A file in the repository: public repository |
| When it runs | `pull_request` to `main`, plus `workflow_dispatch` | Only on pull requests: the owner could not test a freshly deployed UAT without opening one. Triggered by `deploy.yml`: a separate card (non-goal) |
| Trigger type | `pull_request` with `permissions: contents: read` | `pull_request_target`: would run fork code with the live credentials |
| Fork and Dependabot pull requests | The check step fails with "secret ... is not set" | Skipping the job: GitHub counts a skipped required check as passing |
| How the healer gets in | A dedicated account the owner creates in each target environment | Signing up a new healer in each run: it would leave a new healer account on the live site every run, and a new healer must still accept the consents before reaching the patient pages. Writing to the database directly: the tests reach the target only through its web pages (AC8) |
| Patient identity | Fixed made-up details, last name suffixed with the run id and attempt | A fixed patient: the second run is refused by the unique constraint. A random name: harder to trace a leftover patient back to its run |
| Cleaning up the patient | None; the patients stay in the test account | Deleting it in the test: `Practitioner` has no `PATIENT:DELETE`, and giving the test account more rights would test a healer no real user is |
| Retries | `retries: 0` | Retrying: each retry registers another patient on the live site, and hides flaky behaviour |
| Screenshots | Own `afterEach` screenshot on failure, email field masked; trace and video off | Playwright's `screenshot: 'only-on-failure'`: cannot mask a field. Traces: they record request bodies, including the password, and the artifacts are public |
| Opening registration | Through the patients list's "New Patient" link | The dashboard's button: it exists only in the new view, and the live app's view depends on how it was built |
| Browser test tool | Playwright (`@playwright/test`, Chromium only) | Cypress: heavier runner, and its "step" model is weaker for AC6. Vitest browser mode: meant for component tests, and running it from `ui/` would risk AC11 |
| Where the tests live | Root folder `e2e/` with its own package | `ui/e2e/`: Vitest's default include would pick up `*.spec.ts` there (AC11), and it would add Playwright to the UI image's dependencies |
| Where the workflow lives | New `.github/workflows/e2e.yml` in cph | A job in `ci.yml`: that workflow also runs on push to `main`. A reusable workflow in `PranicDoc/infra`: a change to another repository first; it can move there when a second repository needs it |
| Feature vs regression | Whole files added, changed or renamed against `pull_request.base.sha`, classified after one run | Two Playwright runs, one per set: twice the time and twice the patients on the live site |

## APIs, data, config and flags

- No API, DTO, entity, Flyway script, Spring setting or feature flag changes.
- New CI check `E2E` (workflow `.github/workflows/e2e.yml`), on pull requests to `main` and by hand.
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

- `.github/workflows/e2e.yml`: new.
- `e2e/package.json`: new (`@playwright/test`; Node 20).
- `e2e/package-lock.json`: new.
- `e2e/playwright.config.ts`: new (base URL from `E2E_BASE_URL`, Chromium, `forbidOnly`, `retries: 0`,
  trace, video and screenshot off; reporters `list`, `github` and `json`).
- `e2e/fixtures/test-data.ts`: new (made-up patient with a per-run suffix; reads the credentials from the
  environment and fails clearly if they are missing).
- `e2e/tests/register-patient.spec.ts`: new (the four steps and the masked failure screenshot).
- `e2e/scripts/summary.mjs`: new (feature and regression summary, failed step).
- `e2e/.gitignore`: new (`node_modules/`, `test-results/`, `playwright-report/`).
- `docs/architecture.md`: edit. The `deploy` row and External dependencies get the E2E workflow and the live
  target it tests. Required because `.github/workflows/**` is in `architecture_paths`.
- `docs/adr/0001-end-to-end-tests-on-pull-requests.md`: new (see ADR).

Size note: the `pr-size` gate counts every file above except the lock file and `docs/**` against 400 lines.
Without the Compose stack and global setup the change is smaller than revision 1.

## ADR

ADR needed: end-to-end tests are Playwright tests in a root `e2e/` package, run from GitHub Actions against a
deployed environment chosen by the repository variable `E2E_BASE_URL` (production now, UAT later), signing in as
a dedicated test healer whose credentials are GitHub secrets. They run on pull requests to `main` and by hand,
and they qualify an environment rather than the pull request's code. Every later journey card builds on this
decision, including its rules for live data (unique made-up patients, no retries, no traces).
