# Flow: Case PDF generation

## Trigger

- A healer asks for the case PDF: `POST /api/v1/cases/generate-pdf?healingCaseId=...` (`PDF:CREATE`), from the
  patients list or the session screen.
- pdfWorker reports a finished job: `POST /api/v1/internal/pdf-jobs/{jobId}/completed` (header `X-Internal-Key`).
- A healer lists finished PDFs (`GET /api/v1/cases/pdfs`, `PDF:READ`) or downloads one
  (`GET /api/v1/cases/download?fileUrl=...`, `PDF:EXPORT`).

## Transport

`app.pdf-jobs.transport` (env `PDF_JOB_TRANSPORT`, the same value in cph and pdfWorker) picks how a job reaches
pdfWorker:

- `db` (default, today's behaviour): cph saves the job as `DRAFT`; pdfWorker polls `pdf_job` and writes the result
  on the row itself.
- `kafka` (switched off for now): as `db`, and cph also publishes the job id to topic `pdf-jobs`; pdfWorker consumes
  it.
- `rest`: cph saves the job and posts it to pdfWorker; pdfWorker never reads or writes `pdf_job` and reports the
  result to cph on the completion webhook. cph is the only side that touches the table.

## Steps

Request (cph):

1. `CaseController.generatePdf` calls `CaseService.postMessageToGeneratePdf` and answers 202 with a job ack
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/controller/CaseController.java#generatePdf`).
2. `postMessageToGeneratePdf` runs with no transaction: a short read-only existence check, the case must be
   unlocked and owned. Under `rest` it then refuses, before any charge, a healer over
   `app.pdf-jobs.rest.per-healer-per-minute` (429, `PdfJobRateLimiter`, Redis bucket) and any request while
   pdfWorker's circuit breaker is open (503, `PdfJobDispatcher.requireAvailable`). Then, only for a case never charged at unlock (`creditChargedAt` null, cases from before
   unlocking existed), one credit is deducted through creditService
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#postMessageToGeneratePdf`).
3. `buildAndEnqueuePdfJob` (own transaction) row-locks the case, loads it with its sessions, refreshes the
   protocol catalog data printed on the PDF, maps the case and patient into the shared `common-dtos` snapshot
   (`CaseSnapshot`, `Patient`) and adds `healerSign` and the closure's healer signature with the healer's current
   name (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#buildAndEnqueuePdfJob`).
4. If the case's latest job is `STARTED` or `PROCESSING` it refuses. If it is `COMPLETED` the same row is reused:
   new snapshot, status back to `DRAFT`, new correlation id. Otherwise a new `pdf_job` row is created as `DRAFT`
   with job id `H<first 8 hex of healer id>-<uuid>`
   (`app/domain/src/main/java/com/pranicdoc/cph/healing/model/PdfJobEntity.java#create`).
5. After commit the job id is published, keyed by case id, to Kafka topic `pdf-jobs`
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/KafkaMessageServiceImpl.java#publish`) under
   `kafka`; under `db` and `rest` the publish is a no-op
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/NoOpMessageServiceImpl.java#publish`).
6. Under `rest`, once the job is committed, `PdfJobDispatcher.dispatch` marks it `PROCESSING`, raises
   `dispatch_attempt` and posts `{jobId, attempt, caseId, correlationId, healingCaseData}` to
   `{PDF_WORKER_URL}/internal/v1/pdf-jobs` with `X-Internal-Key`
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/pdfjob/PdfJobDispatcher.java#dispatch`,
   `PdfWorkerClient#send`). pdfWorker answers 202 once the job is queued; the request then answers 202 to the UI.

Rendering (pdfWorker, outside this repository):

7. Under `db` and `kafka`, pdfWorker picks up `DRAFT` rows from `pdf_job`, renders the snapshot, uploads the PDF to
   R2 and writes `status = COMPLETED` and `file_url` (or `FAILED`) on the row. Under `rest` it renders the job it
   was sent, uploads `pdf/{jobId}.pdf`, and reports the result in the webhook body; it writes nothing to the
   database.

Completion (cph):

8. pdfWorker calls the internal webhook; `InternalApiKeyFilter` checks `X-Internal-Key`
   (`app/common/src/main/java/com/pranicdoc/cph/common/security/InternalApiKeyFilter.java#doFilterInternal`).
9. `InternalPdfJobController.completed`: with a body (`rest`), `PdfJobResultService.apply` locks the row and saves
   the result only when the job is `PROCESSING` on the same `attempt`; a late or repeated result is ignored. It
   then resolves the job's case and healer, pushes a "PDF ready" (or "PDF failed") live event to the healer,
   case review on or off, and, when case review is on for that healer, runs review auto-submit (see
   `docs/flows/case-review.md`). Business skips answer 204; a malformed body 400; a result that could not be
   saved 503, which pdfWorker retries
   (`app/review/src/main/java/com/pranicdoc/cph/review/controller/InternalPdfJobController.java#completed`).
10. Under `rest`, `PdfJobSweepScheduler` runs on `app.pdf-jobs.sweep.cron` (default every 2 minutes) and resends
    jobs left `DRAFT` or `PROCESSING` longer than `stale-after` (default 3 minutes) with a new attempt; a job sent
    `max-attempts` times (default 3) with no result is marked `FAILED` and the healer gets "PDF failed"
    (`app/healing/src/main/java/com/pranicdoc/cph/healing/pdfjob/PdfJobDispatcher.java#sweep`).

