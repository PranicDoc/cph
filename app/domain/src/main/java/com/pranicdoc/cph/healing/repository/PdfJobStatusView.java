package com.pranicdoc.cph.healing.repository;

import com.pranicdoc.cph.common.enums.JobStatus;

import java.time.Instant;
import java.util.UUID;

/**
 * The few columns of a PDF job that say whether its case can be sent for review. Reading the job
 * entity instead pulls the whole case snapshot (a large jsonb) for every job of every case listed.
 */
public interface PdfJobStatusView {
    UUID getHealingCaseId();

    JobStatus getStatus();

    String getFileUrl();

    Instant getCreatedAt();
}
