package com.pranicdoc.cph.common.audit;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.UUID;

@Repository
public interface AuditLogRepository extends JpaRepository<AuditLog, UUID> {

    /** Every entry about these records, for the erase of a patient. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "DELETE FROM audit_log WHERE entity_id IN (:ids)", nativeQuery = true)
    int eraseByEntityIds(@Param("ids") Collection<UUID> ids);

    /** Every download entry of these stored files: it names the file (as JSON text), not the case. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "DELETE FROM audit_log WHERE payload IN (:payloads)", nativeQuery = true)
    int eraseByPayloads(@Param("payloads") Collection<String> payloads);
}
