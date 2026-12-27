package com.pranicdoc.cph.common.exception;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/** A content type the endpoint doesn't take is the caller's mistake: 415, not the catch-all 500. */
class UnsupportedMediaTypeHandlerTest {

    @RestController
    static class UploadController {
        @PostMapping(path = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
        void upload() {
            // Never reached: the request is refused before it.
        }
    }

    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new UploadController())
            .setControllerAdvice(new GlobalExceptionHandler()).build();

    @Test
    void jsonSentToAnUploadEndpointAnswers415() throws Exception {
        mvc.perform(post("/upload").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.type").value("https://healingark.in/errors/unsupported-media-type"));
    }
}
