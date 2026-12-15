package com.pranicdoc.cph.review.service;

import com.pranicdoc.cph.common.enums.JobStatus;
import com.pranicdoc.cph.healing.model.PdfJobEntity;
import com.pranicdoc.cph.healing.repository.PdfJobRepository;
import com.pranicdoc.cph.review.dto.PdfJobResultRequest;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Saves the result pdfWorker reports for a job it got over REST. cph is the only writer of pdf_job then.
 * A result counts only for the attempt cph is still waiting on: the job must be PROCESSING and its
 * dispatch_attempt must match. Anything else (a late result from an attempt the sweep already replaced,
 * a repeat, an unknown job) is ignored, so the row never goes backwards.
 */
@Service
@Slf4j
@RequiredArgsConstructor
public class PdfJobResultService {

    /** pdf_job.last_error holds up to 500 characters. */
    static final int MAX_ERROR_LENGTH = 500;

    public enum Outcome { COMPLETED, FAILED, IGNORED }

    private final PdfJobRepository pdfJobs;

    @Transactional
    public Outcome apply(String jobId, PdfJobResultRequest result) {
        Optional<PdfJobEntity> found = pdfJobs.lockByJobId(jobId);
        if (found.isEmpty()) {
            log.warn("PDF job result for an unknown job ignored jobId={}", jobId);
            return Outcome.IGNORED;
        }
        PdfJobEntity job = found.get();
        if (job.getStatus() != JobStatus.PROCESSING || job.getDispatchAttempt() != result.attempt()) {
            log.info("Stale PDF job result ignored jobId={} attempt={} status={}; job is {} on attempt {}", jobId,
                    result.attempt(), result.status(), job.getStatus(), job.getDispatchAttempt());
            return Outcome.IGNORED;
        }
        if (JobStatus.COMPLETED.name().equals(result.status())) {
            job.setFileUrl(result.fileUrl());
            job.setStatus(JobStatus.COMPLETED);
            job.setLastError(null);
            log.info("PDF job completed jobId={} attempt={} sizeBytes={} renderMs={}", jobId, result.attempt(),
                    result.sizeBytes(), result.renderMs());
            return Outcome.COMPLETED;
        }
        job.setStatus(JobStatus.FAILED);
        job.setLastError(truncate(result.error()));
        log.error("PDF job failed in pdfWorker jobId={} attempt={}: {}", jobId, result.attempt(), result.error());
        return Outcome.FAILED;
    }

    static String truncate(String error) {
        String reason = error == null || error.isBlank() ? "pdfWorker gave no reason" : error;
        return reason.length() > MAX_ERROR_LENGTH ? reason.substring(0, MAX_ERROR_LENGTH) : reason;
    }
}
