package com.pranicdoc.cph.healing.service.impl;

import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.common.enums.Role;
import com.pranicdoc.cph.healing.model.ProtocolSyncOutbox;
import com.pranicdoc.cph.healing.model.ProtocolSyncOutbox.SyncStatus;
import com.pranicdoc.cph.healing.repository.ProtocolSyncOutboxRepository;
import com.pranicdoc.cph.masterdata.model.ProtocolCatalog;
import com.pranicdoc.cph.masterdata.repository.ProtocolCatalogRepository;
import com.pranicdoc.cph.notification.channel.NotificationMessage;
import com.pranicdoc.cph.notification.service.NotificationSender;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Retries what the immediate run could not finish: failed rows (up to three retries, then the dead letter
 * queue), jobs interrupted by a crash or restart, and cases that were being edited. Super admins get an
 * email for protocols with rows newly in the dead letter queue. Runs hourly (see
 * {@link ProtocolSyncSweepScheduler}) or from the internal endpoint.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ProtocolSyncSweeper {

    private static final Duration PENDING_GRACE = Duration.ofMinutes(2);
    private static final int BATCH_SIZE = 200;

    private final ProtocolSyncOutboxRepository outbox;
    private final ProtocolSyncService sync;
    private final HealerRepository healers;
    private final ProtocolCatalogRepository catalog;
    private final NotificationSender notifications;
    private final TransactionTemplate tx;

    public record Result(int attempted, int deadLettered) {
    }

    public Result sweep() {
        Instant now = Instant.now();
        Instant stuckBefore = now.minus(ProtocolSyncService.STUCK_AFTER);
        List<ProtocolSyncOutbox> dead = new ArrayList<>(tx.execute(t -> {
            List<ProtocolSyncOutbox> stuck = outbox.findExhaustedStuck(stuckBefore, ProtocolSyncService.MAX_RETRIES);
            stuck.forEach(row -> row.setStatus(SyncStatus.DLQ));
            return stuck;
        }));
        List<UUID> candidates = outbox.findSweepCandidates(
                now.minus(PENDING_GRACE), stuckBefore, ProtocolSyncService.MAX_RETRIES, BATCH_SIZE);
        for (UUID id : candidates) {
            try {
                sync.dispatch(id).ifPresent(dead::add);
            } catch (RuntimeException e) {
                log.warn("Sweep could not dispatch protocol sync row {}", id, e);
            }
        }
        alert(dead);
        Result result = new Result(candidates.size(), dead.size());
        if (result.attempted() > 0 || result.deadLettered() > 0) log.info("Protocol sync sweep: {}", result);
        return result;
    }

    private void alert(List<ProtocolSyncOutbox> dead) {
        if (dead.isEmpty()) return;
        Map<UUID, Long> perProtocol = dead.stream()
                .collect(Collectors.groupingBy(ProtocolSyncOutbox::getProtocolId, Collectors.counting()));
        List<Healer> admins = healers.findByRoleAndActiveTrue(Role.SUPADM);
        perProtocol.forEach((protocolId, count) -> {
            String name = catalog.findById(protocolId).map(ProtocolCatalog::getName).orElse("(removed protocol)");
            String subject = "HealingARK: a protocol update could not be completed";
            String body = "Updating open cases after a change to the protocol \"" + name + "\" (" + protocolId
                    + ") failed after " + ProtocolSyncService.MAX_RETRIES + " retries. Items in the dead letter queue: "
                    + count + ".\n\nSaving the protocol again starts a fresh update.";
            log.error("Protocol sync moved {} item(s) to the dead letter queue for protocol {}", count, protocolId);
            admins.forEach(admin -> notifications.sendNow(NotificationMessage.email(admin.getEmail(), subject, body)));
        });
    }
}
