# ADR 0002: A hidden endpoint erases the end-to-end tests' patients

Status: Accepted (2026-12-14)

Extends ADR 0001 (end-to-end tests run after each deploy).

## Context

Each end-to-end run registers a made-up patient on the live app, and the test healer cannot delete it. The test
patients pile up in production on every deploy.

## Decision

- The app exposes `DELETE /api/v1/internal/e2e/patients/{patientIdOrPatientCode}`, which erases the patient for
  good through `RecordPurger.purgePatient`. It is machine-only, hidden from the API documentation and never called
  by the UI. The end-to-end run calls it after a pass; the owner calls it by hand after investigating a failure.
- It erases only a patient of the one test healer in `app.e2e.test-healer-id` who is named `E2E Patient-...`.
- It is opened only by a token of type `E2E_CLEANUP`, valid 5 minutes, that the app issues at
  `POST /api/v1/internal/e2e/token` to that healer's own sign-in. No stored delete key.
- Every refusal is an empty 404.
- The test healer is named by `E2E_TEST_HEALER_ID` (`app.e2e.test-healer-id`). Without it both endpoints are off,
  so an environment that runs no end-to-end tests has no delete path. (Amended 2026-12-16: the id used to be the
  default in `application.yaml`, which left the endpoints on in every environment; each environment that runs the
  tests now sets it.)

## Consequences

- Production has a hard delete that runs on every deploy. Its reach is limited to the test healer's test patients.
- Whoever holds the test healer's credentials can erase those patients, and nothing else.
- Audit log rows, sign-in sessions and consent records of test runs are kept, as for every erase.
