# Flow: Patient feedback and WhatsApp outbox

## Trigger

- A healer saves a new session (interim feedback request) or closes a case as `CLOSED` for the first time (final
  feedback request); the healer can also resend a request (`POST /api/v1/cases/{id}/resend-feedback`).
- The patient opens the WhatsApp link (`/feedback?token=...` in the UI) and submits ratings and a comment.
- The outbox sweeper runs every 30 minutes, or Cloud Scheduler calls `POST /api/v1/internal/notifications/sweep`.
- A healer enters feedback by hand for the patient (`POST /api/v1/cases/{id}/feedback`).

## Steps

Request out:

1. `NotificationServiceImpl.sendFeedbackNotification` formats the patient's number to E.164 (an invalid number
   skips the request with a log line), stores a `FeedbackLink` (random token, ACTIVE, expires after
   `app.feedback.token-expiry-hours`, default 48), builds the message with the link and saves a
   `NotificationOutbox` row in the caller's transaction
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/NotificationServiceImpl.java#sendFeedbackNotification`).
   A resend first marks the case's ACTIVE links USED, then requests feedback for the latest dated session
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#resendFeedback`).
2. It publishes `OutboxCreatedEvent`; after commit `OutboxDispatchListener` dispatches the row, on the
   `whatsappWorkerExecutor` (`dispatch: async`) or inline (`sync`, used on Cloud Run)
   (`app/notification/src/main/java/com/pranicdoc/cph/notification/service/OutboxDispatchListener.java#onOutboxCreated`).
3. `OutboxDispatcher.dispatch` claims the row with a conditional update (only one caller wins), sends it through
   `WhatsappChannel` and records PROCESSED, or FAILED with a retry count, or DLQ after `max-retries` (3)
   (`app/notification/src/main/java/com/pranicdoc/cph/notification/service/OutboxDispatcher.java#dispatch`).
4. `OutboxSweeper.sweep` moves rows stuck past `stuck-after` with no retries left to DLQ, then dispatches pending
   and failed rows older than `pending-grace` in batches of 100
   (`app/notification/src/main/java/com/pranicdoc/cph/notification/service/OutboxSweeper.java#sweep`), from
   `OutboxSweepScheduler` or the internal endpoint.

Feedback in:

5. `AuthService.initSessionForFeedback` accepts an ACTIVE, unexpired link token, sets a patient session cookie
   bound to the link's case and healer, and returns the latest session's date
   (`app/auth/src/main/java/com/pranicdoc/cph/auth/service/impl/AuthService.java#initSessionForFeedback`).
6. The patient posts to `/api/v1/sessions/{caseId}/feedback/symptoms` and `/qualitative` (no RBAC gate; patient
   token only) (`app/healing/src/main/java/com/pranicdoc/cph/healing/controller/FeedbackController.java#saveSymptomFeedback`).
7. `FeedbackService` checks the session may give feedback for that case, attaches the ratings or comment to the
   case's latest session dated with it (source WHATSAPP), marks the link USED (symptom ratings, or a FINAL
   comment) and dismisses an approved review of the case
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/FeedbackService.java#saveSymptomFeedback`,
   `app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/FeedbackService.java#saveQualitativeFeedback`).
8. Manual entry by the healer saves the same records for a chosen session; the patient's link stays usable
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/FeedbackService.java#saveManualFeedback`).

Inbound WhatsApp events (`/api/v1/webhooks/whatsapp`) are signature-checked and logged; they do not change outbox
rows (`app/notification/src/main/java/com/pranicdoc/cph/notification/controller/WhatsappWebhookController.java#handleEvent`).

## Components

- healing: `NotificationServiceImpl`, `FeedbackController`, `FeedbackService`, `CaseController` (resend, manual).
- auth: `AuthService.initSessionForFeedback`.
- notification: `OutboxDispatchListener`, `OutboxDispatcher`, `OutboxSweeper`, `OutboxSweepScheduler`,
  `InternalNotificationController`, `WhatsappChannel`, `WhatsappSender`, `WhatsappWebhookController`.
- ui: `ui/src/pages/Feedback.tsx`, `ui/src/pages/ManualFeedback.tsx`.

## Data

- Writes `feedback_link` (ACTIVE → USED) and `notification_outbox` (PENDING → PROCESSING → PROCESSED / FAILED /
  DLQ, `retry_count`).
- Writes `symptom_feedback` and `qualitative_feedback` on the latest `healing_session`.
- Reads `patient` (contact number). Phone numbers and message text are never logged.

## Failure paths

- Invalid patient number: no outbox row, a warning is logged; the healer sees nothing.
- WhatsApp API error: the row goes FAILED and is retried by the sweeper; after 3 attempts DLQ (no alert).
- Eager dispatch could not start or crashed: the row stays PENDING and the next sweep sends it.
- Expired or used link: "Feedback link is expired or already used".
- A second FINAL comment or an over-long comment: 400.

## Diagram

```mermaid
sequenceDiagram
    participant Healer as Healer UI
    participant Case as SessionService / CaseService
    participant Outbox as notification_outbox
    participant Disp as OutboxDispatcher
    participant WA as WhatsApp Cloud API
    participant Patient as Patient UI
    participant Fb as FeedbackService
    Healer->>Case: save session / close case
    Case->>Outbox: insert row + feedback_link (same transaction)
    Case-->>Disp: OutboxCreatedEvent (after commit)
    Disp->>Outbox: claim row
    Disp->>WA: send message with link
    Disp->>Outbox: PROCESSED or FAILED/DLQ
    Patient->>Fb: init-feedback-session, then POST feedback
    Fb->>Fb: save on latest session, mark link USED
```
