# Flow: Consent and legal documents

Healer consent to the platform's legal documents (terms, privacy and similar). Patient consent to a healing is the
case declaration, covered in `docs/flows/patient-registration.md` and `docs/flows/healing-case.md`.

## Trigger

- An admin defines consent types and publishes a new policy version (`/api/v1/consents/types`,
  `POST /api/v1/consents/policy-versions`, `LEGAL_DOCUMENTS:*`).
- A signed-in healer's app checks for outstanding consents on every protected route
  (`GET /api/v1/consents/outstanding`) and sends them to the Legal Center until accepted.
- The healer opens and closes a document (`/api/v1/consents/reading-sessions`), accepts it
  (`POST /api/v1/consents`), withdraws a consent (`DELETE /api/v1/consents/{id}`) or reads the history.

## Steps

1. Consent types: `ConsentTypeService` creates, renames, activates and marks mandatory the registry of document keys;
   changing the mandatory or active flag of a system-defined type needs SUPADM
   (`app/consent/src/main/java/com/pranicdoc/cph/consent/service/ConsentTypeService.java#create`).
2. Publish: `ConsentService.publish` requires an active consent type, takes either pasted text or a file (exactly
   one), stores it as the next `policy_version` for that type with the publisher, and evicts the cached active
   versions (`app/consent/src/main/java/com/pranicdoc/cph/consent/service/ConsentService.java#publish`).
3. Outstanding: `ConsentService.outstandingConsents` lists, for each active mandatory type with a published
   version, the latest version when the healer has no unwithdrawn consent or consented to an older version
   (`app/consent/src/main/java/com/pranicdoc/cph/consent/service/ConsentService.java#outstandingConsents`).
   The UI's `ProtectedRoute` uses this list to hold the healer in the Legal Center
   (`ui/src/components/ProtectedRoute.tsx`); the server does not block other API calls on it.
4. Reading: `ReadingSessionService.open` and `close` record when the healer opened and closed a version and the
   duration, all timestamps taken on the server
   (`app/consent/src/main/java/com/pranicdoc/cph/consent/service/ReadingSessionService.java#open`).
5. Accept: `ConsentService.accept` requires the named policy version to exist and stores a CLICKWRAP consent for the
   signed-in healer with IP (trusted-proxy aware), user agent and language
   (`app/consent/src/main/java/com/pranicdoc/cph/consent/service/ConsentService.java#accept`).
6. Withdraw: sets `withdrawnAt` on the healer's own consent; another healer's id answers 404. Rows are never deleted
   (`app/consent/src/main/java/com/pranicdoc/cph/consent/service/ConsentService.java#withdraw`).

## Components

- consent: `ConsentController`, `ConsentTypeController`, `ReadingSessionController`, `ConsentService`,
  `ConsentTypeService`, `ReadingSessionService`.
- common: `SecurityContextUtil` (subject is always the signed-in healer), `RateLimitFilter` (client IP), cache.
- ui: `ui/src/pages/LegalCenter.tsx`, `ui/src/pages/admin/LegalDocumentsPage.tsx`,
  `ui/src/hooks/legal/useOutstandingConsents.ts`.

## Data

- Writes `consent_type`, `policy_version`, `consent` (accepted, withdrawn), `reading_session`.
- Cache `policy.active-version` (evicted on publish).

## Failure paths

- Unknown or inactive consent type on publish: 404. Both or neither of text and file: 400.
- Accepting a version that does not exist: 404.
- Withdrawing someone else's consent: 404 (no existence leak).
- Non-SUPADM changing the mandatory or active flag of a system-defined type: 403.

## Diagram

```mermaid
sequenceDiagram
    participant Admin as Admin UI
    participant UI as Healer UI
    participant Svc as ConsentService
    participant DB as Postgres
    Admin->>Svc: POST /consents/policy-versions
    Svc->>DB: insert policy_version (next version)
    UI->>Svc: GET /consents/outstanding
    Svc-->>UI: versions not yet accepted
    UI->>Svc: POST /consents/reading-sessions, PATCH close
    UI->>Svc: POST /consents (type, version)
    Svc->>DB: insert consent (CLICKWRAP, IP, UA)
```
