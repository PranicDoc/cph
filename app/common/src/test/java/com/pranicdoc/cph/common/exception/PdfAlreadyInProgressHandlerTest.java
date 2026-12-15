package com.pranicdoc.cph.common.exception;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class PdfAlreadyInProgressHandlerTest {

    private MockMvc mockMvc;

    @RestController
    static class ThrowingController {
        @PostMapping("/test/pdf-busy")
        void trigger() {
            throw new PdfAlreadyInProgressException();
        }
    }

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders
                .standaloneSetup(new ThrowingController())
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    void pdfAlreadyInProgress_returns409WithProblemDetail() throws Exception {
        mockMvc.perform(post("/test/pdf-busy").accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.title").value("PDF In Progress"))
                .andExpect(jsonPath("$.type").value("https://healingark.in/errors/pdf-in-progress"))
                .andExpect(jsonPath("$.detail").value(
                        "A PDF for this case is already being made. It will be ready in a moment."));
    }
}
