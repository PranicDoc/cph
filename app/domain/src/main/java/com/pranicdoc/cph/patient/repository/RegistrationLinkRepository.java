package com.pranicdoc.cph.patient.repository;

import com.pranicdoc.cph.patient.model.RegistrationLink;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface RegistrationLinkRepository extends JpaRepository<RegistrationLink, String> {

    /** First open: ACTIVE → IN_PROGRESS (not immediately consumed). */
    @Modifying
    @Query("""
        UPDATE RegistrationLink l
        SET l.status = 'IN_PROGRESS'
        WHERE l.uuid = :uuid AND l.status = 'ACTIVE' AND l.expiresAt > :now
    """)
    int consume(@Param("uuid") String uuid, @Param("now") Instant now);

    /** Re-auth: find a still-valid IN_PROGRESS link for a returning patient. */
    @Query("""
        SELECT l FROM RegistrationLink l
        WHERE l.uuid = :uuid AND l.status = 'IN_PROGRESS' AND l.expiresAt > :now
    """)
    Optional<RegistrationLink> findInProgress(@Param("uuid") String uuid, @Param("now") Instant now);

    /**
     * Records the patient who registered through a still-open link. Only that column is written, so a concurrent
     * case create that moves the link to USED is never overwritten; the count is 0 when the link is no longer open.
     */
    @Modifying
    @Query("""
        UPDATE RegistrationLink l
        SET l.registeredPatientId = :patientId
        WHERE l.uuid = :uuid AND l.status = 'IN_PROGRESS' AND l.expiresAt > :now
    """)
    int recordRegistration(@Param("uuid") String uuid, @Param("patientId") UUID patientId, @Param("now") Instant now);

    /**
     * Final consumption: called when the case is created — PATIENT_CASE token takes over. Only a still-open link
     * is consumed, so the count is 1 for the one case a link may open and 0 for any other attempt.
     */
    @Modifying
    @Query("""
        UPDATE RegistrationLink l
        SET l.status = 'USED'
        WHERE l.uuid = :uuid AND l.status = 'IN_PROGRESS' AND l.expiresAt > :now
    """)
    int markUsed(@Param("uuid") String uuid, @Param("now") Instant now);
}
