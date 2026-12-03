package com.pranicdoc.cph.healing.repository;

import com.pranicdoc.cph.healing.model.ProtocolSyncOutbox;
import com.pranicdoc.cph.healing.model.ProtocolSyncOutbox.SyncStatus;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface ProtocolSyncOutboxRepository extends JpaRepository<ProtocolSyncOutbox, UUID> {

    /**
     * Atomically takes ownership of a row: PENDING, FAILED with a retry left, or PROCESSING stuck since before
     * {@code stuckBefore} with a retry left. Taking a failed or stuck row uses up a retry. Returns 1 if the
     * caller now owns the row.
     */
    default int claim(UUID id, Instant now, Instant stuckBefore, int maxRetries) {
        return claim(id, now, stuckBefore, maxRetries,
                SyncStatus.PENDING, SyncStatus.FAILED, SyncStatus.PROCESSING);
    }

    default List<UUID> findSweepCandidates(Instant pendingBefore, Instant stuckBefore, int maxRetries, int batchSize) {
        return findSweepCandidates(pendingBefore, stuckBefore, maxRetries,
                SyncStatus.PENDING, SyncStatus.FAILED, SyncStatus.PROCESSING, Limit.of(batchSize));
    }

    /** Rows stuck in PROCESSING with no retry left. */
    default List<ProtocolSyncOutbox> findExhaustedStuck(Instant stuckBefore, int maxRetries) {
        return findByStatusAndUpdatedAtBeforeAndRetryCountGreaterThanEqual(SyncStatus.PROCESSING, stuckBefore, maxRetries);
    }

    List<ProtocolSyncOutbox> findByStatusAndUpdatedAtBeforeAndRetryCountGreaterThanEqual(
            SyncStatus status, Instant updatedBefore, int retryCount);

    // SET expressions all read the row's pre-update values, so the CASE sees the old status.
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
        UPDATE ProtocolSyncOutbox o
           SET o.retryCount = CASE WHEN o.status = :pending THEN o.retryCount ELSE o.retryCount + 1 END,
               o.status = :processing,
               o.updatedAt = :now,
               o.version = o.version + 1
         WHERE o.id = :id
           AND (o.status = :pending
                OR (o.status = :failed AND o.retryCount < :maxRetries)
                OR (o.status = :processing AND o.updatedAt < :stuckBefore AND o.retryCount < :maxRetries))
        """)
    int claim(@Param("id") UUID id,
              @Param("now") Instant now,
              @Param("stuckBefore") Instant stuckBefore,
              @Param("maxRetries") int maxRetries,
              @Param("pending") SyncStatus pending,
              @Param("failed") SyncStatus failed,
              @Param("processing") SyncStatus processing);

    @Query("""
        SELECT o.id FROM ProtocolSyncOutbox o
         WHERE (o.status = :pending AND o.updatedAt < :pendingBefore)
            OR (o.status = :failed AND o.retryCount < :maxRetries)
            OR (o.status = :processing AND o.updatedAt < :stuckBefore AND o.retryCount < :maxRetries)
         ORDER BY o.createdAt ASC
        """)
    List<UUID> findSweepCandidates(@Param("pendingBefore") Instant pendingBefore,
                                   @Param("stuckBefore") Instant stuckBefore,
                                   @Param("maxRetries") int maxRetries,
                                   @Param("pending") SyncStatus pending,
                                   @Param("failed") SyncStatus failed,
                                   @Param("processing") SyncStatus processing,
                                   Limit limit);
}
