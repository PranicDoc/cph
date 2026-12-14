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
- The test healer id is the default of `app.e2e.test-healer-id` in `application.yaml`, so a deploy needs no server
  setting. `E2E_TEST_HEALER_ID` overrides it, and an empty value switches both endpoints off. The repository is
  public, so the id is public; on its own it opens nothing, because a token needs that healer's password.

## Consequences

- Production has a hard delete that runs on every deploy. Its reach is limited to the test healer's test patients.
- Whoever holds the test healer's credentials can erase those patients, and nothing else.
- Audit log rows, sign-in sessions and consent records of test runs are kept, as for every erase.