List and download:

11. `CaseService.getCompletedPdfJobs` returns the healer's `COMPLETED` jobs newest first (keyset paging), each with
   its case's review status when case review is on
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#getCompletedPdfJobs`).
12. Download checks the caller owns the case the file belongs to, then returns a 10-minute presigned R2 URL
    (`getPreSignedDownloadUrl`) or, with `stream=true`, the bytes as an attachment
    (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#downloadFile`).

## Components

- healing: `CaseController`, `CaseService`, `CphCaseMapper` (snapshot mapping), `ProtocolSelectionResolver`,
  `MessageService` (`KafkaMessageServiceImpl` / `NoOpMessageServiceImpl`), `KafkaProducerConfig`; under `rest`
  `pdfjob/PdfJobDispatcher`, `PdfWorkerClient`, `PdfJobRateLimiter`, `PdfJobSweepScheduler`.
- payments: `CreditGateService` (legacy charge on first PDF).
- review: `InternalPdfJobController`, `PdfJobResultService`, `PdfJobCaseResolver`, `ReviewEventPublisher`,
  `ReviewAutoSubmitService`.
- common: `InternalApiKeyFilter`, `InternalApiSecurityConfig`, `TransactionService.runAfterCommit`.
- External: pdfWorker, `common-dtos` (snapshot contract), R2 through `storage-sdk`.
- ui: `ui/src/context/EventStreamProvider.tsx` ("PDF ready" / "PDF failed" toasts), `ui/src/pages/PdfList.tsx`, `ui/src/pages/Patients.tsx`, `ui/src/pages/Session.tsx`.

## Data

- Reads `healing_case` with sessions, scans, protocols, closure and declaration; `patient`; `healer` (current name).
- Writes `pdf_job` (`job_id`, `healing_case_id`, `healing_case_data` jsonb snapshot, `status`, `correlation_id`).
  Under `rest` also `dispatch_attempt` (every send, never goes down), `retry_count` (sends in this generation),
  `dispatched_at`, `file_url` and `last_error` (V71).
- The snapshot JSON shape is the contract with pdfWorker, defined by `com.pranicdoc:common-dtos` (version pinned in
  `app/build.gradle`).
- Reads PDF objects from R2 for download.

## Failure paths

- Case not found, not owned, or still LOCKED: 404 / 403 / case-locked, before any charge.
- No credits (legacy uncharged case): 402 and no job row. creditService down: circuit breaker fails open, the job
  is created and `CREDIT_GATE_FAIL_OPEN` is logged.
- A job for the case already `STARTED`/`PROCESSING`: "PDF generation is already in process for this case."
- Snapshot serialization error: 500, transaction rolled back, nothing published.
- Kafka send failure: logged only; the row stays `DRAFT` **[inferred: picked up by pdfWorker's database poll]**.
- `rest`, healer over the per-minute limit: 429 before any charge. Redis down: the limit is skipped (fails open).
- `rest`, pdfWorker's circuit breaker open (half or more of the last 10 sends failed): 503 at once, before any
  charge or row; it half-opens after 30 s.
- `rest`, pdfWorker busy (429), erroring (5xx) or unreachable: retried 3 times with 500 ms, 1 s backoff. When the
  tries run out, or pdfWorker refuses the job (other 4xx), or `PDF_WORKER_URL` / `INTERNAL_API_KEY` is blank, the
  job is marked `FAILED` with the reason and the request answers 503; the healer can generate again.
- `rest`, pdfWorker took the job but no result came: the sweep resends it, then fails it after `max-attempts`.
- `rest`, pdfWorker failed the job: the row is `FAILED` with pdfWorker's reason and the healer gets "PDF failed".
- Webhook with a wrong or missing key: 401; no key configured in cph: 404. Unknown job id or review off: 204, nothing
  done.
- Download of a file the caller does not own: refused; missing object: 404.

## Diagram

```mermaid
sequenceDiagram
    participant UI as Healer UI
    participant Case as CaseService
    participant Credit as creditService
    participant DB as Postgres (pdf_job)
    participant Kafka as Kafka (transport kafka)
    participant Worker as pdfWorker
    participant Hook as InternalPdfJobController
    UI->>Case: POST /cases/generate-pdf
    Case->>Credit: deduct (only if never charged)
    Case->>DB: lock case, snapshot, insert/reuse pdf_job DRAFT
    alt transport db / kafka
        Case-->>Kafka: publish jobId after commit (kafka only)
        Case-->>UI: 202 {jobId, PROCESSING}
        Worker->>DB: read DRAFT job, write COMPLETED + file_url
        Worker->>Hook: POST /internal/pdf-jobs/{jobId}/completed
    else transport rest
        Case->>DB: mark PROCESSING, attempt + 1
        Case->>Worker: POST /internal/v1/pdf-jobs (retry, circuit breaker)
        Worker-->>Case: 202 queued
        Case-->>UI: 202 {jobId, PROCESSING}
        Worker->>Hook: POST /internal/pdf-jobs/{jobId}/completed {attempt, status, fileUrl | error}
        Hook->>DB: save result if still PROCESSING on that attempt
    end
    Hook-->>UI: PDF ready / PDF failed event (SSE), auto-submit for review
    UI->>Case: GET /cases/pdfs, GET /cases/download
```
