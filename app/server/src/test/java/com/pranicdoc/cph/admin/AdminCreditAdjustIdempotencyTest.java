package com.pranicdoc.cph.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.payments.service.CreditGateService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.headerDoesNotExist;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/** The admin credit adjust forwards X-Idempotency-Key when the caller sends one, and does not require it. */
class AdminCreditAdjustIdempotencyTest {

    private static final UUID HEALER_ID = UUID.randomUUID();

    private MockRestServiceServer upstream;
    private AdminCreditController controller;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("http://credit");
        upstream = MockRestServiceServer.bindTo(builder).build();
        controller = new AdminCreditController(builder.build(), mock(AdminAuthz.class),
                mock(HealerRepository.class), new ObjectMapper(), mock(CreditGateService.class));
    }

    @Test
    void forwardsTheKeyWhenPresent() {
        upstream.expect(requestTo("http://credit/credits/adjust")).andExpect(method(HttpMethod.POST))
                .andExpect(header("X-Idempotency-Key", "k1"))
                .andRespond(withSuccess("{\"ok\":true}", MediaType.APPLICATION_JSON));

        assertThat(controller.adjust("HEALER", HEALER_ID, "{}", "k1").getStatusCode().value()).isEqualTo(200);
        upstream.verify();
    }

    @Test
    void worksWithoutAKey() {
        upstream.expect(requestTo("http://credit/credits/adjust")).andExpect(method(HttpMethod.POST))
                .andExpect(headerDoesNotExist("X-Idempotency-Key"))
                .andRespond(withSuccess("{\"ok\":true}", MediaType.APPLICATION_JSON));

        assertThat(controller.adjust("HEALER", HEALER_ID, "{}", null).getStatusCode().value()).isEqualTo(200);
        upstream.verify();
    }
}
