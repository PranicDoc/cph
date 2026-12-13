package com.pranicdoc.cph.patient.dto;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Healers paste or autofill phone numbers like "+91 98765 43210". The form shows them without
 * spaces, so the healer sees nothing wrong, yet the raw value used to be rejected with a 400 at
 * the last registration step. The API now accepts common separators and stores the clean number.
 */
class PatientCreateRequestContactTest {

    private final ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();
    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    private PatientCreateRequest parse(String contactJson) throws Exception {
        return mapper.readValue(
                "{\"firstName\":\"Asha\",\"lastName\":\"Rao\",\"contact\":" + contactJson + "}",
                PatientCreateRequest.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "+91 98765 43210", " 9876543210 ", "98765-43210", "(+91) 98765 43210", "+91 98765 43210"
    })
    void formattedNumbersAreAcceptedAndStoredClean(String raw) throws Exception {
        PatientCreateRequest request = parse(mapper.writeValueAsString(raw));

        assertThat(validator.validate(request)).isEmpty();
        assertThat(request.contact()).matches("^\\+?[0-9]{10,15}$");
        assertThat(request.contact()).endsWith("9876543210");
    }

    @ParameterizedTest
    @ValueSource(strings = {"12345", "98765abc43", "+91 98765 43210 99999 1"})
    void genuinelyInvalidNumbersAreStillRejected(String raw) throws Exception {
        PatientCreateRequest request = parse(mapper.writeValueAsString(raw));

        assertThat(validator.validate(request))
                .anyMatch(v -> v.getPropertyPath().toString().equals("contact"));
    }

    @Test
    void missingContactIsStillRequired() throws Exception {
        PatientCreateRequest request = parse("null");

        assertThat(validator.validate(request))
                .anyMatch(v -> v.getPropertyPath().toString().equals("contact"));
    }
}
