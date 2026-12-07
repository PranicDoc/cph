package com.pranicdoc.cph.payments.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record CouponQuoteCommand(@NotBlank @Size(max = 40) String code, @NotNull UUID packageId, String billingCycle) {}
