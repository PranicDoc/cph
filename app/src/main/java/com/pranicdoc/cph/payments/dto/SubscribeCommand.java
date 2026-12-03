package com.pranicdoc.cph.payments.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

/** What the buyer chooses. Who they are, the offer rules and their consent are filled in by cph. */
public record SubscribeCommand(@NotNull UUID packageId, @NotBlank String billingCycle, String couponCode) {}
