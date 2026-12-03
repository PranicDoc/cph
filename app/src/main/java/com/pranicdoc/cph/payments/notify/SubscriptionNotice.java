package com.pranicdoc.cph.payments.notify;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.time.Instant;
import java.util.UUID;

/** Something creditService wants a subscriber told. */
public record SubscriptionNotice(
        UUID id,
        String type,
        @JsonProperty("owner_type") String ownerType,
        @JsonProperty("owner_id") UUID ownerId,
        @JsonProperty("package_name") String packageName,
        @JsonProperty("billing_cycle") String billingCycle,
        @JsonProperty("old_amount_paise") int oldAmountPaise,
        @JsonProperty("new_amount_paise") Integer newAmountPaise,
        @JsonProperty("access_until") Instant accessUntil) {}
