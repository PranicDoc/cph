package com.pranicdoc.cph.healing.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.UUID;

/**
 * One protocol picked for a case: its catalog id with the name, book and page copied from the catalog, so
 * a closed case keeps what it was saved with. A protocol from an older case may have only its name. A save
 * request needs only the id (or the name, without an id); see ProtocolSelectionResolver.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record SelectedProtocol(
        UUID protocolId,
        String protocolName,
        String bookReference,
        Integer pgNo
) {}
