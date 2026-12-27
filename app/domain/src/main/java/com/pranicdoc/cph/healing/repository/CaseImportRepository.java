package com.pranicdoc.cph.healing.repository;

import com.pranicdoc.cph.common.enums.CaseImportStatus;
import com.pranicdoc.cph.healing.model.CaseImport;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CaseImportRepository extends JpaRepository<CaseImport, UUID> {

    /** A healer's own imports that still need something, newest first. */
    List<CaseImport> findByHealerIdAndStatusInOrderByCreatedAtDesc(UUID healerId, Collection<CaseImportStatus> statuses);

    List<CaseImport> findByHealerId(UUID healerId);

    /** Whether this case was made by an import. */
    boolean existsByHealingCaseId(UUID healingCaseId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT i FROM CaseImport i WHERE i.id = :id")
    Optional<CaseImport> lockById(@Param("id") UUID id);

    /** Imports pdfWorker was never reached for, or never answered about. */
    @Query("""
            SELECT i.id FROM CaseImport i
             WHERE (i.status = com.pranicdoc.cph.common.enums.CaseImportStatus.QUEUED AND i.updatedAt < :queuedBefore)
                OR (i.status = com.pranicdoc.cph.common.enums.CaseImportStatus.READING AND i.dispatchedAt < :sentBefore)
             ORDER BY i.createdAt
            """)
    List<UUID> findStale(@Param("queuedBefore") Instant queuedBefore, @Param("sentBefore") Instant sentBefore,
            Pageable page);

    @Query("SELECT i.id FROM CaseImport i WHERE i.expiresAt < :now AND i.status <> com.pranicdoc.cph.common.enums.CaseImportStatus.SAVED")
    List<UUID> findExpired(@Param("now") Instant now, Pageable page);
}
