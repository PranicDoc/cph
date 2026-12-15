# PDF generation journey

`pdf-generation.spec.ts` checks that a healer can get a case PDF, through the public API only, so it
works on every `PDF_JOB_TRANSPORT` (`db`, `kafka`, `rest`):

1. Sign in.
2. Open the event stream (`/api/v1/events/stream`), as the browser does.
3. Ask for the PDF (`POST /api/v1/cases/generate-pdf`, expects 202 and a job id).
4. Wait for the `pdf-ready` event for that job (fails on `pdf-failed`, or after 60 s).
5. Find the PDF in `GET /api/v1/cases/pdfs` and download it (streamed bytes start with `%PDF-`, and a link).
6. Check that the result webhook (`/api/v1/internal/pdf-jobs/{jobId}/completed`) refuses a call with no
   internal key or a wrong one.

Every call is timed. The timings are printed at the end of the run and attached to the report as `timings`.

It is not part of the after-deploy suite (`playwright.config.ts`, `tests/`), because on a live site it needs a
case set up for it.

## Credits

A case's PDFs are free once the case is unlocked. So:

- With `E2E_PDF_CASE_ID` set, the test uses that case and spends nothing. Use an unlocked case of the test
  healer.
- Without it, the test makes its own patient and case and unlocks it, which spends one credit. It does this
  only against a local cph (`http://localhost` or `http://127.0.0.1`) and refuses on any other address. That
  local patient is left in place.

## Run it

```bash
cd e2e
npm ci
E2E_BASE_URL=http://localhost:9918 \
E2E_USERNAME=<healer email> E2E_PASSWORD=<password> \
npm run test:pdf
```

`E2E_BASE_URL` is the address that serves `/cph/api/v1/...`: `http://localhost:9918` for a local cph, or
`https://app-uat.healingark.in` together with `E2E_PDF_CASE_ID`. `npm run test:pdf -- --list` works with no
settings at all.

For a local run of the REST design, start cph and pdfWorker with `PDF_JOB_TRANSPORT=rest`, the same
`INTERNAL_API_KEY` in both, `PDF_WORKER_URL=http://localhost:8080` in cph and
`CPH_INTERNAL_URL=http://localhost:9918/cph` in pdfWorker (the `/cph` context path is part of it).
