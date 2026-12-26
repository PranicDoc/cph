package com.pranicdoc.cph.healing.pdfjob;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/** How each pdfWorker answer is sorted into retry or fail fast, against a real local HTTP server. */
class PdfWorkerClientTest {

    private HttpServer server;
    private final AtomicReference<String> body = new AtomicReference<>();
    private final AtomicReference<String> key = new AtomicReference<>();
    private final AtomicReference<String> correlation = new AtomicReference<>();

    private String serve(int status) throws Exception {
        return serve(PdfWorkerClient.PATH, status);
    }

    private String serve(String path, int status) throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext(path, exchange -> {
            body.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            key.set(exchange.getRequestHeaders().getFirst("X-Internal-Key"));
            correlation.set(exchange.getRequestHeaders().getFirst("X-Correlation-Id"));
            exchange.sendResponseHeaders(status, -1);
            exchange.close();
        });
        server.start();
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterEach
    void stop() {
        if (server != null) {
            server.stop(0);
        }
    }

    private static PdfWorkerClient client(String url, String apiKey) {
        return new PdfWorkerClient(url, apiKey, Duration.ofMillis(500), Duration.ofMillis(500));
    }

    private static PdfWorkerClient.Dispatch dispatch() throws Exception {
        return new PdfWorkerClient.Dispatch("H1-a", 2, "c1", "corr-1",
                new ObjectMapper().readTree("{\"patient\":{}}"));
    }

    @Test
    void accepted_sendsTheJobWithTheKeyAndCorrelationId() throws Exception {
        String url = serve(202);

        client(url + "/", "k").send(dispatch());

        assertThat(key.get()).isEqualTo("k");
        assertThat(correlation.get()).isEqualTo("corr-1");
        assertThat(new ObjectMapper().readTree(body.get()).get("attempt").asInt()).isEqualTo(2);
        assertThat(new ObjectMapper().readTree(body.get()).get("healingCaseData").has("patient")).isTrue();
    }

    @Test
    void anImportGoesToItsOwnAddressWithTheKey() throws Exception {
        String url = serve(PdfWorkerClient.IMPORT_PATH, 202);

        client(url, "k").sendImport(new PdfWorkerClient.ImportDispatch("i1", 1, "case-imports/i1/source.pdf", null));

        assertThat(key.get()).isEqualTo("k");
        assertThat(correlation.get()).isNull();
        assertThat(new ObjectMapper().readTree(body.get()).get("sourceKey").asText())
                .isEqualTo("case-imports/i1/source.pdf");
    }

    @Test
    void busyAndServerErrorsAreRetryable() throws Exception {
        String busy = serve(429);
        assertThrows(RetryableDispatchException.class, () -> client(busy, "k").send(dispatch()));
        server.stop(0);
        String error = serve(503);
        assertThrows(RetryableDispatchException.class, () -> client(error, "k").send(dispatch()));
    }

    @Test
    void aRefusalFailsFast() throws Exception {
        String url = serve(400);
        assertThrows(NonRetryableDispatchException.class, () -> client(url, "k").send(dispatch()));
        server.stop(0);
        String unauthorized = serve(401);
        assertThrows(NonRetryableDispatchException.class, () -> client(unauthorized, "k").send(dispatch()));
    }

    @Test
    void aWorkerThatIsDownIsRetryable() throws Exception {
        String url = serve(202);
        server.stop(0);
        server = null;
        assertThrows(RetryableDispatchException.class, () -> client(url, "k").send(dispatch()));
    }

    @Test
    void noUrlOrKeyFailsFastWithoutACall() {
        assertThrows(NonRetryableDispatchException.class, () -> client("", "k").send(dispatch()));
        assertThrows(NonRetryableDispatchException.class, () -> client("http://127.0.0.1:1", "").send(dispatch()));
    }
}
