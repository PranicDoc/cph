# Flow: Healing case and sessions

## Trigger

A healer works on a patient's case in the UI: unlocks a new case, fills in its details (chief complaints,
symptoms, medications, healing details, lab findings), records healing sessions with chakra scans and protocols,
and finally closes the case or marks the healing as continued.

## Steps

Case status moves `LOCKED` (created) → `DRAFT` (unlocked, one credit) → `ACTIVE` (first session) →
`CLOSED` or `CONTINUED` (closure); a new session on a `CONTINUED` case makes it `ACTIVE` again
(`app/common/src/main/java/com/pranicdoc/cph/common/enums/CaseStatus.java`).

1. Unlock (`POST /api/v1/cases/{id}/unlock`, `CASE:UPDATE`). `CaseService.unlock` runs with no transaction:
   if the case is `LOCKED` it refuses at once when the healer is flagged out of credits, otherwise charges one
   credit through `CreditGateService.checkAndDeduct`, then `markUnlocked` row-locks the case and sets it to
   `DRAFT` with `creditChargedAt` (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#unlock`,
   `app/domain/src/main/java/com/pranicdoc/cph/healing/model/HealingCase.java#unlock`). Unlocking an unlocked case
   charges nothing. Until then every healer endpoint that loads the case answers "case locked"
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#findOrThrow`).
2. Case details (`PATCH /api/v1/cases`, multipart `data` + `labFindings`). `CaseService.updateCaseDetails`
   requires a named protocol (healer) and at least one symptom (patient), row-locks the case, checks the healer
   owns it (or, for a patient, that the token's patient and case match and the case is still LOCKED or DRAFT),
   stores lab-finding files in R2 under `lab-findings/<caseId>/` and writes the details
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#updateCaseDetails`).
   Symptoms, medications and the declaration also have their own endpoints (`addSymptom`, `addMedication`,
   `signDeclaration`).
3. Session (`POST /api/v1/sessions/case`, optional `Idempotency-Key`). `SessionService.create` row-locks the case,
   replays the original session for a repeated key, requires patient consent for the first session, requires a
   unique session number, validates master-data references and pre/post scans and protocols, saves the session as
   `COMPLETED` and moves the case from `DRAFT`/`CONTINUED` to `ACTIVE`
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/SessionService.java#create`).
4. After the session is saved it refreshes an existing closure's healing count and date
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#refreshClosureFromSessions`),
   dismisses an approved review of the case, and queues a WhatsApp feedback request to the patient (see
   `docs/flows/patient-feedback.md`).
5. Session edit and delete (`PUT`/`DELETE /api/v1/sessions/{id}`) refresh the closure and dismiss an approved
   review the same way, without a notification. Separate endpoints save a session's scans
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/ScanService.java#saveScan`) and protocol
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/ProtocolService.java#saveProtocol`).
6. Close (`POST /api/v1/cases/{id}/close`). `CaseService.closeCase` row-locks the case, requires at least one
   session and a date on every session, sets the closure date to the last session date and the healing count to
   the highest session number, records the healer's current name as signature, and sets the case to `CLOSED`
   or `CONTINUED`. Only the first close to `CLOSED` sends the patient the final feedback request
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#closeCase`).
7. Delete (`DELETE /api/v1/cases/{id}`) soft-deletes the case after an ownership check
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#softDelete`).

Every write that changes what a PDF would show calls `ReviewDismissalService.onCaseModified`
(`app/review/src/main/java/com/pranicdoc/cph/review/service/ReviewDismissalService.java#onCaseModified`), so an
approved review no longer stands for the changed case.

## Components

- healing: `CaseController`, `SessionController`, `ScanController`, `ProtocolController`, `CaseService`,
  `SessionService`, `ScanService`, `ProtocolService`, `ProtocolSelectionResolver`, `HealerProtocolUnderstandingService`.
- payments: `CreditGateService` (unlock charge).
- review: `ReviewDismissalService`.
- healing → notification: `NotificationServiceImpl` (feedback request outbox row).
- ui: `ui/src/pages/Session.tsx`, `ui/src/pages/CaseSummary.tsx`, `ui/src/ui-new/pages/CloseCase.tsx`,
  `ui/src/pages/Patients.tsx`.

## Data

- Reads and writes `healing_case` (status, `credit_charged_at`), `healing_details` with its `treatment_step`
  rows, `case_symptom`, `case_medication`, `case_chief_complaint`, `declaration`, `case_closure`.
- Writes `healing_session`, `chakra_scan`, `chakra_reading`, `protocol_entry`.
- Reads master-data catalogs (`chakra_catalog`, `prana_color_catalog`, `protocol_catalog`) to validate references.
- Uploads lab findings to R2. Every change is audited (`@Auditable`) and versioned by Envers.

## Failure paths

- Case still `LOCKED`: every healer read or write of it is refused with a case-locked error until unlocked.
- Out of credits on unlock: `InsufficientCreditsException` (402). creditService down: the circuit breaker
  fails open and the case unlocks (logged `CREDIT_GATE_FAIL_OPEN`).
- First session without patient consent: `ConsentRequiredException`.
- Duplicate session number, missing scans or protocol, unknown master-data id: 400.
- Two submits of the same session: serialized by the case row lock; with the same `Idempotency-Key` the second
  returns the first session; the key reused for another case is a 400.
- Close with no sessions, a session without date, or without session number: 400.

## Diagram

```mermaid
sequenceDiagram
    participant UI as Healer UI
    participant Case as CaseService / SessionService
    participant Credit as CreditGateService -> creditService
    participant DB as Postgres
    participant Review as ReviewDismissalService
    UI->>Case: POST /cases/{id}/unlock
    Case->>Credit: checkAndDeduct (no transaction)
    Case->>DB: lock row, LOCKED -> DRAFT
    UI->>Case: POST /sessions/case
    Case->>DB: lock case, save session, DRAFT -> ACTIVE
    Case->>Review: dismiss approved review
    Case->>DB: outbox row for WhatsApp feedback
    UI->>Case: POST /cases/{id}/close
    Case->>DB: lock, upsert case_closure, status CLOSED/CONTINUED
    Case->>DB: outbox row for final feedback (first close only)
```
