package com.pranicdoc.cph.healing.dto;

import com.pranicdoc.cph.common.validation.TextLimits;
import com.pranicdoc.cph.healing.model.SelectedProtocol;
import jakarta.validation.constraints.Size;
import java.util.List;

public record HealingDetailsRequest(
    // The joined names of the selected protocols: as long as the selection.
    String protocolName,
    @Size(max = TextLimits.NOTE, message = "Book reference can be at most {max} characters") String bookReference,
    @Size(max = TextLimits.MEDIUM_BOX, message = "Healing details can be at most {max} characters") String detailedProtocol,
    @jakarta.validation.Valid List<TreatmentStepRequest> treatmentSteps,
    List<@jakarta.validation.Valid SelectedProtocol> protocols
) {
    /** A save from a form that does not send the protocol list. */
    public HealingDetailsRequest(String protocolName, String bookReference, String detailedProtocol,
                                 List<TreatmentStepRequest> treatmentSteps) {
        this(protocolName, bookReference, detailedProtocol, treatmentSteps, null);
    }
}
