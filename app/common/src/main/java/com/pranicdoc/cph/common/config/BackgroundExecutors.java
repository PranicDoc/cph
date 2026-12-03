package com.pranicdoc.cph.common.config;

import com.pranicdoc.cph.common.tracing.MdcTaskDecorator;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.util.concurrent.ThreadPoolExecutor;

/** How a background job gets a thread of its own. */
public final class BackgroundExecutors {

    private BackgroundExecutors() {
    }

    /**
     * One thread for one kind of work. Work arriving while the thread is busy and the queue is full is
     * dropped, so use it only where a later run picks up what was missed.
     */
    public static ThreadPoolTaskExecutor singleThread(String threadNamePrefix, int queueCapacity) {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(1);
        executor.setMaxPoolSize(1);
        executor.setQueueCapacity(queueCapacity);
        executor.setThreadNamePrefix(threadNamePrefix);
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.DiscardPolicy());
        executor.setTaskDecorator(new MdcTaskDecorator());
        executor.initialize();
        return executor;
    }
}
