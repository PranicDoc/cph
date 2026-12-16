package com.pranicdoc.cph.common.config;

import com.pranicdoc.cph.healing.service.impl.ProtocolSyncSweepScheduler;
import com.pranicdoc.cph.healing.service.impl.ProtocolSyncSweeper;
import com.pranicdoc.cph.notification.service.OutboxSweepScheduler;
import com.pranicdoc.cph.notification.service.OutboxSweeper;
import com.pranicdoc.cph.patient.service.PatientPurgeScheduler;
import com.pranicdoc.cph.patient.service.PatientTrashService;
import com.pranicdoc.cph.review.stream.EventStreamHeartbeat;
import com.pranicdoc.cph.review.stream.EventStreamRegistry;
import com.pranicdoc.cph.support.TestRedisConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.context.annotation.Import;
import org.springframework.core.type.filter.RegexPatternTypeFilter;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.test.context.ActiveProfiles;

import java.lang.reflect.Method;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doAnswer;

/** Each background job has a thread of its own, so a slow one never holds up the others. */
@SpringBootTest
@Import(TestRedisConfig.class)
@ActiveProfiles("test")
class BackgroundThreadsTest {

    @MockitoBean private OutboxSweeper outboxSweeper;
    @MockitoBean private ProtocolSyncSweeper protocolSyncSweeper;
    @MockitoBean private PatientTrashService patientTrash;
    @MockitoBean private EventStreamRegistry eventStreams;

    @Autowired private OutboxSweepScheduler outboxSchedule;
    @Autowired private ProtocolSyncSweepScheduler protocolSyncSchedule;
    @Autowired private PatientPurgeScheduler purgeSchedule;
    @Autowired private EventStreamHeartbeat heartbeatSchedule;

    @Test
    void everyScheduledJobHandsItsWorkToAnExecutorOfItsOwn() throws Exception {
        var scanner = new ClassPathScanningCandidateComponentProvider(false);
        scanner.addIncludeFilter(new RegexPatternTypeFilter(Pattern.compile(".*")));
        List<String> executors = new ArrayList<>();
        for (var candidate : scanner.findCandidateComponents("com.pranicdoc.cph")) {
            Class<?> type = Class.forName(candidate.getBeanClassName());
            if (type.getProtectionDomain().getCodeSource().getLocation().getPath().contains("/test/")) continue;
            for (Method method : type.getDeclaredMethods()) {
                if (method.getAnnotation(Scheduled.class) == null) continue;
                Async async = method.getAnnotation(Async.class);
                assertThat(async).as("%s.%s runs on the shared scheduler thread", type.getSimpleName(), method.getName())
                        .isNotNull();
                executors.add(async.value());
            }
        }
        assertThat(executors).hasSizeGreaterThanOrEqualTo(4).doesNotContain("").doesNotHaveDuplicates();
    }

    @Test
    void theJobsRunOnTheirNamedThreads() throws Exception {
        var sweepThread = new CompletableFuture<String>();
        var syncThread = new CompletableFuture<String>();
        var purgeThread = new CompletableFuture<String>();
        var heartbeatThread = new CompletableFuture<String>();
        doAnswer(call -> record(sweepThread)).when(outboxSweeper).sweep();
        doAnswer(call -> record(syncThread)).when(protocolSyncSweeper).sweep();
        doAnswer(call -> record(purgeThread)).when(patientTrash).purgeExpired();
        doAnswer(call -> record(heartbeatThread)).when(eventStreams).heartbeat();

        outboxSchedule.sweep();
        protocolSyncSchedule.sweep();
        purgeSchedule.purge();
        heartbeatSchedule.beat();

        assertThat(within(sweepThread)).startsWith("notification-sweep-");
        assertThat(within(syncThread)).startsWith("protocol-sync-");
        assertThat(within(purgeThread)).startsWith("patient-purge-");
        assertThat(within(heartbeatThread)).startsWith("review-heartbeat-");
    }

    private static Object record(CompletableFuture<String> thread) {
        thread.complete(Thread.currentThread().getName());
        return null;
    }

    private static String within(CompletableFuture<String> thread) throws Exception {
        return thread.get(Duration.ofSeconds(10).toMillis(), TimeUnit.MILLISECONDS);
    }
}
