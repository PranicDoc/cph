package com.pranicdoc.cph.healing.repository;

import org.springframework.data.jpa.repository.Modifying;
import com.pranicdoc.cph.analytics.dto.DashboardTopSymptom;
import com.pranicdoc.cph.analytics.dto.DashboardUpcomingSession;
import com.pranicdoc.cph.common.enums.CaseStatus;
import com.pranicdoc.cph.healing.dto.SymptomFeedbackDTO;
import com.pranicdoc.cph.healing.model.HealingCase;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CaseRepository extends JpaRepository<HealingCase, UUID> {

    /**
     * Row-locks a case until the caller's transaction ends. Every write that changes a case or its healing
     * details takes this before loading it, so a user and the protocol sync never overwrite each other.
     */
    @Query(nativeQuery = true, value = "SELECT CAST(id AS VARCHAR(36)) FROM healing_case WHERE id = :id FOR UPDATE")
    Optional<String> lockRow(@Param("id") UUID id);

    /** {@link #lockRow} that does not wait: empty when someone else holds the row (or it does not exist). */
    @Query(nativeQuery = true,
            value = "SELECT CAST(id AS VARCHAR(36)) FROM healing_case WHERE id = :id FOR UPDATE SKIP LOCKED")
    Optional<String> lockRowIfFree(@Param("id") UUID id);

    /** The next cases, in id order, that are not closed and whose saved protocols mention the id in {@code pattern}. */
    @Query(nativeQuery = true, value = """
        SELECT CAST(hc.id AS VARCHAR(36))
          FROM healing_case hc
          JOIN healing_details hd ON hd.healing_case_id = hc.id
         WHERE hc.is_deleted = FALSE
           AND hd.is_deleted = FALSE
           AND hc.status <> 'CLOSED'
           AND CAST(hd.protocols AS VARCHAR) LIKE :pattern
           AND hc.id > :after
         ORDER BY hc.id
         LIMIT :size
        """)
    List<String> findOpenCaseIdsUsingProtocol(@Param("pattern") String pattern, @Param("after") UUID after,
                                              @Param("size") int size);

    /** Dates an imported old case to when it happened, so it never passes for the patient's latest case. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(nativeQuery = true, value = "UPDATE healing_case SET created_at = :at WHERE id = :id")
    int backdate(@Param("id") UUID id, @Param("at") Instant at);

    Page<HealingCase> findByPatientId(UUID patientId, Pageable pageable);

    List<HealingCase> findAllByPatientId(UUID patientId);

    Optional<HealingCase> findFirstByPatientIdOrderByCreatedAtDesc(UUID patientId);

    Page<HealingCase> findByHealerId(UUID healerId, Pageable pageable);

    boolean existsByPatientId(UUID patientId);

    boolean existsByPatientIdAndHealerIdAndStatusIn(UUID uuid, UUID currentHealerId, Collection<CaseStatus> statuses);

    /**
     * D-18/D-25/INFRA-01: bounded load for the PDF-generation snapshot path
     * (CaseService.buildAndEnqueuePdfJob). JOIN-FETCHes {@code sessions} in
     * the same query (a single List/bag association is safe to fetch-join;
     * HealingCase has other List collections too — symptoms, medications —
     * so joining more than one of them here would trip Hibernate's
     * MultipleBagFetchException). The remaining N+1 surface (each session's
     * scans/symptomFeedbacks/qualitativeFeedbacks, and TreatmentStep.targets)
     * is bounded instead via hibernate.default_batch_fetch_size (see
     * application.yaml) — Hibernate batches same-role lazy collection loads
     * across all already-loaded sessions/steps into one "WHERE id IN (...)"
     * query instead of one query per parent.
     */
    @EntityGraph(attributePaths = "sessions")
    Optional<HealingCase> findWithSessionsById(UUID id);

    @Query("""
        SELECT hc.id
        FROM HealingCase hc
        WHERE hc.healerId = :healerId
    """)
    List<UUID> findAllHealingCaseIdsByHealerId(@Param("healerId") UUID healerId);

    @Query("""
        SELECT new com.pranicdoc.cph.healing.dto.SymptomFeedbackDTO(
            s.id,
            s.symptomName
        )
        FROM CaseSymptom s
        WHERE s.healingCase.id = :caseId
    """)
    Page<SymptomFeedbackDTO> findAllSymptomsByCaseId(
            @Param("caseId") UUID caseId,
            Pageable pageable
    );

    @Query("""
        SELECT new com.pranicdoc.cph.analytics.dto.DashboardTopSymptom(cs.symptomName, COUNT(cs))
        FROM CaseSymptom cs
        JOIN cs.healingCase hc
        WHERE hc.healerId = :healerId
          AND (cs.addedDate IS NULL OR (cs.addedDate >= :from AND cs.addedDate <= :to))
        GROUP BY cs.symptomName
        ORDER BY COUNT(cs) DESC
    """)
    List<DashboardTopSymptom> getTopSymptoms(
            @Param("healerId") UUID healerId,
            @Param("from") LocalDate from,
            @Param("to") LocalDate to,
            Pageable pageable);

    @Query(nativeQuery = true, value = """
        SELECT hc.id                    AS id,
               p.first_name             AS patientFirstName,
               p.last_name              AS patientLastName,
               MAX(hs.session_date)     AS lastSessionDate
        FROM healing_case hc
        JOIN patient p ON p.id = hc.patient_id
        LEFT JOIN healing_session hs
               ON hs.healing_case_id = hc.id AND hs.is_deleted = false
        WHERE hc.healer_id = CAST(:healerId AS uuid)
          AND hc.status = 'ACTIVE'
          AND hc.is_deleted = false
          AND p.is_deleted  = false
          AND NOT EXISTS (
                SELECT 1 FROM healing_session dhs
                WHERE dhs.healing_case_id = hc.id
                  AND dhs.status = 'DRAFT'
                  AND dhs.is_deleted = false
          )
        GROUP BY hc.id, p.first_name, p.last_name
        ORDER BY MAX(hs.session_date) DESC NULLS LAST
    """)
    List<ActiveCasePoint> getActiveCasesForQueue(@Param("healerId") UUID healerId);

    @Query(nativeQuery = true, value = """
        SELECT hc.id           AS caseId,
               p.first_name    AS patientFirstName,
               p.last_name     AS patientLastName,
               hc.status       AS status,
               (SELECT MAX(hs.session_date) FROM healing_session hs
                 WHERE hs.healing_case_id = hc.id AND hs.is_deleted = false) AS lastSessionDate
        FROM healing_case hc
        JOIN patient p ON p.id = hc.patient_id
        WHERE hc.healer_id = CAST(:healerId AS uuid)
          AND hc.status IN (:statuses)
          AND hc.is_deleted = false
          AND p.is_deleted  = false
          AND (:q = '' OR LOWER(p.first_name || ' ' || p.last_name) LIKE LOWER(CONCAT('%', :q, '%')))
        ORDER BY hc.updated_at DESC
    """, countQuery = """
        SELECT COUNT(*)
        FROM healing_case hc
        JOIN patient p ON p.id = hc.patient_id
        WHERE hc.healer_id = CAST(:healerId AS uuid)
          AND hc.status IN (:statuses)
          AND hc.is_deleted = false
          AND p.is_deleted  = false
          AND (:q = '' OR LOWER(p.first_name || ' ' || p.last_name) LIKE LOWER(CONCAT('%', :q, '%')))
    """)
    Page<DashboardCasePoint> getDashboardCases(
            @Param("healerId") UUID healerId,
            @Param("statuses") Collection<String> statuses,
            @Param("q") String q,
            Pageable pageable);

    interface DashboardCasePoint {
        UUID getCaseId();
        String getPatientFirstName();
        String getPatientLastName();
        String getStatus();
        LocalDate getLastSessionDate();
    }

    interface ActiveCasePoint {
        UUID getId();
        String getPatientFirstName();
        String getPatientLastName();
        LocalDate getLastSessionDate();
    }

    @Query(nativeQuery = true, value = """
        SELECT hc.id           AS caseId,
               p.first_name    AS patientFirstName,
               p.last_name     AS patientLastName,
               cc.closure_date AS closureDate
        FROM healing_case hc
        JOIN patient p ON p.id = hc.patient_id
        LEFT JOIN case_closure cc ON cc.healing_case_id = hc.id
        WHERE hc.healer_id = CAST(:healerId AS uuid)
          AND hc.status = 'CLOSED'
          AND hc.is_deleted = false
          AND p.is_deleted  = false
          AND NOT EXISTS (
                SELECT 1 FROM pdf_job pj
                WHERE pj.healing_case_id = hc.id
                  AND pj.status = 'COMPLETED'
          )
        ORDER BY cc.closure_date DESC NULLS LAST
    """)
    List<PendingReportPoint> getPendingReportsForQueue(@Param("healerId") UUID healerId);

    @Query(nativeQuery = true, value = """
        SELECT hc.id           AS caseId,
               p.first_name    AS patientFirstName,
               p.last_name     AS patientLastName,
               cc.closure_date AS closureDate
        FROM healing_case hc
        JOIN patient p ON p.id = hc.patient_id
        LEFT JOIN case_closure cc ON cc.healing_case_id = hc.id
        WHERE hc.healer_id = CAST(:healerId AS uuid)
          AND hc.status = 'CLOSED'
          AND hc.is_deleted = false
          AND p.is_deleted  = false
          AND NOT EXISTS (
                SELECT 1 FROM pdf_job pj
                WHERE pj.healing_case_id = hc.id
                  AND pj.status = 'COMPLETED'
          )
          AND (:q = '' OR LOWER(p.first_name || ' ' || p.last_name) LIKE LOWER(CONCAT('%', :q, '%')))
        ORDER BY cc.closure_date DESC NULLS LAST, hc.id
    """, countQuery = """
        SELECT COUNT(*)
        FROM healing_case hc
        JOIN patient p ON p.id = hc.patient_id
        WHERE hc.healer_id = CAST(:healerId AS uuid)
          AND hc.status = 'CLOSED'
          AND hc.is_deleted = false
          AND p.is_deleted  = false
          AND NOT EXISTS (
                SELECT 1 FROM pdf_job pj
                WHERE pj.healing_case_id = hc.id
                  AND pj.status = 'COMPLETED'
          )
          AND (:q = '' OR LOWER(p.first_name || ' ' || p.last_name) LIKE LOWER(CONCAT('%', :q, '%')))
    """)
    Page<PendingReportPoint> getPendingReportsPage(
            @Param("healerId") UUID healerId,
            @Param("q") String q,
            Pageable pageable);

    interface PendingReportPoint {
        UUID getCaseId();
        String getPatientFirstName();
        String getPatientLastName();
        LocalDate getClosureDate();
    }

    // --- certification tracker ---

    /** A case counts once, in its highest type, from the page boxes its protocols filled; no page means UNSORTED. */
    String CERTIFICATION_TYPE = """
        CASE WHEN COALESCE(hc.psychotherapy_pg, '') <> '' THEN 'PSYCHOTHERAPY'
             WHEN COALESCE(hc.advanced_book_pg, '') <> '' THEN 'ADVANCED'
             WHEN COALESCE(hc.basic_book_pg, '')    <> '' THEN 'BASIC'
             ELSE 'UNSORTED' END
        """;

    String CLOSED_CERTIFICATION_CASES = """
        FROM healing_case hc
        JOIN patient p ON p.id = hc.patient_id
        LEFT JOIN healing_details hd ON hd.healing_case_id = hc.id
        LEFT JOIN case_closure cc ON cc.healing_case_id = hc.id
        WHERE hc.healer_id = CAST(:healerId AS uuid)
          AND hc.status IN ('CLOSED', 'CONTINUED')
          AND (cc.closure_date IS NULL OR cc.closure_date >= :from)
          AND hc.is_deleted = false
          AND p.is_deleted  = false
          AND\s""" + CERTIFICATION_TYPE + " = :type ";

    /** Closed or continued (since {@code from}) and still open cases per certification type. */
    @Query(nativeQuery = true, value = "SELECT t.case_type AS caseType, SUM(t.closed) AS closed, SUM(t.open_case) AS inProgress FROM (SELECT "
            + CERTIFICATION_TYPE + """
               AS case_type,
               CASE WHEN hc.status IN ('CLOSED', 'CONTINUED') AND (cc.closure_date IS NULL OR cc.closure_date >= :from) THEN 1 ELSE 0 END AS closed,
               CASE WHEN hc.status = 'ACTIVE' THEN 1 ELSE 0 END AS open_case
        FROM healing_case hc
        JOIN patient p ON p.id = hc.patient_id
        LEFT JOIN case_closure cc ON cc.healing_case_id = hc.id
        WHERE hc.healer_id = CAST(:healerId AS uuid)
          AND hc.is_deleted = false
          AND p.is_deleted  = false
        ) t
        GROUP BY t.case_type
    """)
    List<CertificationCount> countCertificationCases(@Param("healerId") UUID healerId, @Param("from") LocalDate from);

    @Query(nativeQuery = true, value = """
        SELECT CAST(hc.id AS VARCHAR(36)) AS caseId,
               p.first_name     AS patientFirstName,
               p.last_name      AS patientLastName,
               hd.protocol_name AS protocolName,
               cc.closure_date  AS closureDate
        """ + CLOSED_CERTIFICATION_CASES + " ORDER BY cc.closure_date DESC NULLS LAST, hc.id",
            countQuery = "SELECT COUNT(*) " + CLOSED_CERTIFICATION_CASES)
    Page<CertificationCasePoint> findCertificationCases(
            @Param("healerId") UUID healerId,
            @Param("type") String type,
            @Param("from") LocalDate from,
            Pageable pageable);

    interface CertificationCount {
        String getCaseType();
        long getClosed();
        long getInProgress();
    }

    interface CertificationCasePoint {
        UUID getCaseId();
        String getPatientFirstName();
        String getPatientLastName();
        String getProtocolName();
        LocalDate getClosureDate();
    }

    // --- erase / purge (native: must also see soft-deleted rows and the _aud shadow tables) ---
    // Ids are selected as text and converted to UUID: a native UUID column comes back as byte[] on H2.

    @Query(value = "SELECT CAST(id AS VARCHAR(36)) FROM healing_case WHERE patient_id = :patientId", nativeQuery = true)
    List<UUID> findIdsByPatientId(@Param("patientId") UUID patientId);

    /** The stored (encrypted) lab file lists, with the history copies: those still name files an edit took off. */
    @Query(value = "SELECT CAST(lab_findings AS VARCHAR) FROM healing_case WHERE id IN (:ids) AND lab_findings IS NOT NULL"
            + " UNION SELECT CAST(lab_findings AS VARCHAR) FROM healing_case_aud WHERE id IN (:ids) AND lab_findings IS NOT NULL",
            nativeQuery = true)
    List<String> findStoredLabFindingsByIds(@Param("ids") Collection<UUID> ids);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "DELETE FROM healing_case_aud WHERE id IN (:ids)", nativeQuery = true)
    int eraseAuditByIds(@Param("ids") Collection<UUID> ids);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "DELETE FROM healing_case WHERE id IN (:ids)", nativeQuery = true)
    int eraseByIds(@Param("ids") Collection<UUID> ids);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE healing_case SET is_deleted = true, deleted_at = now(), deleted_with_patient = true, updated_at = now() WHERE patient_id = :patientId AND is_deleted = false", nativeQuery = true)
    int trashByPatientId(@Param("patientId") UUID patientId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "UPDATE healing_case SET is_deleted = false, deleted_at = NULL, deleted_with_patient = false, updated_at = now() WHERE patient_id = :patientId AND deleted_with_patient", nativeQuery = true)
    int restoreByPatientId(@Param("patientId") UUID patientId);
}
