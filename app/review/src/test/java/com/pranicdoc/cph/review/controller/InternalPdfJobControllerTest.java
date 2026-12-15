package com.pranicdoc.cph.review.controller;

import com.pranicdoc.cph.common.feature.FeatureFlags;
import com.pranicdoc.cph.common.security.InternalApiKeyFilter;
import com.pranicdoc.cph.review.dto.PdfJobResultRequest;
import com.pranicdoc.cph.review.event.PdfFailedEvent;
import com.pranicdoc.cph.review.event.PdfReadyEvent;
import com.pranicdoc.cph.review.event.ReviewEventPublisher;
import com.pranicdoc.cph.review.service.PdfJobCaseResolver;
import com.pranicdoc.cph.review.service.PdfJobResultService;
import com.pranicdoc.cph.review.service.ReviewAutoSubmitService;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Controller + the key filter in front of it (the filter itself is covered by InternalApiKeyFilterTest). */
class InternalPdfJobControllerTest {

    private static final String PATH = "/api/v1/internal/pdf-jobs/job-1/completed";
    private static final UUID CASE_ID = UUID.fromString("00000000-0000-0000-0000-0000000000c1");
    private static final UUID HEALER_ID = UUID.fromString("00000000-0000-0000-0000-0000000000a1");

    private final ReviewAutoSubmitService autoSubmit = mock(ReviewAutoSubmitService.class);
    private final PdfJobCaseResolver jobCases = mock(PdfJobCaseResolver.class);
    private final ReviewEventPublisher events = mock(ReviewEventPublisher.class);
    private final FeatureFlags flags = mock(FeatureFlags.class);
    private final PdfJobResultService results = mock(PdfJobResultService.class);

    {
        when(flags.caseReviewEnabledFor(HEALER_ID)).thenReturn(true);
    }

    private MockMvc mvcWithKey(String configuredKey) {
        return MockMvcBuilders
                .standaloneSetup(new InternalPdfJobController(autoSubmit, jobCases, events, flags, results))
                .addFilters(new InternalApiKeyFilter(configuredKey))
                .build();
    }

    private MockMvc mvc() {
        return mvcWithKey("s3cret");
    }

    @Test
    void missingKey_401() throws Exception {
        mvc().perform(post(PATH)).andExpect(status().isUnauthorized());
        verifyNoInteractions(autoSubmit, jobCases, events, flags);
    }

    @Test
    void wrongKey_401() throws Exception {
        mvc().perform(post(PATH).header(InternalApiKeyFilter.HEADER, "nope")).andExpect(status().isUnauthorized());
        verifyNoInteractions(autoSubmit, jobCases, events, flags);
    }

    @Test
    void unconfiguredKey_404_evenWithAnEmptyHeader() throws Exception {
        mvcWithKey("").perform(post(PATH).header(InternalApiKeyFilter.HEADER, "")).andExpect(status().isNotFound());
        mvcWithKey("").perform(post(PATH)).andExpect(status().isNotFound());
        verifyNoInteractions(autoSubmit, jobCases, events, flags);
    }

    @Test
    void completedPublishesAndAutoSubmitsForAnEnabledHealer() throws Exception {
        when(jobCases.resolve("job-1")).thenReturn(Optional.of(new PdfJobCaseResolver.JobCase(CASE_ID, HEALER_ID)));

        mvc().perform(post(PATH).header(InternalApiKeyFilter.HEADER, "s3cret")).andExpect(status().isNoContent());

        verify(events).publishPdfReady(new PdfReadyEvent(HEALER_ID, CASE_ID, "job-1"));
        verify(autoSubmit).onPdfCompleted("job-1");
    }

    @Test
    void completedIsANoOpForAnUnknownJob() throws Exception {
        when(jobCases.resolve("ghost")).thenReturn(Optional.empty());

        mvc().perform(post("/api/v1/internal/pdf-jobs/ghost/completed").header(InternalApiKeyFilter.HEADER, "s3cret"))
                .andExpect(status().isNoContent());

        verifyNoInteractions(events, autoSubmit);
    }

    @Test
    void publisherFails_still204_andAutoSubmitStillRuns() throws Exception {
        when(jobCases.resolve("job-1")).thenReturn(Optional.of(new PdfJobCaseResolver.JobCase(CASE_ID, HEALER_ID)));
        doThrow(new IllegalStateException("redis down")).when(events).publishPdfReady(any());

        mvc().perform(post(PATH).header(InternalApiKeyFilter.HEADER, "s3cret")).andExpect(status().isNoContent());

        verify(autoSubmit).onPdfCompleted("job-1");
    }

