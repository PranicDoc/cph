package com.pranicdoc.cph.healing.pdfjob;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.TextNode;
import com.pranicdoc.cph.common.enums.JobStatus;
import com.pranicdoc.cph.common.exception.ServiceUnavailableException;
import com.pranicdoc.cph.healing.model.PdfJobEntity;
import com.pranicdoc.cph.healing.repository.PdfJobRepository;
import com.pranicdoc.cph.review.event.PdfFailedEvent;
import com.pranicdoc.cph.review.event.ReviewEventPublisher;
import com.pranicdoc.cph.review.service.PdfJobCaseResolver;
import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import io.github.resilience4j.retry.Retry;
import io.github.resilience4j.retry.RetryRegistry;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.Supplier;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Sends PDF jobs to pdfWorker over REST (transport {@code rest}). cph is the only side that reads or writes
 * {@code pdf_job}: it marks a job PROCESSING, posts it, and forgets it; pdfWorker answers later on the
 * completion webhook.
 *
 * <p>Failure handling, in order:
 * <ol>
 *   <li>{@link #requireAvailable()} runs before the credit charge. While the {@code pdfWorker} circuit
 *       breaker is open the request fails at once with 503, and nothing is charged or saved.</li>
 *   <li>A network error, 5xx or 429 is retried ({@code resilience4j.retry.instances.pdfWorker}: 3 tries,
 *       exponential backoff). Each failure counts toward the breaker.</li>
 *   <li>Any other 4xx, a missing URL or key, or the breaker opening mid-retry is not retried: it fails at
 *       once.</li>
 *   <li>When the retries run out or the call fails fast, the job is marked FAILED with the reason and the
 *       caller gets a 503 ({@link ServiceUnavailableException}), so the user sees an error and can try
 *       again.</li>
 *   <li>A job pdfWorker took but never reported on is found by {@link #sweep} and sent again with a new
 *       attempt number; after {@code max-attempts} it is marked FAILED and the healer gets a
 *       {@code pdf-failed} event.</li>
 * </ol>
 *
 * <p>{@code dispatchAttempt} counts every send of the row and only grows, so a late result from an attempt
 * cph gave up on is ignored. {@code retryCount} counts the sends of the current generation and decides when
 * the sweep gives up.
 */
@Component
@Slf4j
@ConditionalOnProperty(name = "app.pdf-jobs.transport", havingValue = "rest")
public class PdfJobDispatcher {

    static final String BREAKER = "pdfWorker";
    static final String UNAVAILABLE = "PDF generation is unavailable right now. Please try again in a minute.";
    private static final int MAX_ERROR = 500;

    private final PdfJobRepository jobs;
    private final PdfWorkerClient client;
    private final TransactionTemplate tx;
    private final CircuitBreaker breaker;
    private final Retry retry;
    private final ObjectMapper objectMapper;
    private final PdfJobCaseResolver caseResolver;
    private final ReviewEventPublisher events;

    public PdfJobDispatcher(PdfJobRepository jobs, PdfWorkerClient client, PlatformTransactionManager txManager,
            CircuitBreakerRegistry breakers, RetryRegistry retries, ObjectMapper objectMapper,
            PdfJobCaseResolver caseResolver, ReviewEventPublisher events) {
        this.jobs = jobs;
        this.client = client;
        this.tx = new TransactionTemplate(txManager);
        this.breaker = breakers.circuitBreaker(BREAKER);
        this.retry = retries.retry(BREAKER);
        this.objectMapper = objectMapper;
        this.caseResolver = caseResolver;
        this.events = events;
    }

    /** Fails at once with 503 while pdfWorker's breaker is open. Called before the credit charge. */
    public void requireAvailable() {
        CircuitBreaker.State state = breaker.getState();
        if (state == CircuitBreaker.State.OPEN || state == CircuitBreaker.State.FORCED_OPEN) {
            log.warn("PDF job refused: pdfWorker circuit breaker is {}", state);
            throw new ServiceUnavailableException(UNAVAILABLE);
        }
    }

    /**
     * Sends a job that was just saved as DRAFT. Returns once pdfWorker has accepted it. Throws
     * {@link ServiceUnavailableException} when it could not be sent, after marking the job FAILED.
     */
    public void dispatch(String jobId) {
        Optional<PdfWorkerClient.Dispatch> claimed = tx.execute(status -> jobs.lockByJobId(jobId)
                .filter(job -> job.getStatus() == JobStatus.DRAFT)
                .map(job -> claim(job, true)));
        if (claimed == null || claimed.isEmpty()) {
            log.info("PDF job not sent: jobId={} is no longer waiting to be sent", jobId);
            return;
        }
        PdfWorkerClient.Dispatch dispatch = claimed.get();
        try {
            send(dispatch);
        } catch (RuntimeException e) {
            String reason = reason(e);
            log.error("PDF job could not be sent jobId={} attempt={}: {}", jobId, dispatch.attempt(), reason);
            markFailed(dispatch, reason);
            throw new ServiceUnavailableException(UNAVAILABLE, e);
        }
    }

    /**
     * Stuck-job sweep: resends jobs waiting longer than {@code staleAfter} (never sent, or sent with no
     * result), and fails the ones already sent {@code maxAttempts} times. Returns how many it resent.
     */
    public int sweep(Duration staleAfter, int batchSize, int maxAttempts) {
        CircuitBreaker.State state = breaker.getState();
        if (state == CircuitBreaker.State.OPEN || state == CircuitBreaker.State.FORCED_OPEN) {
            log.debug("PDF job sweep skipped: pdfWorker circuit breaker is {}", state);
            return 0;
        }
        List<PdfWorkerClient.Dispatch> toSend = new ArrayList<>();
        List<String> gaveUp = new ArrayList<>();
        tx.executeWithoutResult(status -> {
            for (PdfJobEntity job : jobs.lockStaleForDispatch(Instant.now().minus(staleAfter), batchSize)) {
                if (job.getRetryCount() >= maxAttempts) {
                    job.setStatus(JobStatus.FAILED);
                    job.setLastError(truncate("No result from pdfWorker after " + job.getRetryCount() + " attempts"));
                    jobs.save(job);
                    gaveUp.add(job.getJobId());
                } else {
                    toSend.add(claim(job, false));
                }
            }
        });
        for (String jobId : gaveUp) {
            log.error("PDF job FAILED after {} attempts with no result jobId={}", maxAttempts, jobId);
            caseResolver.resolve(jobId).ifPresent(jobCase ->
                    events.publishPdfFailed(new PdfFailedEvent(jobCase.healerId(), jobCase.caseId(), jobId)));
        }
        int sent = 0;
        for (PdfWorkerClient.Dispatch dispatch : toSend) {
            try {
                send(dispatch);
                sent++;
                log.info("PDF job resent jobId={} attempt={}", dispatch.jobId(), dispatch.attempt());
            } catch (RuntimeException e) {
                // Left PROCESSING with a new dispatchedAt: the next sweep tries again, until max-attempts.
                log.warn("PDF job resend failed jobId={} attempt={}: {}", dispatch.jobId(), dispatch.attempt(),
                        reason(e));
            }
        }
        return sent;
    }

    private PdfWorkerClient.Dispatch claim(PdfJobEntity job, boolean newGeneration) {
        job.setStatus(JobStatus.PROCESSING);
        job.setDispatchAttempt(job.getDispatchAttempt() + 1);
        job.setRetryCount(newGeneration ? 1 : job.getRetryCount() + 1);
        job.setDispatchedAt(Instant.now());
        job.setLastError(null);
        jobs.save(job);
        return new PdfWorkerClient.Dispatch(job.getJobId(), job.getDispatchAttempt(),
                job.getHealingCaseId() == null ? null : job.getHealingCaseId().toString(),
                job.getCorrelationId(), caseData(job.getHealingCaseData()));
    }

    private void send(PdfWorkerClient.Dispatch dispatch) {
        Supplier<Void> call = () -> {
            client.send(dispatch);
            return null;
        };
        Retry.decorateSupplier(retry, CircuitBreaker.decorateSupplier(breaker, call)).get();
    }

    private void markFailed(PdfWorkerClient.Dispatch dispatch, String reason) {
        tx.executeWithoutResult(status -> jobs.lockByJobId(dispatch.jobId())
                .filter(job -> job.getStatus() == JobStatus.PROCESSING
                        && job.getDispatchAttempt() == dispatch.attempt())
                .ifPresent(job -> {
                    job.setStatus(JobStatus.FAILED);
                    job.setLastError(truncate(reason));
                    jobs.save(job);
                }));
    }

    private JsonNode caseData(String json) {
        if (json == null) {
            return null;
        }
        try {
            return objectMapper.readTree(json);
        } catch (Exception e) {
            return TextNode.valueOf(json);
        }
    }

    private static String reason(RuntimeException e) {
        if (e instanceof CallNotPermittedException) {
            return "pdfWorker circuit breaker is open";
        }
        return e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
    }

    private static String truncate(String s) {
        return s == null || s.length() <= MAX_ERROR ? s : s.substring(0, MAX_ERROR);
    }
}
