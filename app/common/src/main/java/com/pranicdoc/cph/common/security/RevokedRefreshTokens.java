package com.pranicdoc.cph.common.security;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

/**
 * Refresh tokens that a logout has ended. A refresh token is a signed JWT that stays valid for 7 days, so clearing
 * the cookie alone leaves a copied token working. Logout records the token's id here until the token would have
 * expired anyway, and {@code /refresh} refuses a recorded id. Only the one signed-out session ends; the healer's
 * other devices stay signed in. The access token that was issued alongside still runs out within its own hour.
 *
 * <p>Redis trouble never blocks a logout or a refresh: a failed write or read is logged and treated as "not
 * revoked", the same trade the login rate limiter makes. Without Redis (local runs) nothing is recorded.
 */
@Slf4j
@Component
public class RevokedRefreshTokens {

    static final String KEY_PREFIX = "auth:revoked-refresh:";

    private final StringRedisTemplate redis;
    private final Clock clock;

    @Autowired
    public RevokedRefreshTokens(ObjectProvider<StringRedisTemplate> redis) {
        this(redis.getIfAvailable(), Clock.systemUTC());
    }

    RevokedRefreshTokens(StringRedisTemplate redis, Clock clock) {
        this.redis = redis;
        this.clock = clock;
    }

    /** Records {@code tokenId} as revoked until {@code expiresAt}. A token without an id, or already expired, is skipped. */
    public void revoke(String tokenId, Instant expiresAt) {
        if (redis == null || tokenId == null || tokenId.isBlank() || expiresAt == null) {
            return;
        }
        Duration remaining = Duration.between(clock.instant(), expiresAt);
        if (remaining.isNegative() || remaining.isZero()) {
            return;
        }
        try {
            redis.opsForValue().set(KEY_PREFIX + tokenId, "1", remaining);
        } catch (RuntimeException redisFailure) {
            log.warn("Could not record a logged-out refresh token: {}", redisFailure.getMessage());
        }
    }

    /** Whether a logout has revoked {@code tokenId}. Tokens issued before ids were added have none and pass. */
    public boolean isRevoked(String tokenId) {
        if (redis == null || tokenId == null || tokenId.isBlank()) {
            return false;
        }
        try {
            return Boolean.TRUE.equals(redis.hasKey(KEY_PREFIX + tokenId));
        } catch (RuntimeException redisFailure) {
            log.warn("Could not check for a logged-out refresh token: {}", redisFailure.getMessage());
            return false;
        }
    }
}
