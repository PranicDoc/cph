package com.pranicdoc.cph.patient.service;

import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Nightly trigger for erasing patients whose retention window has passed. */
@Component
@RequiredArgsConstructor
public class PatientPurgeScheduler {

    private final PatientTrashService trash;

    @Async("patientPurgeExecutor")
    @Scheduled(cron = "${app.patient.purge.cron:0 30 2 * * *}")
    public void purge() {
        trash.purgeExpired();
    }
}
