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
    participant Reporter as Playwright cleanup reporter
    participant E2eChain as E2E cleanup filter chain
    participant E2eTestDataService
    participant PatientTrashService
    participant RecordPurger
    participant DB
    Healer->>PatientTrashService: move to trash (unchanged)
    Scheduler->>PatientTrashService: purgeExpired() (unchanged)
    PatientTrashService->>RecordPurger: purgePatient(id)
    Reporter->>E2eChain: DELETE /api/v1/internal/e2e/patients/{id}, X-E2E-Cleanup-Key
    alt key not configured / missing or wrong
        E2eChain-->>Reporter: 404 / 401
    else key matches
        E2eChain->>E2eTestDataService: deleteTestPatient(id)
        E2eTestDataService->>DB: read healer_id, first_name, last_name (native)
        alt test healer and name "E2E Patient-..."
            E2eTestDataService->>RecordPurger: purgePatient(id)
            RecordPurger->>DB: erase rows and _aud copies
            E2eTestDataService-->>Reporter: 204
        else missing, other healer or other name
            E2eTestDataService-->>Reporter: 404, nothing deleted
        end
    end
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
    Deploy->>Job: after a successful deploy (+ cleanup key, mail secrets)
    Job->>Job: sparse checkout of mail script from workflow commit
    Job->>Job: check target and all secrets (names only on error)
    Job->>PW: npx playwright test (step limit 10 min)
    PW->>App: sign in, register, see in list (records patient id)
    alt every test passed
        PW->>App: DELETE /api/v1/internal/e2e/patients/{id}
        alt 204
            PW-->>Job: passed, "Deleted this run's test data"
        else error or unreachable
            PW-->>Job: failed, "Deleting this run's test data failed"
        end
    else a test failed or timed out
        PW-->>Job: failed, "Test data kept for investigation"
    end
    Job->>GH: summary; on failure upload masked screenshot
    opt job failed
        Job->>Mail: one email to E2E_MAIL_TO (failed step, assertion, kept patient, run link, screenshot)
    end
```
