package com.pranicdoc.cph.healing.caseimport;

import java.time.Duration;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Runs {@link CaseImportService#sweep} on {@code app.case-imports.sweep.cron} (transport {@code rest}). */
@Component
@Slf4j
@ConditionalOnProperty(name = "app.pdf-jobs.transport", havingValue = "rest")
public class CaseImportSweepScheduler {

    private final CaseImportService service;
    private final Duration readTimeout;
    private final int maxAttempts;

    public CaseImportSweepScheduler(CaseImportService service,
            @Value("${app.case-imports.sweep.read-timeout:10m}") Duration readTimeout,
            @Value("${app.case-imports.sweep.max-attempts:3}") int maxAttempts) {
        this.service = service;
        this.readTimeout = readTimeout;
        this.maxAttempts = maxAttempts;
    }

    @Scheduled(cron = "${app.case-imports.sweep.cron:0 1/2 * * * *}")
    public void sweep() {
        try {
            service.sweep(readTimeout, maxAttempts);
        } catch (RuntimeException e) {
            log.error("Case import sweep failed", e);
        }
    }
}
