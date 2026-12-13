# Flow: Case PDF generation

## Trigger

- A healer asks for the case PDF: `POST /api/v1/cases/generate-pdf?healingCaseId=...` (`PDF:CREATE`), from the
  patients list or the session screen.
- pdfWorker reports a finished job: `POST /api/v1/internal/pdf-jobs/{jobId}/completed` (header `X-Internal-Key`).
- A healer lists finished PDFs (`GET /api/v1/cases/pdfs`, `PDF:READ`) or downloads one
  (`GET /api/v1/cases/download?fileUrl=...`, `PDF:EXPORT`).

## Steps

Request (cph):

1. `CaseController.generatePdf` calls `CaseService.postMessageToGeneratePdf` and answers 202 with a job ack
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/controller/CaseController.java#generatePdf`).
2. `postMessageToGeneratePdf` runs with no transaction: a short read-only existence check, the case must be
   unlocked and owned, then, only for a case never charged at unlock (`creditChargedAt` null, cases from before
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
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/KafkaMessageServiceImpl.java#publish`) when
   `app.enable.kafka=true`; with the default `false` the publish is a no-op
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/NoOpMessageServiceImpl.java#publish`).

Rendering (pdfWorker, outside this repository):

6. **[inferred]** pdfWorker picks up `DRAFT` rows from `pdf_job` (by polling the shared database, or from Kafka when
   enabled), renders the snapshot, uploads the PDF to R2 and writes `status = COMPLETED` and `file_url` (or
   `FAILED`) on the row. No cph code writes `COMPLETED`.

Completion (cph):

7. pdfWorker calls the internal webhook; `InternalApiKeyFilter` checks `X-Internal-Key`
   (`app/common/src/main/java/com/pranicdoc/cph/common/security/InternalApiKeyFilter.java#doFilterInternal`).
8. `InternalPdfJobController.completed` resolves the job's case and healer; when case review is on for that
   healer it pushes a "PDF ready" live event to the healer and runs review auto-submit (see
   `docs/flows/case-review.md`). It always answers 204 once authenticated, so pdfWorker never retries a business skip
   (`app/review/src/main/java/com/pranicdoc/cph/review/controller/InternalPdfJobController.java#completed`).

List and download:

9. `CaseService.getCompletedPdfJobs` returns the healer's `COMPLETED` jobs newest first (keyset paging), each with
   its case's review status when case review is on
   (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#getCompletedPdfJobs`).
10. Download checks the caller owns the case the file belongs to, then returns a 10-minute presigned R2 URL
    (`getPreSignedDownloadUrl`) or, with `stream=true`, the bytes as an attachment
    (`app/healing/src/main/java/com/pranicdoc/cph/healing/service/impl/CaseService.java#downloadFile`).

## Components

- healing: `CaseController`, `CaseService`, `CphCaseMapper` (snapshot mapping), `ProtocolSelectionResolver`,
  `MessageService` (`KafkaMessageServiceImpl` / `NoOpMessageServiceImpl`), `KafkaProducerConfig`.
- payments: `CreditGateService` (legacy charge on first PDF).
- review: `InternalPdfJobController`, `PdfJobCaseResolver`, `ReviewEventPublisher`, `ReviewAutoSubmitService`.
- common: `InternalApiKeyFilter`, `InternalApiSecurityConfig`, `TransactionService.runAfterCommit`.
- External: pdfWorker, `common-dtos` (snapshot contract), R2 through `storage-sdk`.
- ui: `ui/src/pages/PdfList.tsx`, `ui/src/pages/Patients.tsx`, `ui/src/pages/Session.tsx`.

## Data

- Reads `healing_case` with sessions, scans, protocols, closure and declaration; `patient`; `healer` (current name).
- Writes `pdf_job` (`job_id`, `healing_case_id`, `healing_case_data` jsonb snapshot, `status`, `correlation_id`).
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
    participant Kafka as Kafka (optional)
    participant Worker as pdfWorker
    participant Hook as InternalPdfJobController
    UI->>Case: POST /cases/generate-pdf
    Case->>Credit: deduct (only if never charged)
    Case->>DB: lock case, snapshot, insert/reuse pdf_job DRAFT
    Case-->>Kafka: publish jobId after commit (if enabled)
    Case-->>UI: 202 {jobId, PROCESSING}
    Worker->>DB: read DRAFT job, write COMPLETED + file_url
    Worker->>Hook: POST /internal/pdf-jobs/{jobId}/completed
    Hook-->>UI: PDF ready event (SSE), auto-submit for review
    UI->>Case: GET /cases/pdfs, GET /cases/download
```
