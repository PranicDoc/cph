package com.pranicdoc.cph.healing.service.impl;

import org.springframework.scheduling.annotation.Async;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** In-process hourly trigger for always-on hosts (VM). Where it is off, the internal endpoint runs the sweep. */
@Component
@ConditionalOnProperty(name = "app.protocol-sync.sweep.scheduler-enabled", havingValue = "true", matchIfMissing = true)
public class ProtocolSyncSweepScheduler {

    private final ProtocolSyncSweeper sweeper;

    public ProtocolSyncSweepScheduler(ProtocolSyncSweeper sweeper) {
        this.sweeper = sweeper;
    }

    @Async("protocolSyncExecutor")
    @Scheduled(cron = "${app.protocol-sync.sweep.cron:0 0 * * * *}")
    public void sweep() {
        sweeper.sweep();
    }
}
