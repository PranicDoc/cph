package com.pranicdoc.cph.healing.model;

import com.pranicdoc.cph.common.model.BaseEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.SQLRestriction;

import java.util.UUID;

/**
 * Tracks the background update of open cases after a catalog protocol changed. A row without a case is the
 * whole job, resumed after {@code lastCaseId}; a row with a case is one case that could not be updated.
 */
@Entity
@Table(name = "protocol_sync_outbox", indexes = {
        @Index(name = "idx_protocol_sync_status", columnList = "status, updated_at")
})
@SQLRestriction("is_deleted = false")
@Getter
@Setter
@NoArgsConstructor
public class ProtocolSyncOutbox extends BaseEntity {

    @Column(name = "protocol_id", nullable = false, columnDefinition = "uuid")
    private UUID protocolId;

    @Column(name = "case_id", columnDefinition = "uuid")
    private UUID caseId;

    @Column(name = "last_case_id", columnDefinition = "uuid")
    private UUID lastCaseId;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private SyncStatus status = SyncStatus.PENDING;

    @Column(name = "retry_count", nullable = false)
    private int retryCount = 0;

    @Column(name = "last_error", length = 500)
    private String lastError;

    public static ProtocolSyncOutbox job(UUID protocolId) {
        ProtocolSyncOutbox row = new ProtocolSyncOutbox();
        row.protocolId = protocolId;
        return row;
    }

    public static ProtocolSyncOutbox forCase(UUID protocolId, UUID caseId, SyncStatus status, String lastError) {
        ProtocolSyncOutbox row = job(protocolId);
        row.caseId = caseId;
        row.status = status;
        row.lastError = lastError;
        return row;
    }

    public enum SyncStatus {
        PENDING,
        PROCESSING,
        PROCESSED,
        FAILED,
        DLQ
    }
}
