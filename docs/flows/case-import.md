# Flow: Importing an old case from a PDF

The permission `CASE:IMPORT` alone shows or hides it, in both looks; there is no feature flag. The Practitioner role
does not have it: grant it to the healers who may import. The super admin always has it. Needs
`app.pdf-jobs.transport=rest`: without it pdfWorker can't be reached and an upload answers 503.

## Steps

1. Upload: `POST /api/v1/case-imports` (multipart `file`). The screen enables the upload only once the healer
   ticks that the patient agreed; the server doesn't ask, and stores the upload time as `patient_agreed_at`. The PDF is stored at
   `case-imports/{id}/source.pdf`, a `case_import` row is made and pdfWorker is asked to read it:
   `POST {PDF_WORKER_URL}/internal/v1/import-jobs` with `{importId, attempt, sourceKey, correlationId}`.
2. pdfWorker answers on `POST /api/v1/internal/case-imports/{id}/result` (header `X-Internal-Key`) with the values
   it read, how sure it is of each, and where each one sits on its page. It stores a picture of every page at
   `case-imports/{id}/page-N.jpg`; a scanned page is laid straight first, and two pages on one picture become two.
   A sheet it can't read comes back `FAILED` with a reason.
3. Check: `GET /api/v1/case-imports/{id}` and `PUT /api/v1/case-imports/{id}/values`. A value marked `UNSURE` has to
   be confirmed or corrected before the case can be saved.
4. Save: `POST /api/v1/case-imports/{id}/confirm`. The patient, the case and its sessions are made in one
   transaction (`ImportedSheet`). The row is locked, so a double tap makes one case.

Screens: `ui/src/ui-new/screens/healer/patients/import/` (the upload sheet, opened from the patients page and from
`/case-imports`, which lists the unfinished imports; and `/patients/import/:importId` to check and save). The list and an import being read are asked for again every few
seconds.

## Rules

- One PDF is one patient and one case, in the app's own healing sheet layout.
- Nothing is sent to the patient: the records are built directly, not through the session and closing services.
- Importing is free, and so is changing what was imported. `credit_charged_at` stays null until the case is paid for,
  once, by its first new session (`POST /api/v1/cases/{id}/unlock`, which the case page asks about) or its first PDF.
  Until then a new session answers 423 (`CaseService.requirePaidForNewSession`).
- The closing page decides the status: finished and not continued is `CLOSED`, continued is `CONTINUED`. Left
  empty, or without a session or a protocol, it stays `ACTIVE`.
- The sheet's scores count discomfort (10 is worst); `symptom_feedback.rating` is 10 minus that.
- `healing_case.created_at` is set to the first session's date, so an old case isn't taken for the latest one.
- A phone number the healer already has a patient for answers 409 until they choose that patient or a new one.

## Scanned and handwritten sheets

- pdfWorker reads them itself, with open source models on its own machine; nothing is sent anywhere.
- Chakra levels, scores, ticks and numbers that read clearly are sure. Names, dates and written text are always
  `UNSURE`: a proposal for the healer to confirm, or empty when it can't be read.
- `SCANNED` now means that no page with the patient's details was found in the scan.

## Failure and clean-up

- pdfWorker down or busy: the row waits as `QUEUED`; `CaseImportSweepScheduler` sends it again, and again when no
  answer came for 30 minutes (a long scan takes several). After 3 sends it is `FAILED` (`NO_ANSWER`).
- An answer to an earlier send is ignored (`attempt`).
- The files go once the case is saved or the import is removed, or 30 days after the upload. The values and the
  file name are cleared from the row when the case is saved. `case_import` has no audit-history table.
- Erasing a healer removes their imports and files (`RecordPurger.purgeImportsOfHealer`).
