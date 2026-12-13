# Diagrams

No application flow changes (see `impact.md`). The pair below covers what does change: the checks a pull
request to `main` gets, and how an environment is qualified before promotion. The third diagram shows the new
journey against the live target.

## Pull request checks and release: before

```mermaid
sequenceDiagram
    participant Dev as Pull request (to main)
    participant CI as CI workflow (ci.yml)
    participant Owner
    participant Deploy as Deploy workflow (deploy.yml)
    participant Live as app.healingark.in (prod)
    Dev->>CI: opened / new commit
    CI->>CI: backend job: gradlew test (H2, Flyway off)
    CI->>CI: ui job: npm ci, lint, vitest run (jsdom), build
    CI-->>Dev: CI / backend, CI / ui checks
    Note over Dev,CI: No browser, no deployed environment
    Owner->>Deploy: run by hand (tag, target vm = prod)
    Deploy->>Live: new images
    Note over Owner,Live: Nothing tests the environment after the deploy
```

## Pull request checks and release: after

```mermaid
sequenceDiagram
    participant Dev as Pull request (to main)
    participant Owner
    participant CI as CI workflow (ci.yml, unchanged)
    participant E2E as E2E workflow (e2e.yml, new)
    participant PW as Playwright (Node 20, Chromium)
    participant Target as E2E_BASE_URL (app.healingark.in now, app-uat.healingark.in later)
    Dev->>CI: opened / new commit
    CI-->>Dev: CI / backend, CI / ui checks (as before)
    alt pull request to main
        Dev->>E2E: opened / new commit
    else run by hand (for example after a deploy to UAT)
        Owner->>E2E: workflow_dispatch
    end
    E2E->>E2E: check E2E_BASE_URL is one of the two allowed HTTPS addresses
    E2E->>E2E: check secrets E2E_USERNAME and E2E_PASSWORD are set
    Note right of E2E: either check fails: job fails, nothing sent
    E2E->>E2E: print target, node --version (20), list e2e test files changed vs base
    E2E->>PW: playwright test (credentials as env of this step only)
    PW->>Target: journey over HTTPS (see below)
    PW-->>E2E: JSON report, exit code
    E2E->>E2E: summary.mjs: feature / regression tables, failed step
    alt any failure
        E2E->>E2E: upload masked screenshots (7 days)
        E2E-->>Dev: E2E check failed
    else all passed
        E2E-->>Dev: E2E check passed
    end
    Note over Owner,Target: Plan: deploy to UAT, run E2E there, promote to prod only when it passes
```

## First journey against the live target: after (new)

```mermaid
sequenceDiagram
    participant B as Chromium (GitHub runner)
    participant Site as Target site (proxy, UI, /cph API)
    participant DB as Target Postgres
    participant R as Target Redis
    participant Credit as creditService (target)
    Note over B,Credit: step "sign in"
    B->>Site: GET /login
    Site-->>B: SPA
    B->>Site: POST /cph/api/v1/auth/login (secret username + password)
    Site->>R: rate-limit buckets (10 a minute per email)
    Site->>DB: healer by email, BCrypt check
    Site-->>B: 200 + Secure session cookies
    B->>Site: GET /cph/api/v1/consents/outstanding
    Site->>DB: published policy versions vs the account's consents
    Site-->>B: [] (account has accepted all), else redirect to /legal-center and the step fails
    Note over B,Credit: step "open registration"
    B->>Site: GET /patients, click "New Patient", URL /registration
    Note over B,Credit: step "submit registration"
    B->>Site: POST /cph/api/v1/patients/register (made-up patient, run-unique name)
    Site->>DB: insert patient, healing_case LOCKED, declaration (no credit, no message)
    Site-->>B: 201
    Note over B,Credit: step "see patient in list"
    B->>Site: GET /cph/api/v1/patients
    Site-->>B: list, newest case first
    B->>Site: POST /cph/api/credits/account
    Site->>Credit: balance for the test account
    B->>B: URL /patients, row "first last" visible
    Note over B,DB: The patient stays in the test account (Practitioner cannot delete)
```
