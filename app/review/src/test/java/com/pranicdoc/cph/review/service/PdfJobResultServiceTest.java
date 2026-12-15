package com.pranicdoc.cph.review.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.pranicdoc.cph.common.enums.JobStatus;
import com.pranicdoc.cph.healing.model.PdfJobEntity;
import com.pranicdoc.cph.healing.repository.PdfJobRepository;
import com.pranicdoc.cph.review.dto.PdfJobResultRequest;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class PdfJobResultServiceTest {

    private final PdfJobRepository jobs = mock(PdfJobRepository.class);
    private final PdfJobResultService service = new PdfJobResultService(jobs);

    private PdfJobEntity processing(int attempt) {
        PdfJobEntity job = PdfJobEntity.create("H1-a", UUID.randomUUID(), "{}");
        job.setStatus(JobStatus.PROCESSING);
        job.setDispatchAttempt(attempt);
        when(jobs.lockByJobId("H1-a")).thenReturn(Optional.of(job));
        return job;
    }

    private static PdfJobResultRequest completed(int attempt) {
        return new PdfJobResultRequest("H1-a", attempt, "COMPLETED", "pdf/H1-a.pdf", 10L, 5L, null);
    }

    @Test
    void theCurrentAttemptCompletesTheJob() {
        PdfJobEntity job = processing(2);

        assertThat(service.apply("H1-a", completed(2))).isEqualTo(PdfJobResultService.Outcome.COMPLETED);
        assertThat(job.getStatus()).isEqualTo(JobStatus.COMPLETED);
        assertThat(job.getFileUrl()).isEqualTo("pdf/H1-a.pdf");
    }

    @Test
    void aFailureIsSavedWithItsReason() {
        PdfJobEntity job = processing(1);

        assertThat(service.apply("H1-a", new PdfJobResultRequest("H1-a", 1, "FAILED", null, null, null, "x".repeat(900))))
                .isEqualTo(PdfJobResultService.Outcome.FAILED);
        assertThat(job.getStatus()).isEqualTo(JobStatus.FAILED);
        assertThat(job.getLastError()).hasSize(500);
    }

    @Test
    void aLateResultFromAnEarlierAttemptIsIgnored() {
        PdfJobEntity job = processing(3);

        assertThat(service.apply("H1-a", completed(2))).isEqualTo(PdfJobResultService.Outcome.IGNORED);
        assertThat(job.getStatus()).isEqualTo(JobStatus.PROCESSING);
        assertThat(job.getFileUrl()).isNull();
    }

    @Test
    void aRepeatAfterTheJobEndedIsIgnored() {
        PdfJobEntity job = processing(1);
        job.setStatus(JobStatus.FAILED);

        assertThat(service.apply("H1-a", completed(1))).isEqualTo(PdfJobResultService.Outcome.IGNORED);
        assertThat(job.getStatus()).isEqualTo(JobStatus.FAILED);
    }

    @Test
    void anUnknownJobIsIgnored() {
        when(jobs.lockByJobId("H1-a")).thenReturn(Optional.empty());

        assertThat(service.apply("H1-a", completed(1))).isEqualTo(PdfJobResultService.Outcome.IGNORED);
    }
}
