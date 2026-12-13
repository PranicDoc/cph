package com.pranicdoc.cph.patient.dto;

import com.pranicdoc.cph.common.validation.TextLimits;
import jakarta.validation.constraints.Size;
import com.pranicdoc.cph.common.enums.Gender;
import com.pranicdoc.cph.common.enums.MaritalStatus;
import jakarta.annotation.Nullable;
import jakarta.validation.constraints.*;

import java.time.LocalDate;

public record PatientCreateRequest(
        @NotBlank @Size(max = 50)
        String firstName,
        @NotBlank @Size(max = 50) String lastName,
        @Past LocalDate dob,
        @Nullable Gender gender,
        MaritalStatus maritalStatus,
        @Email String email,
        @NotBlank @Pattern(regexp = "^\\+?[0-9]{10,15}$") String contact,
        @Size(max = TextLimits.SHORT_TEXT, message = "Occupation can be at most {max} characters") String occupation,
        @Size(max = 255) String addressLine1,
        @Size(max = 255) String addressLine2,
        @Size(max = 255) String city,
        @Size(max = 255) String state,
        @Pattern(regexp = "^[0-9]{5,10}$") String zip,
        @jakarta.validation.Valid MedicalHistoryRequest medicalHistory
) {
    /**
     * Healers paste or autofill numbers such as "+91 98765 43210". Strip spaces, dashes and
     * brackets before validation so a number the form accepts is not rejected at the last step.
     */
    public PatientCreateRequest {
        if (contact != null) {
            contact = contact.replaceAll("[\\s\\u00a0().-]", "");
        }
    }
}
