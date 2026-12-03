package com.pranicdoc.cph.review.stream;

import com.pranicdoc.cph.common.config.BackgroundExecutors;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.concurrent.Executor;

@Configuration
public class EventStreamAsyncConfig {

    /** A heartbeat still being sent when the next one is due makes that one unnecessary. */
    @Bean(name = "reviewHeartbeatExecutor")
    public Executor reviewHeartbeatExecutor() {
        return BackgroundExecutors.singleThread("review-heartbeat-", 1);
    }
}
