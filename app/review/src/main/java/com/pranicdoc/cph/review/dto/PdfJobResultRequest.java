package com.pranicdoc.cph.review.dto;

/**
 * What pdfWorker reports when a job sent over REST ends (transport {@code rest}), as the body of
 * {@code POST /api/v1/internal/pdf-jobs/{jobId}/completed}. The polling transports send no body.
 *
 * @param attempt the dispatch attempt this result belongs to (pdf_job.dispatch_attempt when it was sent)
 * @param status  COMPLETED or FAILED
 * @param fileUrl the storage key of the PDF (COMPLETED)
 * @param error   why it failed (FAILED)
 */
public record PdfJobResultRequest(String jobId, Integer attempt, String status, String fileUrl, Long sizeBytes,
        Long renderMs, String error) {
}
