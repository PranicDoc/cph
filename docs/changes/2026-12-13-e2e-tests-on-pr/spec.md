# Spec: cph: end-to-end tests run on every pull request

Run: 2026-12-13-e2e-tests-on-pr

## Problem

cph has no end-to-end tests. The pull request checks today are the backend Gradle build and tests and the UI
Vitest unit tests (`.github/workflows/ci.yml`). Both can pass while a whole user journey through the browser,
API, database and cache is broken, and the break is found in production.

## Users affected

- The owner, who merges and releases: every pull request to `main` gets an end-to-end check that must pass,
  with a report that separates the new tests from the existing ones.
- Healers and patients using the web app: indirectly, fewer broken journeys reach production.
- Nothing changes in the running application for any user.

## Acceptance criteria

### AC1: Every pull request to main runs the end-to-end tests against a throwaway stack

- Given a pull request whose base branch is `main`
- When the pull request is opened, or a new commit is pushed to it
- Then the pull request shows an end-to-end check, separate from the existing backend and UI checks
- And the check's log shows that, before any test ran, it started its own UI, API, PostgreSQL database and
  Redis cache inside the CI run, and that Flyway applied every migration in
  `app/server/src/main/resources/db/migration` to that empty database (at the base commit the latest is V70)
- And the tests drive a real browser (not jsdom) against that UI

### AC2: First journey passes: a healer signs in, registers a patient and sees the patient in the list

- Given the throwaway stack from AC1, holding one made-up healer account (email and password known to the test)
  that can reach the patient pages without being sent to the legal center
- When the test opens the login page, signs in with that healer's email and password, opens patient
  registration from the healer app, enters a made-up patient's details, confirms the patient's consent, signs the
  declaration with the patient's first and last name, and submits
- Then the browser is on the patients list (`/patients`)
- And a row showing that patient's name is visible in the list
- And the end-to-end check passes

### AC3: A failing test fails the pull request check

- Given a pull request in which any end-to-end test fails (for example the patient never appears in the list,
  or sign-in is refused)
- When the end-to-end run finishes
- Then the end-to-end check on the pull request is reported as failed, not as passed, skipped or neutral
- And the same is true when the throwaway stack cannot start or the migrations fail: no tests passing because
  none ran

### AC4: A failure shows which step failed, with a screenshot

- Given an end-to-end test that fails at one step of the journey (for example at "register patient")
- When the run finishes
- Then the check's log or run summary names the failed test and the step within it that failed, in plain words
  (sign in / open registration / submit registration / see patient in list), with the failing assertion
- And a screenshot of the browser taken at the moment of failure is attached to the CI run and can be
  downloaded from it
- And a passing run is not required to attach screenshots

### AC5: Results are reported as a feature set and a regression set

- Given a pull request that adds or changes one or more end-to-end test files compared with its base
- When the end-to-end run finishes
- Then the run summary shows two sets, each with its tests and their pass/fail result and counts:
  **feature** (the tests in end-to-end test files added or changed by this pull request) and **regression**
  (every other end-to-end test)
- And a pull request that adds or changes no end-to-end test file shows an empty feature set and every
  end-to-end test under regression
