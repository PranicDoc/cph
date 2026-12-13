# Diagrams

No application flow changes (see `impact.md`). The pair below covers what does change: the checks a pull
request to `main` gets. The third diagram shows the new journey inside the throwaway stack.

## Pull request checks: before

```mermaid
sequenceDiagram
    participant Dev as Pull request (to main)
    participant CI as CI workflow (ci.yml)
    participant Gradle as backend job (infra ci-gradle)
    participant Node as ui job (infra ci-node)
    Dev->>CI: opened / new commit
    CI->>Gradle: gradlew test (H2, Flyway off, GPR_KEY)
    Gradle-->>CI: JUnit result
    CI->>Node: npm ci, lint, vitest run (jsdom), build
    Node-->>CI: result
    CI-->>Dev: CI / backend, CI / ui checks
    Note over Dev,CI: No browser, no PostgreSQL, no Redis, no API image
```

## Pull request checks: after

```mermaid
sequenceDiagram
    participant Dev as Pull request (to main)
    participant CI as CI workflow (ci.yml, unchanged)
    participant E2E as E2E workflow (e2e.yml, new)
    participant Stack as Throwaway stack (docker compose)
    participant PW as Playwright (Node 20, Chromium)
    Dev->>CI: opened / new commit
    CI-->>Dev: CI / backend, CI / ui checks (as before)
    Dev->>E2E: opened / new commit (base main only)
    E2E->>E2E: node --version (20), list e2e test files changed vs base
    E2E->>Stack: build api (app/Dockerfile, GPR_KEY) and ui (ui/Dockerfile) images
    E2E->>Stack: up --wait (postgres, redis, api, ui, gateway)
    Stack-->>E2E: healthy, or the job fails
    E2E->>Stack: Flyway log + schema version == latest V file?
    Stack-->>E2E: match, or the job fails
    E2E->>PW: playwright test
    PW->>Stack: global setup: insert made-up healer + Practitioner role
    PW->>Stack: journey (see below)
    PW-->>E2E: JSON report, exit code
    E2E->>E2E: summary.mjs: feature / regression tables, failed step
    alt any failure
        E2E->>E2E: upload screenshots, traces, container logs
        E2E-->>Dev: E2E check failed
    else all passed
        E2E-->>Dev: E2E check passed
    end
```

## First journey in the throwaway stack: after (new)

```mermaid
sequenceDiagram
    participant B as Chromium
    participant G as gateway (nginx)
    participant UI as ui (nginx, static SPA)
    participant API as api (cph, no profile)
    participant DB as postgres
    participant R as redis
    Note over B,R: step "sign in"
    B->>G: GET /login
    G->>UI: /login
    UI-->>B: SPA
    B->>G: POST /cph/api/v1/auth/login
    G->>API: /cph/api/v1/auth/login
    API->>R: rate-limit bucket
    API->>DB: healer by email, BCrypt check
    API-->>B: 200 + accessToken / refreshToken cookies
    B->>G: GET /cph/api/v1/consents/outstanding
    G->>API: forward
    API->>DB: consent types, no published policy version
    API-->>B: [] (gate open)
    Note over B,R: step "open registration"
    B->>B: click New patient, URL /registration
    Note over B,R: step "submit registration"
    B->>G: POST /cph/api/v1/patients/register
    G->>API: forward (@rbacAuthz PATIENT:CREATE)
    API->>DB: insert patient, healing_case LOCKED, declaration
    API-->>B: 201
    Note over B,R: step "see patient in list"
    B->>G: GET /cph/api/v1/patients
    G->>API: forward (PATIENT:READ)
    API-->>B: list with the patient
    B->>G: POST /cph/api/credits/account
    G->>API: forward
    API--xB: error (no creditService in the stack), list still shown
    B->>B: URL /patients, row "first last" visible
```
