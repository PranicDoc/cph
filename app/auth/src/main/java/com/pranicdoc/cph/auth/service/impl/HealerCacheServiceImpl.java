package com.pranicdoc.cph.auth.service.impl;

import com.pranicdoc.cph.auth.model.Healer;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.auth.service.HealerCacheService;
import com.pranicdoc.cph.common.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.CachePut;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class HealerCacheServiceImpl implements HealerCacheService {
    private final HealerRepository healerRepository;

    // Called from AuditorAwareImpl while Hibernate is mid-flush (@CreatedBy). On a cold cache the load
    // would query in the caller's persistence context, auto-flush again, re-enter auditing and call this
    // cache with the same key inside Caffeine's computeIfAbsent ("Recursive update"). So JwtAuthFilter
    // warms this entry on every authenticated request, before any entity is touched, and the audit hook
    // only ever sees a cache hit. Do NOT make this REQUIRES_NEW: that needs a second pooled connection
    // while the request holds one and starves the pool (see AuditPoolDeadlockTest).
    @Override
    @Cacheable(key = "#healerId", value = "healerEmail", sync = true)
    public String getEmail(UUID healerId) {
        return healerRepository.findEmailById(healerId);
    }

    @Override
    @Caching(
            evict = @CacheEvict(value = "healerName", key = "#healerId"),
            put = @CachePut(value = "healerEmail", key = "#healerId"))
    public String onProfileChanged(UUID healerId, String email) {
        return email;
    }

    @Override
    @Cacheable(key = "#healerId", value = "healerName", sync = true)
    public String getName(UUID healerId) {
        Healer healer = healerRepository.findById(healerId)
                .orElseThrow(() -> new ResourceNotFoundException(String.format("Healer not found for the given id %s", healerId)));
        return healer.getFullName();
    }

    @Override
    @Cacheable(key = "#healerId", value = "healerActiveStatus", sync = true)
    public boolean isActive(UUID healerId) {
        // findById respects Healer's @SQLRestriction(is_deleted = false), so a soft-removed
        // healer falls into the same "not active" branch as an explicitly deactivated one.
        return healerRepository.findById(healerId)
                .map(Healer::isActive)
                .orElse(false);
    }

    // Cached as a plain number (not an Instant or null) so the shared Redis tier always holds one simple type.
    @Override
    @Cacheable(key = "#healerId", value = "healerCredentialsChanged", sync = true)
    public long credentialsChangedAt(UUID healerId) {
        return healerRepository.findCredentialsChangedAtById(healerId)
                .map(Instant::getEpochSecond)
                .orElse(0L);
    }

    @Override
    @CacheEvict(value = "healerCredentialsChanged", key = "#healerId")
    public void onCredentialsChanged(UUID healerId) {
        // Eviction only; the next credentialsChangedAt call reads the committed value.
    }
}
