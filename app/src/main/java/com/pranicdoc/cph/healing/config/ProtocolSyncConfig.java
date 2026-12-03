package com.pranicdoc.cph.healing.config;

import com.pranicdoc.cph.common.tracing.MdcTaskDecorator;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.util.concurrent.Executor;
import java.util.concurrent.ThreadPoolExecutor;

/**
 * One thread for the protocol sync: it holds at most one database connection, leaving the small pool to
 * users. A job refused by a full queue stays PENDING and the sweeper picks it up.
 */
@Configuration
public class ProtocolSyncConfig {

    @Bean(name = "protocolSyncExecutor")
    public Executor protocolSyncExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(1);
        executor.setMaxPoolSize(1);
        executor.setQueueCapacity(500);
        executor.setThreadNamePrefix("protocol-sync-");
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.DiscardPolicy());
        executor.setTaskDecorator(new MdcTaskDecorator());
        executor.initialize();
        return executor;
    }
}
