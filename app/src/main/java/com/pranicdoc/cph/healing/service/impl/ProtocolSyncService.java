package com.pranicdoc.cph.healing.service.impl;

import com.pranicdoc.cph.common.enums.CaseStatus;
import com.pranicdoc.cph.healing.model.HealingCase;
import com.pranicdoc.cph.healing.model.HealingDetails;
import com.pranicdoc.cph.healing.model.ProtocolSyncOutbox;
import com.pranicdoc.cph.healing.model.ProtocolSyncOutbox.SyncStatus;
import com.pranicdoc.cph.healing.repository.CaseRepository;
import com.pranicdoc.cph.healing.repository.HealerProtocolUnderstandingRepository;
import com.pranicdoc.cph.healing.repository.ProtocolSyncOutboxRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * Updates the open cases that use a catalog protocol after it changed, in the background: batches of case
 * ids in id order, one short transaction per case. A case a user is writing at that moment is not waited
 * for; it is tried again later. Progress and failures are tracked in {@code protocol_sync_outbox}.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ProtocolSyncService {

    static final int MAX_RETRIES = 3;
    static final Duration STUCK_AFTER = Duration.ofMinutes(10);
    private static final int BATCH_SIZE = 50;
    private static final String SYSTEM_ACTOR = "system:protocol-sync";
    private static final UUID BEFORE_ALL = new UUID(0L, 0L);

    private final ProtocolSyncOutboxRepository outbox;
    private final CaseRepository cases;
    private final HealerProtocolUnderstandingRepository understandings;
    private final ProtocolSelectionResolver resolver;
    private final TransactionTemplate tx;
    private final ApplicationEventPublisher events;

    /** A job was queued by a transaction that has now committed. */
    public record Queued(UUID jobId) {
    }

    private enum CaseResult { DONE, BUSY }

    /** Queues the update in the caller's transaction; it starts once that commits. */
    @Transactional
    public void enqueue(UUID protocolId) {
        UUID jobId = outbox.save(ProtocolSyncOutbox.job(protocolId)).getId();
        events.publishEvent(new Queued(jobId));
    }

    @Async("protocolSyncExecutor")
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onQueued(Queued event) {
        dispatch(event.jobId());
    }

    /**
     * Takes one outbox row and works on it. Safe to call for the same row from the after-commit listener and
     * the sweeper: only the caller that claims it does the work.
     *
     * @return the row if this call moved it to the dead letter queue
     */
    public Optional<ProtocolSyncOutbox> dispatch(UUID rowId) {
        Instant now = Instant.now();
        Integer claimed = tx.execute(t -> outbox.claim(rowId, now, now.minus(STUCK_AFTER), MAX_RETRIES));
        if (claimed == null || claimed == 0) return Optional.empty();
        ProtocolSyncOutbox row = tx.execute(t -> outbox.findById(rowId).orElse(null));
        if (row == null) return Optional.empty();
        try {
            if (row.getCaseId() == null) {
                runJob(row);
            } else if (syncCase(row.getProtocolId(), row.getCaseId()) == CaseResult.BUSY) {
                waitForUser(rowId);
            } else {
                update(rowId, r -> r.setStatus(SyncStatus.PROCESSED));
            }
            return Optional.empty();
        } catch (RuntimeException e) {
            log.warn("Protocol sync failed for row {} (protocol {})", rowId, row.getProtocolId(), e);
            update(rowId, r -> {
                r.setLastError(describe(e));
                r.setStatus(r.getRetryCount() >= MAX_RETRIES ? SyncStatus.DLQ : SyncStatus.FAILED);
            });
            return tx.execute(t -> outbox.findById(rowId).filter(r -> r.getStatus() == SyncStatus.DLQ));
        }
    }

    /** The case is only being edited: no fault of the row, so a retry taken for this attempt is given back. */
    private void waitForUser(UUID rowId) {
        update(rowId, r -> {
            boolean failedBefore = r.getLastError() != null;
            if (failedBefore && r.getRetryCount() > 0) r.setRetryCount(r.getRetryCount() - 1);
            r.setStatus(failedBefore ? SyncStatus.FAILED : SyncStatus.PENDING);
        });
    }

    private void runJob(ProtocolSyncOutbox job) {
        UUID protocolId = job.getProtocolId();
        String pattern = "%" + protocolId + "%";
        UUID after = job.getLastCaseId() == null ? BEFORE_ALL : job.getLastCaseId();
        List<UUID> busy = new ArrayList<>();
        while (true) {
            UUID from = after;
            List<UUID> batch = tx.execute(t -> cases.findOpenCaseIdsUsingProtocol(pattern, from, BATCH_SIZE))
                    .stream().map(UUID::fromString).toList();
            if (batch.isEmpty()) break;
            for (UUID caseId : batch) {
                attempt(protocolId, caseId, () -> busy.add(caseId));
            }
            after = batch.get(batch.size() - 1);
            UUID done = after;
            // Also the heartbeat that tells the sweeper this job is alive.
            update(job.getId(), r -> r.setLastCaseId(done));
        }
        for (UUID caseId : busy) {
            attempt(protocolId, caseId, () -> record(protocolId, caseId, SyncStatus.PENDING, null));
        }
        update(job.getId(), r -> r.setStatus(SyncStatus.PROCESSED));
    }

    /** One case of a job; a failure gets its own row and the job carries on. */
    private void attempt(UUID protocolId, UUID caseId, Runnable whenBusy) {
        try {
            if (syncCase(protocolId, caseId) == CaseResult.BUSY) whenBusy.run();
        } catch (RuntimeException e) {
            record(protocolId, caseId, SyncStatus.FAILED, e);
        }
    }

    private CaseResult syncCase(UUID protocolId, UUID caseId) {
        return tx.execute(t -> {
            if (cases.lockRowIfFree(caseId).isEmpty()) {
                return cases.existsById(caseId) ? CaseResult.BUSY : CaseResult.DONE;
            }
            HealingCase healingCase = cases.findById(caseId).orElse(null);
            // Read under the lock: the case may have been closed or edited since it was listed.
            if (healingCase == null || healingCase.getStatus() == CaseStatus.CLOSED) return CaseResult.DONE;
            HealingDetails details = healingCase.getHealingDetails();
            if (details == null || details.getProtocols() == null
                    || details.getProtocols().stream().noneMatch(p -> protocolId.equals(p.protocolId()))) {
                return CaseResult.DONE;
            }
            if (resolver.refresh(healingCase)) {
                healingCase.setUpdatedBy(SYSTEM_ACTOR);
                details.setUpdatedBy(SYSTEM_ACTOR);
                understandings.findByHealingCaseId(caseId).ifPresent(understanding -> {
                    understanding.setProtocolName(details.getProtocolName());
                    understanding.setUpdatedBy(SYSTEM_ACTOR);
                });
            }
            return CaseResult.DONE;
        });
    }

    private void record(UUID protocolId, UUID caseId, SyncStatus status, RuntimeException failure) {
        if (failure != null) log.warn("Protocol sync failed for case {} (protocol {})", caseId, protocolId, failure);
        tx.executeWithoutResult(t -> outbox.save(ProtocolSyncOutbox.forCase(
                protocolId, caseId, status, failure == null ? null : describe(failure))));
    }

    private void update(UUID rowId, Consumer<ProtocolSyncOutbox> change) {
        tx.executeWithoutResult(t -> outbox.findById(rowId).ifPresent(change));
    }

    /** The kind of error only: a message could carry case data. */
    private static String describe(RuntimeException e) {
        return e.getClass().getName();
    }
}
