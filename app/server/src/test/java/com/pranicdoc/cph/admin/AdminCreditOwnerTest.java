package com.pranicdoc.cph.admin;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.pranicdoc.cph.auth.repository.HealerRepository;
import com.pranicdoc.cph.common.security.SecurityContextUtil;
import com.pranicdoc.cph.payments.service.CreditGateService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/** Admin adjust and PAYG act on the account in the path; only a super admin reaches non-healer accounts. */
class AdminCreditOwnerTest {

    private static final UUID CALLER = UUID.randomUUID();
    private static final UUID TARGET = UUID.randomUUID();
    private static final UUID OTHER = UUID.randomUUID();

    private final SecurityContextUtil security = mock(SecurityContextUtil.class);
    private MockRestServiceServer upstream;
    private AdminCreditController controller;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("http://credit");
        upstream = MockRestServiceServer.bindTo(builder).build();
        controller = new AdminCreditController(builder.build(), new AdminAuthz(security),
                mock(HealerRepository.class), new ObjectMapper(), mock(CreditGateService.class));
        when(security.getCurrentHealerId()).thenReturn(CALLER);
        when(security.getCurrentRole()).thenReturn("SUPADM");
    }

    private static String owned(String ownerType, UUID ownerId, String rest) {
        return "{\"ownerType\":\"" + ownerType + "\",\"ownerId\":\"" + ownerId + "\"," + rest + "}";
    }

    @Test
    void adjustTakesTheOwnerFromThePath() {
        upstream.expect(requestTo("http://credit/credits/adjust")).andExpect(method(HttpMethod.POST))
                .andExpect(content().json(owned("HEALER", TARGET, "\"amount\":5,\"notes\":\"n\""), JsonCompareMode.STRICT))
                .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));

        controller.adjust("healer", TARGET, owned("CLINIC", OTHER, "\"amount\":5,\"notes\":\"n\""), null);

        upstream.verify();
    }

    @Test
    void paygTakesTheOwnerFromThePath() {
        upstream.expect(requestTo("http://credit/credits/accounts/payg")).andExpect(method(HttpMethod.PUT))
                .andExpect(content().json(owned("HEALER", TARGET, "\"paygEnabled\":true"), JsonCompareMode.STRICT))
                .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));

        controller.togglePayg("HEALER", TARGET, owned("HEALER", OTHER, "\"paygEnabled\":true"));

        upstream.verify();
    }

    @Test
    void aBodyThatIsNotAnObjectIsRefused() {
        assertThatThrownBy(() -> controller.adjust("HEALER", TARGET, "[]", null))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("400");
        assertThatThrownBy(() -> controller.togglePayg("HEALER", TARGET, "not json"))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("400");
        upstream.verify();
    }

    @Test
    void onlyASuperAdminReachesANonHealerAccount() {
        when(security.getCurrentRole()).thenReturn("HEALER");

        assertThatThrownBy(() -> controller.adjust("CLINIC", TARGET, "{\"amount\":5}", null))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("403");
        assertThatThrownBy(() -> controller.togglePayg("CLINIC", TARGET, "{\"paygEnabled\":false}"))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("403");
        assertThatThrownBy(() -> controller.getTransactions("CLINIC", TARGET, 0, 20))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("403");
        upstream.verify(); // nothing was sent upstream
    }

    @Test
    void superAdminStillReachesANonHealerAccount() {
        upstream.expect(requestTo("http://credit/credits/adjust"))
                .andExpect(content().json(owned("CLINIC", TARGET, "\"amount\":5"), JsonCompareMode.STRICT))
                .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));

        controller.adjust("CLINIC", TARGET, "{\"amount\":5}", null);

        upstream.verify();
    }

    @Test
    void theAccountListEncodesTheOwnerTypeIntoTheUpstreamUrl() {
        upstream.expect(requestTo("http://credit/credits/admin/accounts?page=0&size=20&ownerType=CLINIC%26ownerId%3Dx"))
                .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));

        controller.listAccounts("CLINIC&ownerId=x", 0, 20);

        upstream.verify();
    }

    @Test
    void theAccountListStillFiltersPlainly() {
        upstream.expect(requestTo("http://credit/credits/admin/accounts?page=1&size=5&ownerType=CLINIC"))
                .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));
        upstream.expect(requestTo("http://credit/credits/admin/accounts?page=0&size=20"))
                .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));

        controller.listAccounts("CLINIC", 1, 5);
        controller.listAccounts(null, 0, 20);

        upstream.verify();
    }
}
