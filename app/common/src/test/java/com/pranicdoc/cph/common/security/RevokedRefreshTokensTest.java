package com.pranicdoc.cph.common.security;

import org.junit.jupiter.api.Test;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class RevokedRefreshTokensTest {

    private static final Instant NOW = Instant.parse("2026-12-16T10:00:00Z");

    private final StringRedisTemplate redis = mock(StringRedisTemplate.class);
    @SuppressWarnings("unchecked")
    private final ValueOperations<String, String> values = mock(ValueOperations.class);
    private final RevokedRefreshTokens revoked =
            new RevokedRefreshTokens(redis, Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    void revoke_keepsTheIdOnlyUntilTheTokenWouldHaveExpired() {
        when(redis.opsForValue()).thenReturn(values);

        revoked.revoke("abc", NOW.plus(Duration.ofDays(3)));

        verify(values).set("auth:revoked-refresh:abc", "1", Duration.ofDays(3));
    }

    @Test
    void revoke_skipsExpiredOrUnnamedTokens() {
        revoked.revoke("abc", NOW.minusSeconds(1));
        revoked.revoke(null, NOW.plusSeconds(60));
        revoked.revoke(" ", NOW.plusSeconds(60));

        verifyNoInteractions(redis);
    }

    @Test
    void isRevoked_readsTheRecordedId() {
        when(redis.hasKey("auth:revoked-refresh:abc")).thenReturn(true);

        assertThat(revoked.isRevoked("abc")).isTrue();
        assertThat(revoked.isRevoked("other")).isFalse();
        assertThat(revoked.isRevoked(null)).isFalse();
    }

    @Test
    void redisTrouble_neverBlocksLogoutOrRefresh() {
        when(redis.opsForValue()).thenReturn(values);
        doThrow(new RedisConnectionFailureException("down")).when(values).set(any(), any(), any(Duration.class));
        when(redis.hasKey(any())).thenThrow(new RedisConnectionFailureException("down"));

        revoked.revoke("abc", NOW.plusSeconds(60));
        assertThat(revoked.isRevoked("abc")).isFalse();
    }

    @Test
    void withoutRedis_nothingIsRecorded() {
        RevokedRefreshTokens none = new RevokedRefreshTokens(null, Clock.systemUTC());

        none.revoke("abc", Instant.now().plusSeconds(60));
        assertThat(none.isRevoked("abc")).isFalse();
    }
}
