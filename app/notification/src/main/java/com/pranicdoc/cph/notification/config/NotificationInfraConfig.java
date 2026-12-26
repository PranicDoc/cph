package com.pranicdoc.cph.notification.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.util.concurrent.Executor;

// HTTP client for WhatsApp lives in common.http (RestTemplateService / RestTemplateConfig).
@Configuration
@EnableScheduling
@EnableAsync
@EnableConfigurationProperties(NotificationProperties.class)
public class NotificationInfraConfig {

    @Bean(name = "whatsappWorkerExecutor")
    public Executor whatsappWorkerExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(4);
        executor.setMaxPoolSize(10);
        executor.setQueueCapacity(1000);
        executor.setThreadNamePrefix("WA-Worker-");
        executor.setTaskDecorator(new com.pranicdoc.cph.common.tracing.MdcTaskDecorator());
        executor.initialize();
        return executor;
    }

    /** Retries of unsent notifications. A run that overlaps the previous one is dropped. */
    @Bean(name = "notificationSweepExecutor")
    public Executor notificationSweepExecutor() {
        return com.pranicdoc.cph.common.config.BackgroundExecutors.singleThread("notification-sweep-", 1);
    }

    /** The release email to all healers, asked for by the Deploy workflow. */
    @Bean(name = "releaseNewsExecutor")
    public Executor releaseNewsExecutor() {
        return com.pranicdoc.cph.common.config.BackgroundExecutors.singleThread("release-news-", 1);
    }
}
