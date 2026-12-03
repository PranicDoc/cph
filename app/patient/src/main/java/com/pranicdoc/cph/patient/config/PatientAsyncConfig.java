package com.pranicdoc.cph.patient.config;

import com.pranicdoc.cph.common.config.BackgroundExecutors;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.concurrent.Executor;

@Configuration
public class PatientAsyncConfig {

    /** The nightly erase of patients past retention. A run that overlaps the previous one is dropped. */
    @Bean(name = "patientPurgeExecutor")
    public Executor patientPurgeExecutor() {
        return BackgroundExecutors.singleThread("patient-purge-", 1);
    }

    /** Deletes the stored files of erased records. Nothing picks a dropped one up, so nothing is dropped. */
    @Bean(name = "fileCleanupExecutor")
    public Executor fileCleanupExecutor() {
        return BackgroundExecutors.singleThread("file-cleanup-", Integer.MAX_VALUE);
    }
}
