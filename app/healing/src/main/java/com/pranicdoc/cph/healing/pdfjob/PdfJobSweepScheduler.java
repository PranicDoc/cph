package com.pranicdoc.cph.healing.pdfjob;

import java.time.Duration;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Runs {@link PdfJobDispatcher#sweep} on {@code app.pdf-jobs.sweep.cron} (transport {@code rest}, and
 * {@code app.pdf-jobs.sweep.enabled} not false).
 */
@Component
@Slf4j
@ConditionalOnExpression("'${app.pdf-jobs.transport:db}' == 'rest' and '${app.pdf-jobs.sweep.enabled:true}' == 'true'")
public class PdfJobSweepScheduler {

    private final PdfJobDispatcher dispatcher;
    private final Duration staleAfter;
    private final int batchSize;
    private final int maxAttempts;

    public PdfJobSweepScheduler(PdfJobDispatcher dispatcher,
            @Value("${app.pdf-jobs.sweep.stale-after:3m}") Duration staleAfter,
            @Value("${app.pdf-jobs.sweep.batch-size:20}") int batchSize,
            @Value("${app.pdf-jobs.sweep.max-attempts:3}") int maxAttempts) {
        this.dispatcher = dispatcher;
        this.staleAfter = staleAfter;
        this.batchSize = batchSize;
        this.maxAttempts = maxAttempts;
    }

    @Scheduled(cron = "${app.pdf-jobs.sweep.cron:0 */2 * * * *}")
    public void sweep() {
        try {
            int resent = dispatcher.sweep(staleAfter, batchSize, maxAttempts);
            if (resent > 0) {
                log.info("PDF job sweep resent {} job(s)", resent);
            }
        } catch (RuntimeException e) {
            log.error("PDF job sweep failed", e);
        }
    }
}
