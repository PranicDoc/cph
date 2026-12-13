# Spec: cph: end-to-end tests run after each deploy

Run: 2026-12-13-e2e-tests-on-pr

Revised after owner feedback (revision 3): the end-to-end tests run after a deploy, not on every pull request to
`main`. Each successful deploy to the environment under test is followed, in the same Deploy run, by the
end-to-end tests against that environment. Pull requests no longer get an end-to-end check. The run id keeps its
original name.

Revision 2 (kept): the tests run against the live web app, not a throwaway stack. The target is
`https://app.healingark.in` now. Once UAT exists, the owner switches it by hand to `https://app-uat.healingark.in`,
and a release is promoted to production only after it passes there. The test account's username and password come
from GitHub secrets.

## Problem

cph has no end-to-end tests, and nothing checks an environment after a deploy. The pull request checks are the
backend Gradle build and tests and the UI Vitest unit tests (`.github/workflows/ci.yml`), and the Deploy workflow
ends when the new images are running (`.github/workflows/deploy.yml`). All of these can pass while a whole user
journey through the browser, API, database and cache of the deployed environment is broken, and the break is
found by a healer.

## Users affected

- The owner, who releases, deploys and qualifies environments: every successful deploy to the environment under
  test is followed by an end-to-end run against it, in the same Deploy run, with a report that separates the tests
  new in the deployed release from the existing ones. The owner can also start the same run by hand.
- Healers and patients using the web app: indirectly, a broken journey is found minutes after a deploy instead of
  by a healer. Nothing changes in the application code.
- The live environment the tests target: each run signs in as one dedicated test healer and adds one made-up
  patient to that healer's list.

## Acceptance criteria

### AC1: A successful deploy to the environment under test runs the end-to-end tests against it

- Given a Deploy run whose environment is the target's environment (`prod` while the target is
  `https://app.healingark.in`, `uat` while it is `https://app-uat.healingark.in`)
- When its deploy job succeeds
- Then the same Deploy run runs an end-to-end job after it, shown as its own job in that run
- And the tests are the ones in the deployed commit, so they match the version now live
- And the tests drive a real browser (not jsdom) against the target URL, over HTTPS
- And the job's log names the target URL and the deployed version before any test runs
- And a Deploy run whose deploy job failed or was cancelled, or that deployed to the other environment, runs no
  end-to-end test (the job shows as skipped)
- And a pull request, or a push to `main`, runs no end-to-end test
- And the same run can be started by hand from the Actions tab, against the same target

### AC2: The target is set outside the code and can be switched without a code change

- Given the repository setting that holds the target URL, set by the owner to `https://app.healingark.in`
- When the owner changes it to `https://app-uat.healingark.in`
- Then the next run tests `https://app-uat.healingark.in`, with no commit or pull request, and from then on deploys
  to `uat` (not `prod`) are the ones followed by the end-to-end tests
- And a run with no target set, or with a target that is not one of those two HTTPS addresses, fails before any
  test with a message naming the problem, and sends the credentials nowhere

### AC3: The test account's credentials come only from GitHub secrets

- Given the username and password of the test healer, stored by the owner as GitHub Actions secrets
- When a run signs in
- Then it uses those two secrets and nothing else
- And neither value appears in the repository, in the job log (GitHub masks them), in the run summary or in any
  uploaded artifact
- And a run where either secret is missing fails before any test with a message naming the missing secret, and is
  not reported as skipped or passed

### AC4: First journey passes: the healer signs in, registers a patient and sees the patient in the list

- Given the target environment, holding the test healer account (set up by the owner, see open questions)
- When the test opens the login page, signs in with the secret username and password, opens the patients list,
  opens patient registration from it, enters a made-up patient's details, confirms the patient's consent, signs
  the declaration with the patient's first and last name, and submits
- Then the browser is on the patients list (`/patients`)
- And a row showing that patient's name is visible in the list
- And the end-to-end job passes
- And the patient's name is unique to the run, so two runs never look at each other's patient

### AC5: A failing test fails the job and the Deploy run

- Given a run in which any end-to-end test fails (for example the patient never appears in the list, sign-in is
  refused, or the healer is sent to the legal center)
- When the run finishes
- Then the end-to-end job is reported as failed, not as passed, skipped or neutral, and so is the Deploy run that
  started it
- And the same is true when the target cannot be reached, the tests cannot start, or the deployed version has no
  end-to-end tests: no "passed because none ran"
- And the deployed version stays live: the failure does not roll the deploy back

### AC6: A failure shows which step failed, with a screenshot

- Given an end-to-end test that fails at one step of the journey (for example at "submit registration")
- When the run finishes
- Then the job's log or run summary names the failed test and the step within it that failed, in plain words
  (sign in / open registration / submit registration / see patient in list), with the failing assertion
- And a screenshot of the browser taken at the moment of failure is attached to the run and can be downloaded
  from it, with the username field blacked out
- And a passing run is not required to attach screenshots

### AC7: Results are reported as a feature set and a regression set

- Given a deploy of a commit that adds or changes one or more end-to-end test files compared with the release tag
  before it
- When the end-to-end run finishes
- Then the run summary shows two sets, each with its tests and their pass/fail result and counts:
  **feature** (the tests in end-to-end test files added or changed since the release before the deployed commit)
  and **regression** (every other end-to-end test)
- And a deploy whose commit adds or changes no end-to-end test file shows an empty feature set and every
  end-to-end test under regression
- And a deploy in which every end-to-end test is new (such as the first deploy that contains this card) shows an
  empty regression set without that being an error
- And a run started by hand shows every test under regression
- And a failure in either set fails the job (AC5)

### AC8: The tests reach the environment only through its web pages

