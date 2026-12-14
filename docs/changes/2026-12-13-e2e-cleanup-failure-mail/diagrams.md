# Diagrams

## patient-registration (trash and purge): before

```mermaid
sequenceDiagram
    participant Healer
    participant Scheduler as Nightly purge
    participant PatientController
    participant PatientTrashService
    participant RecordPurger
    participant DB
    Healer->>PatientController: DELETE /api/v1/patients/{id} (PATIENT:DELETE)
    PatientController->>PatientTrashService: moveToTrash(id)
    PatientTrashService->>DB: mark patient and cases deleted
    Scheduler->>PatientTrashService: purgeExpired()
    PatientTrashService->>RecordPurger: purgePatient(id) for each patient past retention
    RecordPurger->>DB: erase rows and _aud copies
```

## patient-registration (trash and purge): after

```mermaid
sequenceDiagram
    participant Healer
    participant Scheduler as Nightly purge
    participant Caller as Cleanup reporter or owner by hand
    participant E2eChain as E2E filter chain (hidden)
    participant E2eTestDataService
    participant PatientTrashService
    participant RecordPurger
    participant DB
    Healer->>PatientTrashService: move to trash (unchanged)
    Scheduler->>PatientTrashService: purgeExpired() (unchanged)
    PatientTrashService->>RecordPurger: purgePatient(id)
    Caller->>E2eChain: DELETE /api/v1/internal/e2e/patients/{patientIdOrPatientCode}, Bearer E2E_CLEANUP token
    alt test healer id unset, no token, bad, expired or other-type token, other subject
        E2eChain-->>Caller: empty 404
    else valid token of the configured test healer
        E2eChain->>E2eTestDataService: delete(idOrCode)
        E2eTestDataService->>DB: read id, healer_id, first_name, last_name by id (UUID) or patient_code (native)
        alt test healer's patient named "E2E Patient-..."
            E2eTestDataService->>RecordPurger: purgePatient(id)
            RecordPurger->>DB: erase rows and _aud copies
            E2eTestDataService-->>Caller: 204
        else missing, other healer or other name
            E2eTestDataService-->>Caller: empty 404, nothing deleted
        end
    end
```

## auth-and-onboarding (tokens): before

```mermaid
sequenceDiagram
    participant Client
    participant AuthService
    participant JwtService
    participant JwtAuthFilter
    Client->>AuthService: POST /api/v1/auth/login (email, password)
    AuthService->>JwtService: access and refresh tokens (app.jwt.secret)
    AuthService-->>Client: accessToken and refreshToken cookies
    Client->>JwtAuthFilter: later requests with cookies
    JwtAuthFilter-->>Client: ACCESS, SELF_REG, PATIENT_CASE accepted; other types ignored
```

## auth-and-onboarding (tokens): after

```mermaid
sequenceDiagram
    participant Client as Reporter or owner (as test healer)
    participant AuthService
    participant E2eChain as E2E filter chain (hidden)
    participant JwtService
    participant JwtAuthFilter
    Client->>AuthService: POST /api/v1/auth/login (unchanged)
    AuthService-->>Client: accessToken cookie
    Client->>E2eChain: POST /api/v1/internal/e2e/token with accessToken cookie
    alt active test healer (id = app.e2e.test-healer-id), sign-in newer than last password change
        E2eChain->>JwtService: E2E_CLEANUP token, subject test healer, 5 minutes
        E2eChain-->>Client: { token, expiresInSeconds }
    else anyone else, no sign-in, id unset
        E2eChain-->>Client: empty 404
    end
    Note over JwtAuthFilter: unchanged: reads cookies only, ignores E2E_CLEANUP
```

## Deploy end-to-end job: before

```mermaid
sequenceDiagram
    participant Deploy
    participant Job as e2e job
    participant PW as Playwright
    participant App as Target app
    participant GH as GitHub run
    Deploy->>Job: after a successful deploy (E2E_USERNAME, E2E_PASSWORD)
    Job->>Job: check target and credentials, checkout, npm ci
    Job->>PW: npx playwright test
    PW->>App: sign in, register E2E Patient-run-attempt, see it in list
    PW-->>Job: pass or fail (patient stays either way)
    Job->>GH: summary; on failure upload masked screenshot
    Note over GH: owner sees a failure only by opening Actions
```

## Deploy end-to-end job: after

```mermaid
sequenceDiagram
    participant Deploy
    participant Job as e2e job
    participant PW as Playwright (test + cleanup reporter)
    participant App as Target app
    participant GH as GitHub run
    participant Mail as Mail server
    Deploy->>Job: after a successful deploy (+ mail secrets)
    Job->>Job: sparse checkout of mail script from workflow commit
    Job->>Job: check target and all secrets (names only on error)
    Job->>PW: npx playwright test (step limit 10 min)
    PW->>App: sign in, register, see in list (records patient id)
    alt every test passed
        PW->>App: sign in, POST token, DELETE patient by id (Bearer token)
        alt 204
            PW-->>Job: passed, "Deleted this run's test data"
        else error or unreachable
            PW-->>Job: failed, "Deleting this run's test data failed"
        end
    else a test failed or timed out
        PW-->>Job: failed, "Test data kept for investigation" (no sign-in, no token)
    end
    Job->>GH: summary; on failure upload masked screenshot
    opt job failed
        Job->>Mail: one email to E2E_MAIL_TO (failed step, assertion, kept patient, run link, screenshot)
    end
```
