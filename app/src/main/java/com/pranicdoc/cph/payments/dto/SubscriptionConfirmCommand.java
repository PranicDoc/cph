package com.pranicdoc.cph.payments.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;

public record SubscriptionConfirmCommand(@JsonProperty("payment_id") @NotBlank String paymentId,
                                         @NotBlank String signature) {}
