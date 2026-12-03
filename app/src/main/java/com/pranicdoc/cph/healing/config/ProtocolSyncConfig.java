package com.pranicdoc.cph.healing.config;

import com.pranicdoc.cph.common.config.BackgroundExecutors;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.concurrent.Executor;

/**
 * One thread for the protocol sync and its hourly retry: it holds at most one database connection, leaving the small pool to
 * users. A job refused by a full queue stays PENDING and the sweeper picks it up.
 */
@Configuration
public class ProtocolSyncConfig {

    @Bean(name = "protocolSyncExecutor")
    public Executor protocolSyncExecutor() {
        return BackgroundExecutors.singleThread("protocol-sync-", 500);
    }
}