- Given the configuration the end-to-end run uses (workflows, Playwright settings, test files)
- When it is read
- Then the only address it contacts is the target URL, through the browser
- And it holds no database, cache, Kafka, mail, WhatsApp, payment or storage address or credential, and connects
  to no database directly
- And the only secrets the end-to-end job receives are the test healer's username and password

### AC9: The journey sends nothing to a real person and spends nothing

- Given the journey running against the live target
- When it runs to its end
- Then no email, WhatsApp message or payment is triggered by it, and no credit is charged (the new case stays
  `LOCKED`)
- And the made-up patient's email address uses a reserved test domain (`example.com`) and its phone number
  cannot belong to a real person

### AC10: Made-up data only in the repository and in artifacts

- Given the test data the end-to-end tests use (patient details) and the artifacts a failed run uploads
- When they are read
- Then every patient name, email address and phone number is made up and defined in the repository
- And no real person's data, and no real credential, appears in the tests, their logs or their screenshots
  (this relies on the test account holding only the tests' own made-up patients, see open questions)

### AC11: The existing UI unit test run does not pick up the end-to-end tests

- Given the change is in place
- When the existing UI unit test command runs (`npm --prefix ui test`, which is `vitest run`, as in `ci.yml`
  and `factory.config.yml`)
- Then it runs no end-to-end test file, and its result does not depend on a browser or a network target
- And it still passes, with the same unit test files as before this change

### AC12: Node 20

- Given the end-to-end job
- When it runs
- Then the Node version it reports is 20, the same major version as the existing CI UI job and `ui/Dockerfile`
  (`node:20-alpine`)

## Non-goals

- Running the end-to-end tests on pull requests, on push to `main`, or on a schedule.
- Starting the application (API, UI, database, cache) inside CI. The tests use the environment that was just
  deployed.
- Rolling back a deploy whose tests fail, promoting a release to production after UAT passes, and Slack messages:
  separate cards. A red end-to-end job only reports.
- Changing what the Deploy workflow deploys, its approval gate or its other jobs.
- Creating, configuring or cleaning up the test healer account, or the UAT environment `app-uat.healingark.in`:
  the owner does both by hand.
- Any journey other than the first one (sign in, register a patient, see the patient in the list). Each later
  journey is its own card.
- Changing application behaviour, the existing backend tests or the existing UI unit tests.

## Risk class

high: no application code or schema changes, but every deploy to production now signs in to the live app with a
real account and writes a patient record there, the Deploy workflow gains a job, and the repository is public, so
the credentials, the target and the artifacts must be shown never to leak or to touch real people's data.

## Migration needed

no: no schema or data change. Each run adds one made-up patient and one `LOCKED` case to the test healer's data
in the target environment, through the web app as any healer would.

## Open questions for the owner

- **What a red end-to-end job after a deploy means.** The deploy has already happened: the new version is live
  and stays live. The Deploy run turns red, and the owner decides whether to roll back by running Deploy again with
  the previous tag (that run is followed by the tests at that older version). Assumption: accepted; automatic
  rollback is a separate card.
- **A break is found after the deploy, not before the merge.** Pull requests get no end-to-end check, so a pull
  request that breaks the journey merges green, and the break shows on the first deploy that contains it.
  Assumption: accepted, as asked; once UAT exists the break shows in UAT before production.
- **Which deploys run the tests.** Assumption: any successful Deploy run whose environment matches the target,
  whatever components it deployed (backend, UI or both), because either can break the journey. With the target at
  `https://app.healingark.in`, only `prod` (VM) deploys run them; Cloud Run `uat` deploys, which serve no UI today,
  do not.
- **Which tests run.** Assumption: the tests in the deployed commit, not the ones on `main`, so a deploy of an older
  tag is tested with that tag's own tests. A deploy of a version made before this card has no end-to-end tests,
  so its end-to-end job fails with a message saying so (AC5).
- **The test account.** Assumption: the owner creates one dedicated healer account in each target environment,
  with a made-up name, the normal `Practitioner` role, every outstanding consent accepted, and no real patients,
  and stores its email and password as the secrets `E2E_USERNAME` and `E2E_PASSWORD`. When a new policy version is
  published, the account must accept it again, or every run fails at "sign in" with the `/legal-center` address in
  its assertion.
- **Where the target URL is kept.** Assumption: a repository variable `E2E_BASE_URL` (not a secret: it is not
  sensitive and shows in the log), which the workflow accepts only if it is `https://app.healingark.in` or
  `https://app-uat.healingark.in`. Adding another environment is a one-line change to the workflows.
- **Where the secrets are kept.** Assumption: repository secrets. A GitHub environment limited to `main` would stop
  a workflow edited on another branch from reading them; the owner can move them there later without a code
  change beyond naming the environment.
- **Test patients pile up.** The `Practitioner` role cannot delete patients, so the test does not clean up after
  itself. Each run adds one patient and one `LOCKED` case to the test account in production, and counts across the
  platform (for example super admin statistics) include them. Assumption: accepted; the owner can delete them as
  a super admin, and deleted patients are erased after the retention window.
- **Bot protection.** If Cloudflare in front of the target challenges or blocks GitHub-hosted runners, every
  run fails at "sign in". Assumption: no challenge today; if one appears, the owner allows the runners, and the
  card does not work around it.
- Does "feature" mean test files or single tests? Assumption: whole end-to-end test files added or changed since
  the release tag before the deployed commit; every test inside such a file counts as feature.
- Where are screenshots kept and for how long? Assumption: as run artifacts, kept 7 days. They are public,
  because the repository is public; the username field is blacked out and the account holds only made-up patients.
- Is there a time limit for the end-to-end job? Assumption: 15 minutes, so a hung run against the live site
  is stopped.
