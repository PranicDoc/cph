# Flow: Case review

## Trigger

Case review is behind the Harness FME flag `case_review_enabled` (`features.case-review.default: false`),
evaluated per healer.

- An admin links a healer to an instructor (`PUT /api/v1/admin/reviewer-assignments/{healerId}`).
- A healer submits a case with a completed PDF (`POST /api/v1/reviews/cases/{caseId}/submit`), or pdfWorker's
  completion webhook auto-submits it for a healer who opted in.
- The instructor works the inbox (`/api/v1/reviews/inbox/...`): reads the pinned PDF, comments, approves or requests
  changes. Both sides receive live events on `GET /api/v1/events/stream` (SSE) and emails.
- Any later change to the case (session, scan, protocol, feedback, closure, declaration) dismisses an approved review.

## Steps

1. Assignment: `ReviewerAssignmentService.assign` stores which instructor reviews a healer; `reviewerFor` reads it
   (`app/review/src/main/java/com/pranicdoc/cph/review/service/ReviewerAssignmentService.java#assign`).
2. Submit: `ReviewSubmissionService.submit` (or `submitAs` from the webhook) loads the case, requires it to be the
   healer's, requires an assigned instructor and a `COMPLETED` PDF job with a file
   (`app/review/src/main/java/com/pranicdoc/cph/review/service/ReviewSubmissionService.java#submit`).
3. In its own transaction it refuses an already approved case; hashes the job's snapshot. With an open submission
   whose latest revision has the same hash nothing is added (a manual submit while changes are requested sets it
   back to PENDING_REVIEW); a different hash adds a revision; otherwise it opens a new submission as
   PENDING_REVIEW with revision 1. A lost race on the unique index returns the winner's submission.
4. Each new revision first copies the PDF in R2 to `review/<submissionId>/r<n>.pdf`, so the reviewed file never
   changes (`app/review/src/main/java/com/pranicdoc/cph/review/service/ReviewFileStore.java#pin`), then publishes a
   `REVISION_ADDED` event.
5. Auto-submit: on the PDF-completed webhook, `ReviewAutoSubmitService.onPdfCompleted` submits as the case's healer
   only if the healer opted in (`autoSubmitForReview`), has an instructor, and no approval stands
   (`app/review/src/main/java/com/pranicdoc/cph/review/service/ReviewAutoSubmitService.java#onPdfCompleted`).
6. Decision: an instructor who `canReview` approves or requests changes on the latest revision of a decidable
   submission; the status is saved and a `STATUS_CHANGED` event published
   (`app/review/src/main/java/com/pranicdoc/cph/review/service/ReviewInboxService.java#approve`,
   `app/review/src/main/java/com/pranicdoc/cph/review/service/ReviewInboxService.java#requestChanges`).
   Comments (with resolve) go through `ReviewCommentService` and publish `COMMENT_ADDED`.
7. Dismissal: `ReviewDismissalService.onCaseModified` sets the case's latest submission from APPROVED to DISMISSED
   with the reason, so the case must be submitted again
   (`app/review/src/main/java/com/pranicdoc/cph/review/service/ReviewDismissalService.java#onCaseModified`).
8. Events: `ReviewEventPublisher.publish` drops the event if review is off for the healer, queues the email
   (`ReviewNotifier`, sent after commit) and, after commit, sends the event on Redis channel `cph:review-events`
   so every instance delivers it to its open streams; without Redis it delivers on this instance only
   (`app/review/src/main/java/com/pranicdoc/cph/review/event/ReviewEventPublisher.java#publish`,
   `app/review/src/main/java/com/pranicdoc/cph/review/event/ReviewRedisRelay.java#onMessage`).
9. Streams: `EventStreamController.stream` opens an `SseEmitter` for the signed-in user; `EventStreamHeartbeat`
   pings every 25 s (`app/review/src/main/java/com/pranicdoc/cph/review/stream/EventStreamRegistry.java#deliver`).

## Components

- review: `HealerReviewController`, `ReviewerController`, `AdminReviewController`,
  `AdminReviewerAssignmentController`, `InternalPdfJobController`, `ReviewSubmissionService`, `ReviewInboxService`,
  `ReviewCommentService`, `ReviewAutoSubmitService`, `ReviewDismissalService`, `ReviewerAssignmentService`,
  `ReviewFileStore`, `ReviewAuthz`, `ReviewEventPublisher`, `ReviewRedisRelay`, `ReviewNotifier`, `EventStreamRegistry`.
- common: `FeatureFlags` (`caseReviewEnabled`, `caseReviewEnabledFor`), `CaseReviewGateAspect`.
- healing: `CaseService`, `SessionService`, `ScanService`, `ProtocolService`, `FeedbackService` call dismissal;
  `CaseService.getCompletedPdfJobs` adds review status to the PDF list.
- notification: `NotificationSender` (review emails).
- ui: `ui/src/pages/reviews/ReviewQueue.tsx`, `ui/src/pages/reviews/ReviewViewer.tsx`,
  `ui/src/pages/reviews/MySubmissions.tsx`, `ui/src/pages/reviews/SubmitForReviewButton.tsx`,
  `ui/src/hooks/useEventStream.ts`, `ui/src/pages/admin/ReviewerAssignmentsPage.tsx`.

## Data

- Writes `review_submission` (status PENDING_REVIEW / CHANGES_REQUESTED / APPROVED / DISMISSED, reviewer,
  submitted via MANUAL / AUTO), `review_revision` (revision number, pinned file key, snapshot hash, pdf job),
  `review_comment`, `reviewer_assignment`.
- Reads `pdf_job` (completed file and snapshot), `healing_case`, `healer` (opt-in, names, emails).
- Writes review copies to R2; Redis pub/sub for events.

## Failure paths

- No instructor linked: refused with a message telling the healer to ask for one; auto-submit skips silently.
- No completed PDF: "Generate the case PDF before submitting it for review."
- Already approved: "Case is already approved". Decision on a dismissed or approved submission, or on a revision
  that is not the latest: refused with a message.
- R2 copy fails: no revision is saved; the submit fails with a storage error.
- Redis down: the event is delivered on this instance only; email and the action are unaffected.
- Webhook: any failure in event publishing or auto-submit is logged and the webhook still answers 204.
- Review flag off: the review controllers (`@RequiresCaseReview`) answer 404
  (`app/common/src/main/java/com/pranicdoc/cph/common/feature/CaseReviewGateAspect.java#gate`); off for the
  case's healer: review events are not sent; flag off globally: no dismissal. The event stream itself stays open
  whatever the flag, because "PDF ready" and "PDF failed" go to every healer.

## Diagram

```mermaid
sequenceDiagram
    participant Healer as Healer UI
    participant Sub as ReviewSubmissionService
    participant R2 as R2
    participant Pub as ReviewEventPublisher
    participant Redis as Redis cph:review-events
    participant Inst as Instructor UI
    participant Inbox as ReviewInboxService
    Healer->>Sub: POST /reviews/cases/{caseId}/submit
    Sub->>R2: pin PDF as review/<id>/r<n>.pdf
    Sub->>Pub: REVISION_ADDED (after commit) + email
    Pub->>Redis: publish
    Redis-->>Inst: SSE event
    Inst->>Inbox: POST /reviews/inbox/{id}/approve
    Inbox->>Pub: STATUS_CHANGED APPROVED + email
    Pub->>Redis: publish
    Redis-->>Healer: SSE event
```
