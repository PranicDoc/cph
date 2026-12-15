package com.pranicdoc.cph.healing.pdfjob;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pranicdoc.cph.common.enums.JobStatus;
import com.pranicdoc.cph.common.exception.ServiceUnavailableException;
import com.pranicdoc.cph.healing.model.PdfJobEntity;
import com.pranicdoc.cph.healing.repository.PdfJobRepository;
import com.pranicdoc.cph.review.event.PdfFailedEvent;
import com.pranicdoc.cph.review.event.ReviewEventPublisher;
import com.pranicdoc.cph.review.service.PdfJobCaseResolver;
import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import io.github.resilience4j.retry.RetryConfig;
import io.github.resilience4j.retry.RetryRegistry;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.AbstractPlatformTransactionManager;
import org.springframework.transaction.support.DefaultTransactionStatus;

/**
 * The retry, fail-fast and sweep paths of the REST dispatch, with the same retry and breaker rules as
 * application.yaml (3 tries; only {@link RetryableDispatchException} is retried or counted by the breaker).
 */
class PdfJobDispatcherTest {

    private static final UUID CASE_ID = UUID.fromString("00000000-0000-0000-0000-0000000000c1");
    private static final UUID HEALER_ID = UUID.fromString("00000000-0000-0000-0000-0000000000a1");

    private final PdfJobRepository jobs = mock(PdfJobRepository.class);
    private final PdfWorkerClient client = mock(PdfWorkerClient.class);
    private final PdfJobCaseResolver resolver = mock(PdfJobCaseResolver.class);
    private final ReviewEventPublisher events = mock(ReviewEventPublisher.class);
    private final CircuitBreakerRegistry breakers = CircuitBreakerRegistry.of(CircuitBreakerConfig.custom()
            .slidingWindowSize(10)
            .minimumNumberOfCalls(5)
            .failureRateThreshold(50)
            .waitDurationInOpenState(Duration.ofSeconds(30))
            .recordExceptions(RetryableDispatchException.class)
            .build());
    private final RetryRegistry retries = RetryRegistry.of(RetryConfig.custom()
            .maxAttempts(3)
            .waitDuration(Duration.ofMillis(1))
            .retryExceptions(RetryableDispatchException.class)
            .ignoreExceptions(NonRetryableDispatchException.class, CallNotPermittedException.class)
            .build());
    private final PdfJobDispatcher dispatcher = new PdfJobDispatcher(jobs, client, new NoOpTx(), breakers,
            retries, new ObjectMapper(), resolver, events);

    private static PdfJobEntity job(String jobId, JobStatus status, int dispatchAttempt, int retryCount) {
        PdfJobEntity job = PdfJobEntity.create(jobId, CASE_ID, "{\"caseId\":\"x\",\"patient\":{}}");
        job.setStatus(status);
        job.setDispatchAttempt(dispatchAttempt);
        job.setRetryCount(retryCount);
        return job;
    }

    private PdfJobEntity stored(String jobId, JobStatus status, int dispatchAttempt) {
        PdfJobEntity job = job(jobId, status, dispatchAttempt, 0);
        when(jobs.lockByJobId(jobId)).thenReturn(Optional.of(job));
        return job;
    }

    @Test
    void dispatchMarksTheJobProcessingAndSendsItOnce() {
        PdfJobEntity job = stored("H1-a", JobStatus.DRAFT, 2);

        dispatcher.dispatch("H1-a");

        ArgumentCaptor<PdfWorkerClient.Dispatch> sent = ArgumentCaptor.forClass(PdfWorkerClient.Dispatch.class);
        verify(client).send(sent.capture());
        assertThat(sent.getValue().jobId()).isEqualTo("H1-a");
        assertThat(sent.getValue().attempt()).isEqualTo(3);
        assertThat(sent.getValue().caseId()).isEqualTo(CASE_ID.toString());
        assertThat(sent.getValue().healingCaseData().get("caseId").asText()).isEqualTo("x");
        assertThat(job.getStatus()).isEqualTo(JobStatus.PROCESSING);
        assertThat(job.getDispatchAttempt()).isEqualTo(3);
        assertThat(job.getRetryCount()).isEqualTo(1);
        assertThat(job.getDispatchedAt()).isNotNull();
    }

