-- PDF jobs sent to pdfWorker over REST (app.pdf-jobs.transport=rest). cph owns the job row; pdfWorker
-- reports back through the completion webhook.
--   dispatch_attempt: times cph sent the job; a result for an older attempt is ignored
--   dispatched_at:    when the latest attempt was sent; the stuck-job sweep goes by it
--   last_error:       why the job FAILED
ALTER TABLE pdf_job
    ADD COLUMN dispatch_attempt INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN dispatched_at    TIMESTAMPTZ,
    ADD COLUMN last_error       VARCHAR(500);

ALTER TABLE pdf_job_aud
    ADD COLUMN dispatch_attempt INTEGER,
    ADD COLUMN dispatched_at    TIMESTAMPTZ,
    ADD COLUMN last_error       VARCHAR(500);

-- The sweep's lookup: open jobs by age.
CREATE INDEX idx_pdf_job_open_dispatch
    ON pdf_job (COALESCE(dispatched_at, updated_at))
    WHERE status IN ('DRAFT', 'PROCESSING') AND is_deleted = false;
