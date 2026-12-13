# Change

Revision: 1

## What changes and why

The change adds one new workflow and a new `e2e/` folder at the repository root. It changes no application
code, Flyway script, backend test or UI unit test.

- **AC1: a throwaway stack on every pull request to main.** Before: a pull request runs only the Gradle and
  Vitest jobs of `ci.yml`. After: a new workflow, `E2E`, runs on `pull_request` to `main` (opened,
  synchronize, reopened) and shows as its own check. Docker Compose builds the API image from
  `app/Dockerfile` and the UI image from `ui/Dockerfile`, the same Dockerfiles the deploy uses. It starts
  them with `postgres` and `redis` containers and an nginx gateway that serves the UI on `/` and sends
  `/cph/` to the API. This mirrors the proxy used in deployed environments. `docker compose up --wait` waits
  for every healthcheck. A step then prints the API's Flyway lines and fails unless the schema version in
  `flyway_schema_history` equals the highest `V{n}__` script version in `app/server/src/main/resources/db/migration`.
  The file is read from the folder, not hard-coded, so V71 and later work without an edit. Playwright drives
  Chromium against the gateway.
- **AC2: the first journey.** Before: none. After: `e2e/tests/register-patient.spec.ts` has one test in four
  named steps. **sign in**: fill the login form with the made-up healer. **open registration**: click "New
  patient" and land on `/registration`. **submit registration**: fill the made-up patient's details, confirm
  the healer's consent attestation and the declaration consents, leave the auto-filled signature, and
  submit. **see patient in list**: the URL is `/patients` and a row shows "first last". A Playwright global
  setup creates the healer before any test, straight in the throwaway Postgres: a `healer` row with role
  `HEALER` and a BCrypt hash of the made-up password, and a `user_role` row tying it to the `Practitioner`
  role. That role is created by `BaselineRoleSeeder` when the API starts, so the setup runs after the
  health wait. A fresh database has no published policy version, so the consent gate is open and the setup
  writes no consent rows. If a published version ever appears, the test fails on "sign in" with the
  `/legal-center` URL in its assertion, never silently.
- **AC3: failure fails the check.** Each step (build, stack start, Flyway check, seed, tests) exits non-zero
  on failure, and no step uses `continue-on-error`. Playwright runs with `forbidOnly` and fails when it finds
  no tests. The summary step runs `if: always()` and exits non-zero when the results file is missing, or
  when it lists no tests at all while e2e test files exist.
- **AC4: failed step and screenshot.** Each journey stage is a `test.step(...)` with the plain names above.
  Playwright's `github` reporter puts the failing test, step and assertion in the log and as an annotation.
  The summary script also writes them to the run summary. `screenshot: 'only-on-failure'` saves the browser
  at the failure. On failure only, the `e2e/test-results/` folder (screenshots and traces) and the stack's
  container logs are uploaded as run artifacts.
- **AC5: feature and regression sets.** Before: none. After: the workflow lists the e2e test files that this
  pull request added, changed or renamed, after a checkout with full history:
  `git diff --name-only --diff-filter=AMR "$BASE_SHA"...HEAD -- e2e/tests`, where `BASE_SHA` is
  `github.event.pull_request.base.sha`. `e2e/scripts/summary.mjs` reads Playwright's JSON report and writes two tables to `$GITHUB_STEP_SUMMARY`, **feature** (tests in those
  files) and **regression** (every other test), each with its pass/fail counts. An empty set is shown as
  "none" and is not an error. Both sets come from one Playwright run, and any failure fails the run (AC3).
- **AC6: no production or shared data.** The Compose file and the workflow name only the service names
  `postgres`, `redis`, `api`, `ui`, `gateway` and `localhost`. The database password, JWT secret and
  encryption key are made-up literals. The only secret the job receives is `GPR_KEY` (GitHub Packages read
  access for `common-dtos` and `storage-sdk`). It is passed explicitly to the API image build, never with
  `secrets: inherit`, and never to a running container.
- **AC7: outside services off or faked.** The API runs with no Spring profile, so `application-prod.yml`
  and `application-localdev.yml` are not loaded. Every setting comes from the Compose file:
  - Mail: host `localhost`, port 1025, inside the API container, where nothing listens.
  - creditService: `http://localhost:9112` in the API container, where nothing listens.
  - Storage: R2 endpoint `http://localhost:9999` with made-up keys, as `application-test.yaml` does.
  - WhatsApp: the built-in placeholders.
  - Razorpay webhook secret, FME key and internal API key: empty.
  - Outbox sweep scheduler: off.
  - Kafka: left at the default `false`.

  No credit-service or pdfWorker container is part of the stack.
- **AC8: made-up data only.** All test data is in `e2e/fixtures/test-data.ts`: a healer at
  `e2e.healer@example.com` with a made-up password, and a made-up patient with an `example.com` address and an
  invented phone number. The global setup and the test both read that one file.
- **AC9: UI unit tests unchanged.** `e2e/` is a separate Node package beside `ui/`, with its own
  `package.json` and lock file. `npm --prefix ui test` (`vitest run` with root `ui/`) cannot find files
  outside `ui/`, and `ui/package.json` and `ui/package-lock.json` do not change.
- **AC10: Node 20.** The job uses `actions/setup-node` with `node-version: 20` and prints `node --version`
  before installing.

