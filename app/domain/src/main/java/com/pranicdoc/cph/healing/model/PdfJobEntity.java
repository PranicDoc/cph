package com.pranicdoc.cph.healing.model;

import com.pranicdoc.cph.common.enums.JobStatus;
import com.pranicdoc.cph.common.model.BaseEntity;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.type.SqlTypes;

import java.util.UUID;

@Entity
@Table(name = "pdf_job")
@SQLRestriction("is_deleted = false")
@NoArgsConstructor
@AllArgsConstructor
@Builder
@Getter
@Setter
public class PdfJobEntity extends BaseEntity {
    private String jobId;
    private UUID healingCaseId;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "healing_case_data", nullable = false, columnDefinition = "jsonb")
    private String healingCaseData;
    private int retryCount;
    private int documentVersion;
    @Enumerated(EnumType.STRING)
    private JobStatus status;
    private String fileUrl;
    /** The flow that asked for this PDF; pdfWorker logs under it whichever way it picks the job up. */
    private String correlationId;
    /**
     * transport rest: how many times cph has sent this job to pdfWorker. The result names the attempt it
     * belongs to, so a late result from an attempt cph already gave up on is ignored.
     */
    private int dispatchAttempt;
    /** transport rest: when the latest attempt was sent; the stuck-job sweep goes by it. */
    private java.time.Instant dispatchedAt;
    /** Why the job FAILED, when it did (pdfWorker's reason, or cph's when pdfWorker could not be reached). */
    private String lastError;

    public static PdfJobEntity create(String jobId, UUID healingCaseId, String healingCaseData) {
        PdfJobEntity pdfJobEntity = new PdfJobEntity();
        pdfJobEntity.setJobId(jobId);
        pdfJobEntity.setHealingCaseId(healingCaseId);
        pdfJobEntity.setHealingCaseData(healingCaseData);
        pdfJobEntity.setStatus(JobStatus.DRAFT);
        pdfJobEntity.setDocumentVersion(1);
        pdfJobEntity.setRetryCount(0);
        pdfJobEntity.setCorrelationId(com.pranicdoc.cph.common.tracing.RequestContext.correlationId());
        return pdfJobEntity;
    }
}