- And a pull request in which every end-to-end test is new (such as this card's own pull request) shows an
  empty regression set without that being an error
- And once this card is merged, a later pull request that does not touch the first journey's test file reports
  it under regression
- And a failure in either set fails the check (AC3)

### AC6: Never touches production or any shared database

- Given the configuration the end-to-end run uses (workflow, stack definition, application settings)
- When it is read
- Then the database and cache it points at exist only inside the CI run and are discarded with it
- And it names no production or shared host for PostgreSQL, PgBouncer, Redis or Kafka, and no Aiven, Neon or
  other hosted-database address
- And the end-to-end job is given no secret that holds a production or shared database, cache, mail, WhatsApp,
  payment or storage credential

### AC7: Outside services are switched off or faked

- Given the throwaway stack running the first journey
- When the journey runs to its end
- Then it passes with no real mail (SMTP), WhatsApp, payment (creditService, Razorpay) or file storage
  (Cloudflare R2) credential configured
- And the stack's configuration shows each of those either switched off or pointed at a fake inside the CI run,
  so no message, payment or file leaves the CI runner
- And Kafka stays disabled (the default `app.enable.kafka=false`)
- And neither credit-service nor pdfWorker is part of the stack

### AC8: Made-up data only

- Given the test data the end-to-end tests use (healer account, password, patient details)
- When it is read in the repository
- Then every name, email address, phone number and password is made up and defined in the repository; email
  addresses use a reserved test domain (such as `example.com`)
- And no real person's data, real account or real credential appears in the tests, their logs or their
  screenshots

### AC9: The existing UI unit test run does not pick up the end-to-end tests

- Given the change is in place
- When the existing UI unit test command runs (`npm --prefix ui test`, which is `vitest run`, as in `ci.yml`
  and `factory.config.yml`)
- Then it runs no end-to-end test file, and its result does not depend on a browser or a running stack
- And it still passes, with the same unit test files as before this change

### AC10: Node 20

- Given the end-to-end job in CI
- When it runs
- Then the Node version it reports is 20, the same major version as the existing CI UI job and `ui/Dockerfile`
  (`node:20-alpine`)

## Non-goals

- Post-deploy checks, Slack messages and rollback (separate cards).
- Any journey other than the first one (sign in, register a patient, see the patient in the list). Each later
  journey is its own card.
- Running credit-service or pdfWorker in the test stack.
- Running the end-to-end tests on the developer machine: there is no Docker there; they are verified by CI on
  the pull request.
- Running the end-to-end tests on push to `main`, on a schedule or against any deployed environment.
- Changing application behaviour, the existing backend tests or the existing UI unit tests.
- Making the check a required status in GitHub branch protection (a repository setting, see open questions).

## Risk class

medium: no application code or schema changes, but it adds a blocking check to every pull request on a public
repository, and the stack's configuration must be shown never to reach production data or real outside services.

## Migration needed

no: no schema or data change. The throwaway database gets the existing Flyway migrations as they are; the
made-up healer must not be added through a Flyway script, because those scripts also run in production.

## Open questions for the owner

- How does the made-up healer get into the throwaway database, and past the consent gate? `ProtectedRoute`
  sends a healer with outstanding consents to `/legal-center`. Assumption: the test setup creates the healer
  (and anything it needs, such as a role allowing patient registration and accepted consents, if a fresh
  database has active consent types) only inside the throwaway stack, never through a Flyway script.
- Which UI view does the journey use? The app has a classic and a new view (`useUiVersion`). Assumption: the
  view a newly created healer gets by default; the other view is left to a later card.
- Pull requests from forks: the backend build needs the GitHub Packages key (`use_gpr_key: true`) for
  `common-dtos` and `storage-sdk`, and GitHub does not give secrets to fork pull requests. Assumption:
  "every pull request" means pull requests from branches of this repository; for a fork pull request the check
  may fail or be skipped, and that is acceptable for now.
- Does the journey work without credit-service? Assumption: yes. Registering a patient creates a `LOCKED` case
  and no credit is charged until the case is unlocked (`HealingCase`). Screens that call credit-service through
  the proxy (such as a balance shown after sign-in) may show an error without failing the journey. If the
  journey proves impossible without it, the builder reports this rather than adding credit-service silently.
- Should the end-to-end check be a required status in branch protection? Assumption: yes, and the owner sets
  that in GitHub; this card only makes the check fail when a test fails.
- Does "feature" mean test files or single tests? Assumption: whole end-to-end test files added or changed in
  the pull request (compared with its base); every test inside such a file counts as feature.
- Where are screenshots kept and for how long? Assumption: as CI run artifacts with GitHub's default
  retention; they are public, which is acceptable because they hold made-up data only.
- Is there a time limit for the end-to-end check? Assumption: none beyond the CI default; the card sets none.
