package com.pranicdoc.cph.healing.pdfjob;

import com.pranicdoc.cph.common.exception.RateLimitExceededException;
import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.BucketConfiguration;
import io.github.bucket4j.distributed.proxy.ProxyManager;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Generate-PDF requests per healer per minute (transport {@code rest}), checked before the credit charge.
 * Buckets live in Redis, so every cph instance shares one count. With {@code app.ratelimit.enabled=false}
 * there is no Redis bucket and no limit; if Redis cannot be reached the request goes through (fails
 * open), because the worker's own queue and the circuit breaker still protect pdfWorker.
 */
@Component
@Slf4j
@ConditionalOnProperty(name = "app.pdf-jobs.transport", havingValue = "rest")
public class PdfJobRateLimiter {

    private final ObjectProvider<ProxyManager<byte[]>> proxyManager;
    private final int perMinute;

    public PdfJobRateLimiter(ObjectProvider<ProxyManager<byte[]>> proxyManager,
            @Value("${app.pdf-jobs.rest.per-healer-per-minute:10}") int perMinute) {
        this.proxyManager = proxyManager;
        this.perMinute = perMinute;
    }

    /** Throws {@link RateLimitExceededException} (429) when the healer is over the limit. */
    public void check(UUID healerId) {
        ProxyManager<byte[]> manager = proxyManager.getIfAvailable();
        if (manager == null || healerId == null || perMinute <= 0) {
            return;
        }
        boolean allowed;
        try {
            byte[] key = ("ratelimit:generate-pdf:healer:" + healerId).getBytes(StandardCharsets.UTF_8);
            BucketConfiguration config = BucketConfiguration.builder()
                    .addLimit(Bandwidth.builder().capacity(perMinute)
                            .refillIntervally(perMinute, Duration.ofMinutes(1)).build())
                    .build();
            allowed = manager.getProxy(key, () -> config).tryConsume(1);
        } catch (RuntimeException e) {
            log.warn("PDF rate limit check skipped, Redis unavailable: {}", e.getClass().getSimpleName());
            return;
        }
        if (!allowed) {
            throw new RateLimitExceededException("Too many PDF requests. Please wait a minute and try again.");
        }
    }
}
