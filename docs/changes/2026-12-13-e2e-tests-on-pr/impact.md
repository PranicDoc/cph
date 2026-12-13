# Impact

Graph: refreshed with `graphify update .` (10,850 nodes). The change touches no code symbol, so
`graphify affected` has nothing to report. `graphify explain` was used on the symbols the journey crosses
(`ProtectedRoute`, `outstandingConsents()`, `BaselineRoleSeeder`), and each answer was checked in the source.

## Impacted flows

No flow impacted: no application code, setting or schema changes. The new test only drives two existing
flows as they are, password sign-in in `docs/flows/auth-and-onboarding.md` and healer-entered registration
in `docs/flows/patient-registration.md`. Neither flow's steps, data or failure paths change, so neither doc
needs an edit
(`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/AuthService.java#login`,
`app/patient/src/main/java/com/pranicdoc/cph/patient/service/PatientService.java#register`).

## Callers and consumers

- Pull requests to `main`: each one gets a new `E2E` check next to `CI / backend` and `CI / ui`
  (`.github/workflows/ci.yml:15`, `.github/workflows/ci.yml:23`). The existing jobs stay as they are, and
  the new workflow does not call or wait for them.
- `deploy.yml` and `release.yml` are not changed. The e2e job builds images from the same Dockerfiles as
  `.github/workflows/deploy.yml:66` and `.github/workflows/deploy.yml:83`, but it pushes nothing and tags
  nothing for a registry.
- `app/Dockerfile` and `ui/Dockerfile` get a new caller. From now on, a change that breaks either image build
  fails the `E2E` check on the pull request, not only at deploy time (`app/Dockerfile:44`, `ui/Dockerfile:27`).
- The journey relies on these behaviours. A later change to any of them shows up as a failing e2e step, not
  as a code conflict:
  - the consent gate stays open when no policy version is published
    (`app/consent/src/main/java/com/pranicdoc/cph/consent/service/ConsentService.java:211`,
    `ui/src/components/ProtectedRoute.tsx:60`);
  - the `Practitioner` seed carries `PATIENT` CREATE and READ
    (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/baseline/BaselineRole.java:55`);
  - the healer's signature is auto-filled (`ui/src/pages/Registration.tsx:235`);
  - the patient is sent to `/patients` after registration (`ui/src/pages/Registration.tsx:207`);
  - "New patient" opens `/registration` (`ui/src/ui-new/pages/NewDashboard.tsx:59`).
- The code factory: `e2e/**` sits outside every `factory.config.yml` language root, so the coverage and
  unclaimed-source gates do not look at it. The `pr-size` gate does count it (400-line limit).
  `.github/workflows/e2e.yml` matches `architecture_paths`, so `docs/architecture.md` must be updated in the
  same pull request (`docs/architecture.md:29`).

## Data and migration

- No schema or data change in any shared environment. No Flyway script is added.
- In the throwaway database only: Flyway applies V1 to V70 (or whatever is latest at the time,
  `app/server/src/main/resources/db/migration/V70__registration_link_registered_patient.sql:1`), the API seeds
  the `Practitioner` role (`app/rbac/src/main/java/com/pranicdoc/cph/rbac/baseline/BaselineRoleSeeder.java:29`),
  the global setup inserts one `healer` row and one `user_role` row, and the journey writes one patient and
  one `LOCKED` case. Everything is discarded with the runner.
- This is the first time CI applies the real Flyway chain to PostgreSQL. Backend tests use H2 with Flyway
  off (`app/server/src/test/resources/application-test.yaml:23`). A migration that is broken on PostgreSQL
  now fails this check before it reaches production.

## API and DTO compatibility

No API, DTO or `common-dtos` contract changes. Nothing for pdfWorker, creditService or the UI to adapt.

## Security

- The repository is public. The workflow uses `on: pull_request`, never `pull_request_target`, with
  `permissions: contents: read`, so fork code never runs with secrets or a write token.
- The only secret used is `GPR_KEY`, which gives read access to GitHub Packages. It is passed to the API image
  build as a build argument, as deploy does (`app/Dockerfile:5`). The image is never pushed and is gone when
  the runner ends. No container gets a database, Redis, mail, WhatsApp, Razorpay, creditService, R2 or FME
  credential.
- The API runs with no Spring profile, so the production datasource and PgBouncer settings
  (`app/server/src/main/resources/application-prod.yml:11`) are never loaded. Every host in the Compose file
  is a Compose service or `localhost`.
- Postgres and the gateway publish ports on the runner's `127.0.0.1` only. The global setup reaches Postgres
  there, and Playwright reaches the gateway there.
- Made-up data only (`example.com` addresses, invented names and phone numbers, and a password that lives in
  the repository). The secret values in the Compose file (DB password, JWT secret, encryption key) are
  throwaway literals with no use outside the run. Screenshots, traces and container logs are public run
  artifacts and contain only this data.
- Authorisation is not weakened. The seeded healer is a plain `HEALER` with the same `Practitioner` grants as
  any onboarded healer, so the journey goes through the real `@rbacAuthz` checks
  (`app/patient/src/main/java/com/pranicdoc/cph/patient/controller/PatientController.java:39`) and the real
  consent gate.

## Performance

- The application's runtime is not affected.
- CI cost: each pull request gets one extra job, which runs in parallel with `CI`. Expected time is about
  10-15 minutes **[inferred, not measured]**: the Gradle build inside Docker without a cache, the UI build,
  the Chromium download and one short test. Public repositories run GitHub-hosted runners for free. The spec
  sets no time limit, and the job uses the default timeout.
- If the check is made required, pull requests wait for it before merging.

## Rollout and rollback

- Rollout: merging adds the workflow. It runs from the next pull request to `main`. This card's own pull
  request is the first run, with an empty regression set. Making `E2E` a required status is a separate
  branch-protection change by the owner.
- Rollback: disable the workflow in the Actions tab, or revert the pull request. Nothing is deployed, no data
  is written outside the runner, and no other workflow depends on it.

## Test strategy

- The new journey test is itself the main test. It must pass on this card's own pull request, with the
  summary showing it under **feature** and an empty **regression** set (AC2, AC5).
- The job log is the evidence for AC1 (the stack starting, and the Flyway version matching the latest
  script), AC7 and AC10.
- AC3 and AC4 (a red check, the named step and a screenshot): these are shown only by a failing run. A
  reviewer can push a temporary commit to the pull request branch that changes the expected patient name,
  check that the check fails, that the summary names "see patient in list" and that the screenshot artifact
  is there, then revert the commit. The builder cannot push, so this is left to the owner or the review
  station, as is the "later pull request lists it under regression" part of AC5.
- AC6 and AC8 are checked by reading `e2e/docker-compose.yml`, `.github/workflows/e2e.yml` and
  `e2e/fixtures/test-data.ts`.
- AC9: `npm --prefix ui test` runs the same 129 files as before, and `ui/package.json` stays unchanged. The
  factory's `unit_test` command shows this locally (`ui/package.json:12`).
- Nothing can be run locally: there is no Docker on the developer machine. Only the pull request's CI run can
  confirm the stack and the journey.
