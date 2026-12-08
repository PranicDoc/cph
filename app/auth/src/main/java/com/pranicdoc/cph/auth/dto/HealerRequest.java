package com.pranicdoc.cph.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

/** A profile update. {@code currentPassword} is needed only when the email changes. */
public record HealerRequest(
        @NotBlank String fullName,
        @NotBlank @Email String email,
        String phone,
        String currentPassword
) {}