    @Test
    void aBriefFailureIsRetriedAndThenSucceeds() {
        PdfJobEntity job = stored("H1-a", JobStatus.DRAFT, 0);
        doThrow(new RetryableDispatchException("pdfWorker answered 503", null))
                .doAnswer(inv -> null).when(client).send(any());

        dispatcher.dispatch("H1-a");

        verify(client, times(2)).send(any());
        assertThat(job.getStatus()).isEqualTo(JobStatus.PROCESSING);
    }

    @Test
    void whenRetriesRunOutTheJobFailsAndTheCallerGets503() {
        PdfJobEntity job = stored("H1-a", JobStatus.DRAFT, 0);
        doThrow(new RetryableDispatchException("pdfWorker not reachable", null)).when(client).send(any());

        ServiceUnavailableException e = assertThrows(ServiceUnavailableException.class,
                () -> dispatcher.dispatch("H1-a"));

        assertThat(e.getMessage()).isEqualTo(PdfJobDispatcher.UNAVAILABLE);
        verify(client, times(3)).send(any());
        assertThat(job.getStatus()).isEqualTo(JobStatus.FAILED);
        assertThat(job.getLastError()).isEqualTo("pdfWorker not reachable");
    }

    @Test
    void aRefusedJobFailsFastWithOneCallAndNoRetry() {
        PdfJobEntity job = stored("H1-a", JobStatus.DRAFT, 0);
        doThrow(new NonRetryableDispatchException("pdfWorker refused the job with 400")).when(client).send(any());

        assertThrows(ServiceUnavailableException.class, () -> dispatcher.dispatch("H1-a"));

        verify(client, times(1)).send(any());
        assertThat(job.getStatus()).isEqualTo(JobStatus.FAILED);
        assertThat(job.getLastError()).isEqualTo("pdfWorker refused the job with 400");
        assertThat(breakers.circuitBreaker(PdfJobDispatcher.BREAKER).getMetrics().getNumberOfFailedCalls())
                .isZero();
    }

    @Test
    void anOpenBreakerRefusesBeforeAnythingIsSentOrCharged() {
        breakers.circuitBreaker(PdfJobDispatcher.BREAKER).transitionToOpenState();

        assertThrows(ServiceUnavailableException.class, dispatcher::requireAvailable);
        verify(client, never()).send(any());
    }

    @Test
    void repeatedOutagesOpenTheBreakerAndLaterCallsFailFastWithoutReachingPdfWorker() {
        doThrow(new RetryableDispatchException("down", null)).when(client).send(any());
        stored("H1-0", JobStatus.DRAFT, 0);
        assertThrows(ServiceUnavailableException.class, () -> dispatcher.dispatch("H1-0"));
        PdfJobEntity second = stored("H1-1", JobStatus.DRAFT, 0);
        assertThrows(ServiceUnavailableException.class, () -> dispatcher.dispatch("H1-1"));
        // 5 failed calls (3 + 2) open the breaker; the second job's third try is refused by the breaker
        // and not retried, and the next request is refused before anything is charged.
        verify(client, times(5)).send(any());
        assertThat(second.getLastError()).isEqualTo("pdfWorker circuit breaker is open");
        assertThrows(ServiceUnavailableException.class, dispatcher::requireAvailable);

        PdfJobEntity third = stored("H1-9", JobStatus.DRAFT, 0);
        assertThrows(ServiceUnavailableException.class, () -> dispatcher.dispatch("H1-9"));
        verify(client, times(5)).send(any());
        assertThat(third.getStatus()).isEqualTo(JobStatus.FAILED);
    }

