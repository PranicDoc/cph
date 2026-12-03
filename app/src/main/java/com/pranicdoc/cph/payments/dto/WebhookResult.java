package com.pranicdoc.cph.payments.dto;

import java.util.UUID;

/** Whose credit account a payment webhook concerned, as reported by creditService. */
public record WebhookResult(String ownerType, UUID ownerId) {}
