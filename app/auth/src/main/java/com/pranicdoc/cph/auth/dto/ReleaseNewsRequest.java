package com.pranicdoc.cph.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import java.util.List;

/** What healers will notice since the last release email, in plain words, one line per change. */
public record ReleaseNewsRequest(@NotEmpty @Size(max = 50) List<@NotBlank @Size(max = 500) String> notes) {}