    @Test
    void autoSubmitThrows_still204() throws Exception {
        when(jobCases.resolve("job-1")).thenReturn(Optional.of(new PdfJobCaseResolver.JobCase(CASE_ID, HEALER_ID)));
        doThrow(new IllegalStateException("boom")).when(autoSubmit).onPdfCompleted("job-1");

        mvc().perform(post(PATH).header(InternalApiKeyFilter.HEADER, "s3cret")).andExpect(status().isNoContent());
    }

    @Test
    void pdfReadyStillReachesAHealerNotOnTheCaseReviewList_butNothingIsAutoSubmitted() throws Exception {
        when(jobCases.resolve("job-1")).thenReturn(Optional.of(new PdfJobCaseResolver.JobCase(CASE_ID, HEALER_ID)));
        when(flags.caseReviewEnabledFor(HEALER_ID)).thenReturn(false);

        mvc().perform(post(PATH).header(InternalApiKeyFilter.HEADER, "s3cret")).andExpect(status().isNoContent());

        verify(events).publishPdfReady(new PdfReadyEvent(HEALER_ID, CASE_ID, "job-1"));
        verifyNoInteractions(autoSubmit);
    }

    // --- transport rest: the body is the result ---

    private static String body(String status, String fileUrl, String error) {
        return """
                {"jobId":"job-1","attempt":2,"status":"%s","fileUrl":%s,"sizeBytes":1234,"renderMs":800,"error":%s}
                """.formatted(status, fileUrl == null ? "null" : "\"" + fileUrl + "\"",
                error == null ? "null" : "\"" + error + "\"");
    }

    private org.springframework.test.web.servlet.ResultActions postBody(String json) throws Exception {
        return mvc().perform(post(PATH).header(InternalApiKeyFilter.HEADER, "s3cret")
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    void restCompletedSavesTheResultThenPublishesAndAutoSubmits() throws Exception {
        when(results.apply(eq("job-1"), any())).thenReturn(PdfJobResultService.Outcome.COMPLETED);
        when(jobCases.resolve("job-1")).thenReturn(Optional.of(new PdfJobCaseResolver.JobCase(CASE_ID, HEALER_ID)));

        postBody(body("COMPLETED", "pdf/job-1.pdf", null)).andExpect(status().isNoContent());

        verify(results).apply("job-1", new PdfJobResultRequest("job-1", 2, "COMPLETED", "pdf/job-1.pdf", 1234L,
                800L, null));
        verify(events).publishPdfReady(new PdfReadyEvent(HEALER_ID, CASE_ID, "job-1"));
        verify(autoSubmit).onPdfCompleted("job-1");
    }

    @Test
    void restFailedPublishesPdfFailedAndNeverAutoSubmits() throws Exception {
        when(results.apply(eq("job-1"), any())).thenReturn(PdfJobResultService.Outcome.FAILED);
        when(jobCases.resolve("job-1")).thenReturn(Optional.of(new PdfJobCaseResolver.JobCase(CASE_ID, HEALER_ID)));

        postBody(body("FAILED", null, "render failed")).andExpect(status().isNoContent());

        verify(events).publishPdfFailed(new PdfFailedEvent(HEALER_ID, CASE_ID, "job-1"));
        verify(events, never()).publishPdfReady(any());
        verifyNoInteractions(autoSubmit);
    }

    @Test
    void restStaleResultIsIgnoredWith204() throws Exception {
        when(results.apply(eq("job-1"), any())).thenReturn(PdfJobResultService.Outcome.IGNORED);

        postBody(body("COMPLETED", "pdf/job-1.pdf", null)).andExpect(status().isNoContent());

        verifyNoInteractions(events, autoSubmit);
    }

    @Test
    void restResultThatCannotBeSavedAnswers503SoPdfWorkerRetries() throws Exception {
        when(results.apply(eq("job-1"), any())).thenThrow(new IllegalStateException("db down"));

        postBody(body("COMPLETED", "pdf/job-1.pdf", null)).andExpect(status().isServiceUnavailable());

        verifyNoInteractions(events, autoSubmit);
    }

    @Test
    void restMalformedResultsAnswer400AndSaveNothing() throws Exception {
        postBody(body("COMPLETED", null, null)).andExpect(status().isBadRequest());
        postBody(body("COMPLETED", "https://evil.example/x.pdf", null)).andExpect(status().isBadRequest());
        postBody(body("DONE", "pdf/job-1.pdf", null)).andExpect(status().isBadRequest());
        postBody(body("COMPLETED", "pdf/job-1.pdf", null).replace("\"attempt\":2", "\"attempt\":0"))
                .andExpect(status().isBadRequest());
        postBody(body("COMPLETED", "pdf/job-1.pdf", null).replace("\"jobId\":\"job-1\"", "\"jobId\":\"job-2\""))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(results, events, autoSubmit);
    }
}