## Design choices

| Decision | Chosen | Rejected, and why |
|---|---|---|
| Where the workflow lives | New `.github/workflows/e2e.yml` in cph, `on: pull_request` with `branches: [main]` | A third job in `ci.yml`: that workflow also runs on push to `main`, which the spec rules out. A reusable workflow in `PranicDoc/infra`: a change to another repository, which needs its own pull request merged first. It can be moved there once a second repository needs it |
| Browser test tool | Playwright (`@playwright/test`, Chromium only) | Cypress: heavier runner, and its "step" model is weaker for AC4. Vitest browser mode: meant for component tests, and running it from `ui/` would risk AC9 |
| Where the tests live | Root folder `e2e/` with its own package | `ui/e2e/`: Vitest's default include would pick up `*.spec.ts` there (AC9), unless `ui/vite.config.ts` changed. It would also add Playwright to the UI image's dependencies |
| How the app is started | Docker Compose with images built from `app/Dockerfile` and `ui/Dockerfile` | A jar built on the runner with a Gradle cache: faster, but not the image that is deployed. `vite dev`/`vite preview`: not the production UI build or nginx config |
| How the browser reaches `/cph` | An e2e-only nginx gateway container (`e2e/gateway.conf`), `/` to `ui:8080` and `/cph/` to `api:9918`, with buffering off for the event stream | Mounting a changed `default.conf` into the UI image: would test a config different from production's. Setting CORS and a cross-origin API base: the UI's API base is fixed at `/cph` |
| Spring settings | No profile, every value as an environment variable in `e2e/docker-compose.yml` | `prod` profile: needs PgBouncer, SMTP auth and `Secure`/`SameSite=None` cookies. `localdev`: hard-codes a local Postgres password and creditService. Both would mean overriding many values. A new `application-e2e.yml` in `app/server/src/main/resources`: it would ship inside the production jar |
| How the healer gets in | Playwright global setup inserts `healer` and `user_role` rows in the throwaway Postgres (Node `pg` client), after the API is healthy | Flyway script: runs in production (forbidden by the spec). `POST /api/v1/bootstrap`: makes a SUPADM, who skips the consent gate and every permission check, so the healer's real path would go untested. Invite plus a mail catcher: needs Mailpit, reading the token from the email and a creditService call. That belongs to a later invite journey card. psql in a workflow step: the data would be split between YAML and the test |
| Password hash | BCrypt computed in the setup (`bcryptjs`) | A hash committed to the repository: it could drift from the password in the fixture |
| Feature vs regression | Whole files added, changed or renamed against `pull_request.base.sha`, classified after one run | Two Playwright runs, one per set: twice the time, and the second run shares state left by the first |
| UI view | The UI image built without `VITE_NEW_VIEW`, which gives the new view | Also testing the classic view: a later card |
| Fork pull requests | The image build fails with a clear error when `GPR_KEY` is empty | Skipping the job for forks: GitHub counts a skipped required check as passing |
| Trigger type | `pull_request` with `permissions: contents: read` | `pull_request_target`: would run fork code with secrets |

## APIs, data, config and flags

- No API, DTO, entity, Flyway script, Spring setting or feature flag changes.
- New CI check `E2E` (workflow `.github/workflows/e2e.yml`). It runs on pull requests to `main` only.
- New run artifacts, uploaded on failure: Playwright screenshots and traces, and container logs. They have
  GitHub's default retention, and they are public because the repository is public. They hold made-up data
  only.
- New repository-level folder `e2e/`. It is not part of `factory.config.yml`'s `ui` language root, so the
  factory's `test` and `unit_test` commands do not run it. That matches the spec: there is no Docker on the
  developer machine.

## Files expected to change

- `.github/workflows/e2e.yml`: new.
- `e2e/package.json`: new (`@playwright/test`, `pg`, `bcryptjs`, `@types/pg`; Node 20).
- `e2e/package-lock.json`: new.
- `e2e/playwright.config.ts`: new (base URL is the gateway, Chromium, `forbidOnly`, screenshot on failure;
  reporters `list`, `github` and `json`).
- `e2e/docker-compose.yml`: new (`postgres`, `redis`, `api`, `ui`, `gateway`, with healthchecks and made-up
  settings).
- `e2e/gateway.conf`: new.
- `e2e/global-setup.ts`: new (creates the made-up healer).
- `e2e/fixtures/test-data.ts`: new.
- `e2e/tests/register-patient.spec.ts`: new.
- `e2e/scripts/summary.mjs`: new (feature and regression summary, failed step).
- `e2e/.gitignore`: new (`node_modules/`, `test-results/`, `playwright-report/`).
- `docs/architecture.md`: edit. The `deploy` row and External dependencies get the E2E workflow and the
  throwaway stack. Required because `.github/workflows/**` is in `architecture_paths`.
- `docs/adr/0001-end-to-end-tests-on-pull-requests.md`: new (see ADR).

Size note: the `pr-size` gate counts every file above except the lock file and `docs/**` against 400 lines,
so the files need to stay lean.

## ADR

ADR needed: end-to-end tests are Playwright tests in a root `e2e/` package. They run only on pull requests to
`main`, against a throwaway Docker Compose stack built from the deploy Dockerfiles, with a seeded made-up
healer and outside services pointed at nothing. Every later journey card builds on this decision.
