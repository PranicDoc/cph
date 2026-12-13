# Diagrams

No application flow changes (see `impact.md`). The pair below covers what does change: what happens after a
deploy. Pull requests are not shown in the "after" diagram because nothing changes for them: they still run only
`CI / backend` and `CI / ui`. The third diagram shows the new journey against the live target.

## Deploy: before

```mermaid
sequenceDiagram
    participant Owner
    participant Deploy as Deploy workflow (deploy.yml)
    participant Infra as Shared deploy workflows (PranicDoc/infra)
    participant Live as app.healingark.in (prod)
    Owner->>Deploy: run by hand (tag, vm + prod, components)
    Deploy->>Deploy: check, resolve (sha, version), build images
    Deploy->>Infra: deploy_vm
    Infra->>Owner: approval issue
    Owner-->>Infra: "approve"
    Infra->>Live: new images, wait for health checks
    Infra-->>Deploy: success
    Note over Owner,Live: Deploy run ends here. Nothing tests the environment after the deploy
```

## Deploy: after

```mermaid
sequenceDiagram
    participant Owner
    participant Deploy as Deploy workflow (deploy.yml)
    participant Infra as Shared deploy workflows (PranicDoc/infra)
    participant E2E as E2E workflow (e2e.yml, new, workflow_call)
    participant PW as Playwright (Node 20, Chromium)
    participant Target as E2E_BASE_URL (app.healingark.in now, app-uat.healingark.in later)
    alt after a deploy
        Owner->>Deploy: run by hand (tag, target, environment, components)
        Deploy->>Deploy: check, resolve (sha, version), build images
        Deploy->>Infra: deploy_vm or deploy_cloudrun (unchanged, approval and health checks)
        Infra-->>Deploy: success
        alt deploy failed or cancelled, or environment is not the target's
            Deploy->>Deploy: e2e job skipped
        else deployed to the target's environment
            Deploy->>E2E: e2e job: ref = deployed sha, version, environment, 2 secrets by name
        end
    else run by hand
        Owner->>E2E: workflow_dispatch (commit chosen in the Actions tab)
    end
    E2E->>E2E: check E2E_BASE_URL is one of the two allowed HTTPS addresses
    E2E->>E2E: check secrets E2E_USERNAME and E2E_PASSWORD are set
    Note right of E2E: either check fails: job fails, nothing sent
    E2E->>E2E: checkout the deployed commit, check e2e/tests exists
    E2E->>E2E: print target, version, node --version (20)
    E2E->>E2E: feature files = e2e/tests changed since the release tag before the commit (none when by hand)
    E2E->>PW: playwright test (credentials as env of this step only)
    PW->>Target: journey over HTTPS (see below)
    PW-->>E2E: JSON report, exit code
    E2E->>E2E: summary.mjs: feature / regression tables, failed step
    alt any failure
        E2E->>E2E: upload masked screenshots (7 days)
        E2E-->>Deploy: e2e failed, Deploy run red (new version stays live)
    else all passed
        E2E-->>Deploy: e2e passed, Deploy run green
    end
    Note over Owner,Target: Plan: deploy to UAT, the tests run there, promote to prod only when they pass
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
