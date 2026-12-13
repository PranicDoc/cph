# ADR 0001: End-to-end tests run after each deploy

Status: Accepted (2026-12-13)

## Context

The repository has no end-to-end coverage. Nothing checks a deployed environment after a deploy: a deploy can
succeed while sign-in, registration or the patients list is broken. A UAT environment is planned but does not
exist yet.

## Decision

- The end-to-end tests are Playwright tests in a root `e2e/` package.
- They run as the last job of the Deploy workflow (`e2e`, through the reusable `.github/workflows/e2e.yml`),
  after a successful deploy to the environment that `E2E_BASE_URL` points at, and against the commit that was
  deployed. The environment is production now and UAT later.
- The target comes from the repository variable `E2E_BASE_URL`, checked against an allow-list of the two
  healingark.in hosts before any test runs.
- The tests sign in as a dedicated test healer. Its credentials are GitHub secrets, passed by name
  (`E2E_USERNAME`, `E2E_PASSWORD`), never inherited.
- The workflow can also be started by hand. It never runs on pull requests: it qualifies a deployed environment,
  not a proposed change.
- Live-data rules for every journey: each run registers a unique made-up patient, `retries: 0` (a retry would
  register a second patient), no traces or video, and failure screenshots are masked and kept for 7 days.

## Consequences

- A red Deploy run can mean "deployed, journey broken": the deployed version stays live and the `e2e` job fails.
- Test patients accumulate in the test account.
- Publishing a policy version needs the test account to accept it, or the sign-in consent check fails.
- A deploy of a version that predates `e2e/tests` fails its `e2e` job.
- Every later journey card follows these rules.
