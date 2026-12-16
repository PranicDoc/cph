package com.pranicdoc.cph.common.exception;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A request that breaks validation rules says which fields are wrong and how, in words a
 * person can act on, instead of a bare "Validation failed".
 */
class ValidationErrorHandlerTest {

    private MockMvc mockMvc;

    record History(@Size(max = 3) String heightCm) {}

    record Patient(
            @NotBlank String firstName,
            @Email String email,
            @Size(max = 5, message = "Notes can be at most {max} characters") String notes,
            @Valid History medicalHistory) {}

    record Body(@Valid Patient patient) {}

    @RestController
    static class ValidatingController {
        @PostMapping("/test/validate")
        void validate(@Valid @RequestBody Body body) {}
    }

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders
                .standaloneSetup(new ValidatingController())
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    private org.springframework.test.web.servlet.ResultActions send(String json) throws Exception {
        return mockMvc.perform(post("/test/validate")
                .contentType(MediaType.APPLICATION_JSON)
                .accept(MediaType.APPLICATION_JSON)
                .content(json));
    }

    @Test
    void oneBrokenField_detailIsThatFieldsMessage() throws Exception {
        send("{\"patient\":{\"firstName\":\" \"}}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Validation Error"))
                .andExpect(jsonPath("$.detail").value("First name is required"))
                .andExpect(jsonPath("$.errors['patient.firstName']").value("First name is required"));
    }

    @Test
    void defaultRulesGetSentencesAndCustomMessagesAreKept() throws Exception {
        send("{\"patient\":{\"firstName\":\"\",\"email\":\"nope\",\"notes\":\"too long\",\"medicalHistory\":{\"heightCm\":\"12345\"}}}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors['patient.email']").value("Email must be a valid email address"))
                .andExpect(jsonPath("$.errors['patient.notes']").value("Notes can be at most 5 characters"))
                .andExpect(jsonPath("$.errors['patient.medicalHistory.heightCm']").value("Height cm can be at most 3 characters"))
                .andExpect(jsonPath("$.detail").value(containsString("Please fix 4 fields: ")))
                .andExpect(jsonPath("$.detail").value(containsString(" and 1 more")));
    }

    @Test
    void labelsComeFromTheFieldPath() {
        org.junit.jupiter.api.Assertions.assertEquals("First name", ValidationMessages.label("patient.firstName"));
        org.junit.jupiter.api.Assertions.assertEquals("Name", ValidationMessages.label("items[2].name"));
        org.junit.jupiter.api.Assertions.assertEquals("Date of birth", ValidationMessages.label("date_of_birth"));
    }
}
