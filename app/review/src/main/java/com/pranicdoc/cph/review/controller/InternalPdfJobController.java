package com.pranicdoc.cph.review.controller;

import com.pranicdoc.cph.common.feature.FeatureFlags;
import com.pranicdoc.cph.review.dto.PdfJobResultRequest;
import com.pranicdoc.cph.review.event.PdfFailedEvent;
import com.pranicdoc.cph.review.event.PdfReadyEvent;
import com.pranicdoc.cph.review.event.ReviewEventPublisher;
import com.pranicdoc.cph.review.service.PdfJobCaseResolver;
import com.pranicdoc.cph.review.service.PdfJobResultService;
import com.pranicdoc.cph.review.service.ReviewAutoSubmitService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Machine-to-machine webhook: pdfWorker tells cph a PDF job ended. No JWT; authentication is done
 * before this controller by InternalApiKeyFilter (InternalApiSecurityConfig's filter chain, header
 * {@code X-Internal-Key}).
 *
 * <p>With no body (transports {@code db} and {@code kafka}) pdfWorker has already marked the job COMPLETED
 * in pdf_job. With a body (transport {@code rest}) the body is the result, and cph saves it here
 * ({@link PdfJobResultService}); a stale result is ignored.
 *
 * <p>A completed PDF pushes a "PDF ready" event to the case's healer, case review on or off, then runs
 * auto-submit when case review is on for them. A failed one pushes "PDF failed". Once authenticated, every
 * business outcome answers 204 so pdfWorker never retries it; a malformed body answers 400 (pdfWorker stops),
 * and a result that could not be saved answers 503 (pdfWorker tries again).
 */
@RestController
@RequestMapping("/api/v1/internal/pdf-jobs")
@Slf4j
@RequiredArgsConstructor
public class InternalPdfJobController {

    private static final Pattern FILE_KEY = Pattern.compile("^pdf/[A-Za-z0-9/_-]{1,200}\\.pdf$");

    private final ReviewAutoSubmitService autoSubmit;
    private final PdfJobCaseResolver jobCases;
    private final ReviewEventPublisher events;
    private final FeatureFlags flags;
    private final PdfJobResultService results;

    @PostMapping("/{jobId}/completed")
    public ResponseEntity<Void> completed(@PathVariable String jobId,
                                          @RequestBody(required = false) PdfJobResultRequest result) {
        if (result != null) {
            String problem = validate(jobId, result);
            if (problem != null) {
                log.warn("PDF job result refused jobId={}: {}", jobId, problem);
                return ResponseEntity.badRequest().build();
            }
            PdfJobResultService.Outcome outcome;
            try {
                outcome = results.apply(jobId, result);
            } catch (Exception e) {
                log.error("PDF job result not saved jobId={} attempt={}; pdfWorker will retry", jobId,
                        result.attempt(), e);
                return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
            }
            if (outcome == PdfJobResultService.Outcome.IGNORED) {
                return ResponseEntity.noContent().build();
            }
            if (outcome == PdfJobResultService.Outcome.FAILED) {
                resolve(jobId).ifPresent(jobCase -> publishPdfFailed(jobId, jobCase));
                return ResponseEntity.noContent().build();
            }
        }
        Optional<PdfJobCaseResolver.JobCase> jobCase = resolve(jobId);
        if (jobCase.isEmpty()) {
            return ResponseEntity.noContent().build();
        }
        publishPdfReady(jobId, jobCase.get());
        if (!flags.caseReviewEnabledFor(jobCase.get().healerId())) {
            return ResponseEntity.noContent().build();
        }
        try {
            autoSubmit.onPdfCompleted(jobId);
        } catch (Exception e) {
            log.warn("Auto-submit failed for PDF job {}", jobId, e);
        }
        return ResponseEntity.noContent().build();
    }

    private static String validate(String jobId, PdfJobResultRequest result) {
        if (result.jobId() != null && !result.jobId().equals(jobId)) {
            return "body jobId does not match the path";
        }
        if (result.attempt() == null || result.attempt() < 1) {
            return "attempt must be 1 or more";
        }
        if ("COMPLETED".equals(result.status())) {
            if (result.fileUrl() == null || !FILE_KEY.matcher(result.fileUrl()).matches()) {
                return "a completed job needs a pdf/... file key";
            }
            return null;
        }
        return "FAILED".equals(result.status()) ? null : "status must be COMPLETED or FAILED";
    }

    /** The job's case, or empty when unknown or the lookup fails: the webhook never errors on a business skip. */
    private Optional<PdfJobCaseResolver.JobCase> resolve(String jobId) {
        try {
            return jobCases.resolve(jobId);
        } catch (Exception e) {
            log.warn("Case for PDF job {} not resolved", jobId, e);
            return Optional.empty();
        }
    }

    /** Tells the case's healer their PDF is ready, whatever their auto-submit setting. Never throws. */
    private void publishPdfReady(String jobId, PdfJobCaseResolver.JobCase jobCase) {
        try {
            events.publishPdfReady(new PdfReadyEvent(jobCase.healerId(), jobCase.caseId(), jobId));
        } catch (Exception e) {
            log.warn("PDF-ready event not published for job {}", jobId, e);
        }
    }

    /** Tells the case's healer their PDF could not be made. Never throws. */
    private void publishPdfFailed(String jobId, PdfJobCaseResolver.JobCase jobCase) {
        try {
            events.publishPdfFailed(new PdfFailedEvent(jobCase.healerId(), jobCase.caseId(), jobId));
        } catch (Exception e) {
            log.warn("PDF-failed event not published for job {}", jobId, e);
        }
    }
}
