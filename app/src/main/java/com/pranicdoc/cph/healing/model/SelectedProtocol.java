package com.pranicdoc.cph.healing.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.validation.constraints.NotBlank;

import java.util.UUID;

/**
 * One protocol picked for a case. The name, book and page are kept as picked, so a later change to the
 * catalog does not rewrite the case. A free-text protocol from an older case has only its name.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SelectedProtocol(
        UUID protocolId,
        @NotBlank(message = "Protocol name is required") String protocolName,
        String bookReference,
        Integer pgNo
) {}
