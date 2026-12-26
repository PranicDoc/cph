package com.pranicdoc.cph.healing.caseimport;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pranicdoc.cph.common.security.InternalApiKeyFilter;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/** The result webhook with the key filter in front of it. */
class InternalCaseImportControllerTest {

    private static final UUID ID = UUID.fromString("00000000-0000-0000-0000-0000000000c1");
    private static final String READ = """
            {"attempt":1,"status":"READ","pageCount":9,"values":[{"field":"patient.age","value":"42","sure":"CLEAR",
             "box":{"page":2,"x":0.1,"y":0.2,"w":0.3,"h":0.03}}],"reason":null}""";

    private final CaseImportService service = mock(CaseImportService.class);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new InternalCaseImportController(service))
            .addFilters(new InternalApiKeyFilter("s3cret")).build();

    private ResultActions send(String key, String body) throws Exception {
        return mvc.perform(post("/api/v1/internal/case-imports/" + ID + "/result")
                .header(InternalApiKeyFilter.HEADER, key).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    @Test
    void aResultIsSaved() throws Exception {
        send("s3cret", READ).andExpect(status().isNoContent());
        verify(service).saveResult(eq(ID), argThat(result -> result.values().get(0).box().page() == 2));
    }

    @Test
    void theWrongKeyIsRefused() throws Exception {
        send("nope", READ).andExpect(status().isUnauthorized());
        verifyNoInteractions(service);
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "{\"attempt\":1,\"status\":\"DONE\"}", "{\"attempt\":1,\"status\":\"READ\"}",
            "{\"attempt\":1,\"status\":\"READ\",\"pageCount\":1,\"values\":[{\"field\":\"a b\",\"sure\":\"CLEAR\"}]}"})
    void aMalformedResultIsRefusedSoItIsNotSentAgain(String body) throws Exception {
        send("s3cret", body).andExpect(status().isBadRequest());
        verifyNoInteractions(service);
    }

    @Test
    void aResultThatCouldNotBeSavedIsAskedForAgain() throws Exception {
        doThrow(new IllegalStateException("database is down")).when(service).saveResult(any(), any());
        send("s3cret", READ).andExpect(status().isServiceUnavailable());
    }
}