    @Test
    void aJobNoLongerWaitingIsNotSentAgain() {
        stored("H1-a", JobStatus.PROCESSING, 1);

        dispatcher.dispatch("H1-a");

        verify(client, never()).send(any());
    }

    @Test
    void aResultThatArrivedDuringTheRetriesIsNotOverwrittenByFailed() {
        PdfJobEntity job = stored("H1-a", JobStatus.DRAFT, 0);
        doThrow(new NonRetryableDispatchException("timeout after accept")).when(client).send(any());
        // The worker took the job and reported before cph gave up: the row is already COMPLETED.
        when(jobs.save(job)).thenAnswer(inv -> {
            if (job.getStatus() == JobStatus.PROCESSING) {
                job.setStatus(JobStatus.COMPLETED);
            }
            return job;
        });

        assertThrows(ServiceUnavailableException.class, () -> dispatcher.dispatch("H1-a"));

        assertThat(job.getStatus()).isEqualTo(JobStatus.COMPLETED);
    }

    @Test
    void sweepResendsStaleJobsWithANewAttemptAndFailsThoseOutOfAttempts() {
        PdfJobEntity stuck = job("H1-stuck", JobStatus.PROCESSING, 4, 1);
        PdfJobEntity neverSent = job("H1-draft", JobStatus.DRAFT, 0, 0);
        PdfJobEntity spent = job("H1-spent", JobStatus.PROCESSING, 7, 3);
        when(jobs.lockStaleForDispatch(any(), anyInt())).thenReturn(List.of(stuck, neverSent, spent));
        when(resolver.resolve("H1-spent"))
                .thenReturn(Optional.of(new PdfJobCaseResolver.JobCase(CASE_ID, HEALER_ID)));

        int resent = dispatcher.sweep(Duration.ofMinutes(3), 20, 3);

        assertThat(resent).isEqualTo(2);
        assertThat(stuck.getDispatchAttempt()).isEqualTo(5);
        assertThat(stuck.getRetryCount()).isEqualTo(2);
        assertThat(neverSent.getStatus()).isEqualTo(JobStatus.PROCESSING);
        assertThat(spent.getStatus()).isEqualTo(JobStatus.FAILED);
        assertThat(spent.getLastError()).contains("3 attempts");
        verify(events).publishPdfFailed(new PdfFailedEvent(HEALER_ID, CASE_ID, "H1-spent"));
        verify(client, times(2)).send(any());
    }

    @Test
    void aFailedResendStaysProcessingForTheNextSweep() {
        PdfJobEntity stuck = job("H1-stuck", JobStatus.PROCESSING, 1, 1);
        when(jobs.lockStaleForDispatch(any(), anyInt())).thenReturn(List.of(stuck));
        doThrow(new RetryableDispatchException("down", null)).when(client).send(any());

        int resent = dispatcher.sweep(Duration.ofMinutes(3), 20, 3);

        assertThat(resent).isZero();
        assertThat(stuck.getStatus()).isEqualTo(JobStatus.PROCESSING);
        assertThat(stuck.getRetryCount()).isEqualTo(2);
    }

    @Test
    void sweepDoesNothingWhileTheBreakerIsOpen() {
        breakers.circuitBreaker(PdfJobDispatcher.BREAKER).transitionToOpenState();

        assertThat(dispatcher.sweep(Duration.ofMinutes(3), 20, 3)).isZero();

        verify(jobs, never()).lockStaleForDispatch(any(), anyInt());
    }

    /** Runs the callback with no real transaction. */
    private static final class NoOpTx extends AbstractPlatformTransactionManager {
        @Override
        protected Object doGetTransaction() {
            return new Object();
        }

        @Override
        protected void doBegin(Object transaction, TransactionDefinition definition) {
        }

        @Override
        protected void doCommit(DefaultTransactionStatus status) {
        }

        @Override
        protected void doRollback(DefaultTransactionStatus status) {
        }
    }
}
