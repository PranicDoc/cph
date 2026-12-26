package com.pranicdoc.cph.healing.pdfjob;

import com.fasterxml.jackson.databind.JsonNode;
import com.pranicdoc.cph.common.tracing.RequestContext;
import java.time.Duration;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * One HTTP call to pdfWorker's {@code POST /internal/v1/pdf-jobs} (transport {@code rest}). pdfWorker
 * answers 202 once the job is queued; the PDF comes back later on the completion webhook. This class makes
 * a single try and sorts every failure into {@link RetryableDispatchException} (network error, 5xx, 429) or
 * {@link NonRetryableDispatchException} (any other 4xx, or no URL/key set). Retries and the circuit breaker
 * are {@link PdfJobDispatcher}'s.
 */
@Component
@Slf4j
@ConditionalOnProperty(name = "app.pdf-jobs.transport", havingValue = "rest")
public class PdfWorkerClient {

    static final String PATH = "/internal/v1/pdf-jobs";
    static final String IMPORT_PATH = "/internal/v1/import-jobs";

    /** The body pdfWorker takes. */
    public record Dispatch(String jobId, int attempt, String caseId, String correlationId,
            JsonNode healingCaseData) {
    }

    /** An uploaded healing sheet to read; {@code sourceKey} is where the PDF is stored. */
    public record ImportDispatch(String importId, int attempt, String sourceKey, String correlationId) {
    }

    private final String baseUrl;
    private final String apiKey;
    private final RestClient restClient;

    @Autowired
    public PdfWorkerClient(@Value("${app.pdf-jobs.rest.worker-url:}") String baseUrl,
            @Value("${app.internal.api-key:}") String apiKey,
            @Value("${app.pdf-jobs.rest.connect-timeout:2s}") Duration connectTimeout,
            @Value("${app.pdf-jobs.rest.read-timeout:3s}") Duration readTimeout) {
        this.baseUrl = baseUrl == null ? "" : baseUrl.trim().replaceAll("/+$", "");
        this.apiKey = apiKey == null ? "" : apiKey;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(connectTimeout);
        factory.setReadTimeout(readTimeout);
        this.restClient = RestClient.builder().requestFactory(factory).build();
        if (this.baseUrl.isEmpty() || this.apiKey.isBlank()) {
            log.error("PDF jobs go over REST but PDF_WORKER_URL or INTERNAL_API_KEY is blank: every job will fail");
        }
    }

    public void send(Dispatch dispatch) {
        post(PATH, dispatch, dispatch.correlationId());
    }

    /** Hands pdfWorker a sheet to read; the values come back on the case-import result webhook. */
    public void sendImport(ImportDispatch dispatch) {
        post(IMPORT_PATH, dispatch, dispatch.correlationId());
    }

    private void post(String path, Object body, String correlationId) {
        if (baseUrl.isEmpty() || apiKey.isBlank()) {
            throw new NonRetryableDispatchException("PDF_WORKER_URL or INTERNAL_API_KEY is not set");
        }
        try {
            RestClient.RequestBodySpec request = restClient.post()
                    .uri(baseUrl + path)
                    .header("X-Internal-Key", apiKey)
                    .contentType(MediaType.APPLICATION_JSON);
            if (correlationId != null) {
                request.header(RequestContext.CORRELATION_ID_HEADER, correlationId);
            }
            request.body(body).retrieve().toBodilessEntity();
        } catch (HttpStatusCodeException e) {
            int status = e.getStatusCode().value();
            if (status == 429 || status >= 500) {
                throw new RetryableDispatchException("pdfWorker answered " + status, e);
            }
            throw new NonRetryableDispatchException("pdfWorker refused the job with " + status, e);
        } catch (RestClientException e) {
            throw new RetryableDispatchException("pdfWorker not reachable: " + e.getClass().getSimpleName(), e);
        }
    }
}
